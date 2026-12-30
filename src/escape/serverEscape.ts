import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { getDefaultEscapePackById } from './defaultPacks.ts';
import {
  buildSolutionReview,
  checkLockAttempt,
  computeLockSummaries,
  computeTeamEffectiveTimeSec,
  computeTeamRemainingSec,
  computeTeamScore,
  ESCAPE_DEFAULT_DURATION_SEC,
  ESCAPE_DEFAULT_WRONG_PENALTY_SEC,
  ESCAPE_TEAM_COLORS,
  generateEscapeCsv,
  generateEscapeReport,
  sortEscapeRanking,
} from './escapeLogic.ts';
import {
  serializeEscapePackJson,
  slugifyEscapeFilename,
  toPublicEscapeLock,
  validateAndNormalizeEscapePack,
} from './packFormat.ts';
import type {
  EscapeClientLockBundle,
  EscapeClientToServerMessage,
  EscapeLockAttemptFeedback,
  EscapeNoticeDTO,
  EscapePack,
  EscapeRoomPhase,
  EscapeRoomStateDTO,
  EscapeServerToClientMessage,
  EscapeTeamLockState,
  EscapeTeamPublicDTO,
  EscapeTimerDTO,
} from './protocol.ts';

const MAX_ESCAPE_ROOMS = 25;
const MAX_TEAMS_PER_ROOM = 30;
const ROOM_IDLE_TTL_MS = 1000 * 60 * 60 * 4;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const COOKIE_ESCAPE_HOST = 'je_escape_host_session';
const COOKIE_ESCAPE_CLIENT = 'je_escape_client_session';

interface EscapeLobbyTeam {
  id: string;
  nombre: string;
  color: string;
  token: string;
  socket: WebSocket | null;
  lockStates: EscapeTeamLockState[];
  escaped: boolean;
  escapedElapsedSec: number | null;
  escapedRemainingSec: number | null;
}

interface EscapeRoom {
  code: string;
  hostToken: string;
  hostSocket: WebSocket | null;
  phase: EscapeRoomPhase;
  pack: EscapePack;
  durationSec: number;
  wrongPenaltySec: number;
  remainingSec: number;
  elapsedSec: number;
  paused: boolean;
  seed: string;
  notice: EscapeNoticeDTO | null;
  teams: EscapeLobbyTeam[];
  lastActivity: number;
}

interface SocketMeta {
  role: 'host' | 'client' | null;
  roomCode: string | null;
  teamId?: string;
  cookies: Record<string, string>;
}

const rooms = new Map<string, EscapeRoom>();
const socketMeta = new WeakMap<WebSocket, SocketMeta>();

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(4);
    for (let i = 0; i < 4; i++) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function generateToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function sanitizeTeamName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, 32);
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function parseSessionCookie(
  raw: string | undefined,
): { roomCode: string; token: string } | null {
  if (!raw) return null;
  const dot = raw.indexOf('.');
  if (dot <= 0) return null;
  const roomCode = normalizeRoomCode(raw.slice(0, dot));
  const token = raw.slice(dot + 1);
  if (!roomCode || token.length < 16 || token.length > 128) return null;
  return { roomCode, token };
}

function isSecureRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] ?? '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return req.secure || proto === 'https';
}

function setSessionCookie(
  req: Request,
  res: Response,
  name: string,
  value: string,
): void {
  const secure = isSecureRequest(req);
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${60 * 60 * 6}`,
  ];
  if (secure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response, name: string): void {
  const secure = isSecureRequest(req);
  const parts = [`${name}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (secure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function sendJson(ws: WebSocket | null, payload: EscapeServerToClientMessage): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function broadcast(room: EscapeRoom, payload: EscapeServerToClientMessage): void {
  sendJson(room.hostSocket, payload);
  for (const t of room.teams) {
    sendJson(t.socket, payload);
  }
}

function initTeamLockStates(pack: EscapePack): EscapeTeamLockState[] {
  return pack.locks.map((lock) => ({
    lockId: lock.id,
    solved: false,
    attempts: 0,
    wrongAttempts: 0,
    hintsUsed: 0,
    revealedHintIds: [],
    penaltySec: 0,
    solvedAtElapsedSec: null,
    lastFeedback: null,
  }));
}

function ensureTeamLockStates(room: EscapeRoom, team: EscapeLobbyTeam): void {
  if (
    team.lockStates.length !== room.pack.locks.length ||
    room.pack.locks.some((lk, idx) => team.lockStates[idx]?.lockId !== lk.id)
  ) {
    team.lockStates = initTeamLockStates(room.pack);
    team.escaped = false;
    team.escapedElapsedSec = null;
    team.escapedRemainingSec = null;
  }
}

function getTeamTotalPenaltySec(team: EscapeLobbyTeam): number {
  return team.lockStates.reduce((sum, ls) => sum + ls.penaltySec, 0);
}

function getTeamRemainingSec(room: EscapeRoom, team: EscapeLobbyTeam): number {
  if (team.escaped && team.escapedRemainingSec !== null) {
    return Math.max(0, Math.round(team.escapedRemainingSec));
  }
  return computeTeamRemainingSec(room.remainingSec, getTeamTotalPenaltySec(team));
}

function buildTimerDTO(room: EscapeRoom): EscapeTimerDTO {
  return {
    durationSec: room.durationSec,
    remainingSec: room.remainingSec,
    elapsedSec: room.elapsedSec,
    paused: room.paused,
  };
}

function buildTeamPublicDTO(
  room: EscapeRoom,
  team: EscapeLobbyTeam,
): EscapeTeamPublicDTO {
  ensureTeamLockStates(room, team);
  const totalLocks = room.pack.locks.length;
  const solvedCount = team.lockStates.filter((ls) => ls.solved).length;
  const failedAttempts = team.lockStates.reduce(
    (sum, ls) => sum + ls.wrongAttempts,
    0,
  );
  const hintsUsed = team.lockStates.reduce((sum, ls) => sum + ls.hintsUsed, 0);
  const totalPenaltySec = getTeamTotalPenaltySec(team);
  const firstUnsolvedIdx = team.lockStates.findIndex((ls) => !ls.solved);
  const currentLockIdx = firstUnsolvedIdx === -1 ? totalLocks : firstUnsolvedIdx;
  const remainingSec = getTeamRemainingSec(room, team);
  const timedOut = !team.escaped && remainingSec === 0;
  const baseElapsed = team.escaped && team.escapedElapsedSec !== null
    ? team.escapedElapsedSec
    : room.elapsedSec;
  const effectiveTimeSec = computeTeamEffectiveTimeSec(baseElapsed, totalPenaltySec);
  const score = computeTeamScore({
    solvedCount,
    totalLocks,
    escaped: team.escaped,
    effectiveTimeSec,
    durationSec: room.durationSec,
    failedAttempts,
    hintsUsed,
  });

  return {
    id: team.id,
    nombre: team.nombre,
    color: team.color,
    connected: Boolean(team.socket && team.socket.readyState === WebSocket.OPEN),
    currentLockIdx,
    solvedCount,
    totalLocks,
    failedAttempts,
    hintsUsed,
    totalPenaltySec,
    escaped: team.escaped,
    timedOut,
    escapedElapsedSec: team.escapedElapsedSec,
    escapedRemainingSec: team.escapedRemainingSec,
    remainingSec,
    effectiveTimeSec,
    score,
    lockStates: team.lockStates.map((ls) => ({
      ...ls,
      revealedHintIds: [...ls.revealedHintIds],
    })),
  };
}

function buildClientBundle(
  room: EscapeRoom,
  team: EscapeLobbyTeam,
): EscapeClientLockBundle {
  ensureTeamLockStates(room, team);
  const unlockedExplanations: Record<string, string> = {};
  const locks = room.pack.locks.map((lock, idx) => {
    const ls = team.lockStates[idx];
    const revealed = ls?.revealedHintIds ?? [];
    if ((ls?.solved || room.phase === 'finished') && lock.explanation) {
      unlockedExplanations[lock.id] = lock.explanation;
    }
    return toPublicEscapeLock(lock, room.seed, revealed, room.wrongPenaltySec);
  });
  return { locks, unlockedExplanations };
}

function sendTeamBundle(room: EscapeRoom, team: EscapeLobbyTeam): void {
  sendJson(team.socket, {
    type: 'client:bundle',
    bundle: buildClientBundle(room, team),
  });
}

function buildRoomStateDTO(room: EscapeRoom): EscapeRoomStateDTO {
  const teams = room.teams.map((t) => buildTeamPublicDTO(room, t));
  const ranking = sortEscapeRanking(teams);
  const lockSummaries = computeLockSummaries(room.pack.locks, teams);

  return {
    roomCode: room.code,
    phase: room.phase,
    packMeta: {
      id: room.pack.id,
      title: room.pack.title,
      subject: room.pack.subject,
      description: room.pack.description,
      level: room.pack.level,
      totalLocks: room.pack.locks.length,
      lockTypes: room.pack.locks.map((l) => l.type),
      defaultDurationSec: room.durationSec,
      defaultWrongPenaltySec: room.wrongPenaltySec,
    },
    timer: buildTimerDTO(room),
    notice: room.notice,
    teams,
    ranking,
    lockSummaries,
    solutionReview:
      room.phase === 'finished' ? buildSolutionReview(room.pack.locks) : null,
  };
}

function broadcastState(room: EscapeRoom): void {
  room.lastActivity = Date.now();
  broadcast(room, { type: 'room:state', state: buildRoomStateDTO(room) });
}

function finishRoom(room: EscapeRoom): void {
  room.phase = 'finished';
  room.paused = true;
  broadcastState(room);
  for (const team of room.teams) {
    sendTeamBundle(room, team);
  }
}

function checkAllTeamsEscaped(room: EscapeRoom): void {
  if (room.phase !== 'playing' || room.teams.length === 0) return;
  if (room.teams.every((t) => t.escaped || getTeamRemainingSec(room, t) === 0)) {
    finishRoom(room);
  }
}

function updateSocketMeta(ws: WebSocket, update: Partial<SocketMeta>): void {
  const prev = socketMeta.get(ws) ?? { role: null, roomCode: null, cookies: {} };
  socketMeta.set(ws, { ...prev, ...update });
}

function verifyHost(
  ws: WebSocket,
  roomCode: unknown,
  hostToken: unknown,
): EscapeRoom | null {
  const code = normalizeRoomCode(roomCode);
  const room = rooms.get(code);
  if (!room) {
    sendJson(ws, { type: 'error', message: 'La sala no existe o ha expirado.' });
    return null;
  }
  if (typeof hostToken !== 'string' || !safeEqual(room.hostToken, hostToken)) {
    sendJson(ws, {
      type: 'error',
      message: 'No tienes permisos de profesor para esta sala.',
    });
    return null;
  }
  room.hostSocket = ws;
  updateSocketMeta(ws, { role: 'host', roomCode: room.code });
  return room;
}

function handleMessage(ws: WebSocket, rawData: WebSocket.RawData): void {
  let msg: EscapeClientToServerMessage;
  try {
    const text =
      typeof rawData === 'string'
        ? rawData
        : Buffer.from(rawData as Buffer).toString('utf8');
    msg = JSON.parse(text) as EscapeClientToServerMessage;
  } catch {
    sendJson(ws, { type: 'error', message: 'Mensaje no válido.' });
    return;
  }

  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
    sendJson(ws, { type: 'error', message: 'Formato de mensaje inválido.' });
    return;
  }

  switch (msg.type) {
    case 'host:auto_resume': {
      const meta = socketMeta.get(ws);
      const parsed = parseSessionCookie(meta?.cookies[COOKIE_ESCAPE_HOST]);
      if (!parsed) {
        sendJson(ws, { type: 'host:no_session' });
        return;
      }
      const room = rooms.get(parsed.roomCode);
      if (!room || !safeEqual(room.hostToken, parsed.token)) {
        sendJson(ws, { type: 'host:no_session' });
        return;
      }
      room.hostSocket = ws;
      updateSocketMeta(ws, { role: 'host', roomCode: room.code });
      sendJson(ws, {
        type: 'host:created',
        roomCode: room.code,
        hostToken: room.hostToken,
        state: buildRoomStateDTO(room),
        solutions: buildSolutionReview(room.pack.locks),
        resumed: true,
      });
      return;
    }

    case 'host:create': {
      if (rooms.size >= MAX_ESCAPE_ROOMS) {
        sendJson(ws, {
          type: 'error',
          message: 'Se ha alcanzado el límite de salas activas.',
        });
        return;
      }

      let pack: EscapePack;
      if (msg.pack) {
        const res = validateAndNormalizeEscapePack(msg.pack);
        if (!res.valid || !res.pack) {
          sendJson(ws, {
            type: 'error',
            message: res.errors[0] ?? 'El paquete no es válido.',
          });
          return;
        }
        pack = res.pack;
      } else {
        pack = getDefaultEscapePackById(msg.packId);
      }

      const durationSec =
        typeof msg.durationSec === 'number' &&
        Number.isInteger(msg.durationSec) &&
        msg.durationSec >= 120 &&
        msg.durationSec <= 7200
          ? msg.durationSec
          : pack.defaultDurationSec || ESCAPE_DEFAULT_DURATION_SEC;

      const wrongPenaltySec =
        typeof msg.wrongPenaltySec === 'number' &&
        Number.isInteger(msg.wrongPenaltySec) &&
        msg.wrongPenaltySec >= 0 &&
        msg.wrongPenaltySec <= 300
          ? msg.wrongPenaltySec
          : pack.defaultWrongPenaltySec ?? ESCAPE_DEFAULT_WRONG_PENALTY_SEC;

      const code = generateRoomCode();
      const hostToken = generateToken();
      const room: EscapeRoom = {
        code,
        hostToken,
        hostSocket: ws,
        phase: 'lobby',
        pack,
        durationSec,
        wrongPenaltySec,
        remainingSec: durationSec,
        elapsedSec: 0,
        paused: true,
        seed: `${code}-${Date.now()}`,
        notice: null,
        teams: [],
        lastActivity: Date.now(),
      };
      rooms.set(code, room);
      updateSocketMeta(ws, { role: 'host', roomCode: code });
      sendJson(ws, {
        type: 'host:created',
        roomCode: code,
        hostToken,
        state: buildRoomStateDTO(room),
        solutions: buildSolutionReview(room.pack.locks),
        resumed: false,
      });
      return;
    }

    case 'host:set_config': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      if (
        typeof msg.durationSec === 'number' &&
        Number.isInteger(msg.durationSec) &&
        msg.durationSec >= 120 &&
        msg.durationSec <= 7200
      ) {
        room.durationSec = msg.durationSec;
        if (room.phase === 'lobby') {
          room.remainingSec = msg.durationSec;
        }
      }
      if (
        typeof msg.wrongPenaltySec === 'number' &&
        Number.isInteger(msg.wrongPenaltySec) &&
        msg.wrongPenaltySec >= 0 &&
        msg.wrongPenaltySec <= 300
      ) {
        room.wrongPenaltySec = msg.wrongPenaltySec;
      }
      broadcastState(room);
      for (const team of room.teams) {
        sendTeamBundle(room, team);
      }
      return;
    }

    case 'host:set_pack': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      if (room.phase !== 'lobby') {
        sendJson(ws, {
          type: 'error',
          message: 'Solo se puede cambiar el paquete antes de empezar la sesión.',
        });
        return;
      }
      if (msg.pack) {
        const res = validateAndNormalizeEscapePack(msg.pack);
        if (!res.valid || !res.pack) {
          sendJson(ws, {
            type: 'error',
            message: res.errors[0] ?? 'El paquete no es válido.',
          });
          return;
        }
        room.pack = res.pack;
      } else {
        room.pack = getDefaultEscapePackById(msg.packId);
      }
      room.durationSec = room.pack.defaultDurationSec;
      room.remainingSec = room.pack.defaultDurationSec;
      room.wrongPenaltySec = room.pack.defaultWrongPenaltySec;
      for (const t of room.teams) {
        t.lockStates = initTeamLockStates(room.pack);
        t.escaped = false;
        t.escapedElapsedSec = null;
        t.escapedRemainingSec = null;
        sendTeamBundle(room, t);
      }
      sendJson(room.hostSocket, {
        type: 'host:solutions',
        solutions: buildSolutionReview(room.pack.locks),
      });
      broadcastState(room);
      return;
    }

    case 'host:kick': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      if (room.phase !== 'lobby') {
        sendJson(ws, {
          type: 'error',
          message: 'Solo puedes retirar equipos antes de iniciar.',
        });
        return;
      }
      const idx = room.teams.findIndex((t) => t.id === msg.teamId);
      if (idx === -1) return;
      const [removed] = room.teams.splice(idx, 1);
      sendJson(removed.socket, {
        type: 'kicked',
        reason: 'El profesor ha retirado tu equipo de la sala de espera.',
      });
      broadcastState(room);
      return;
    }

    case 'host:start': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || room.phase !== 'lobby') return;
      if (room.teams.length === 0) {
        sendJson(ws, {
          type: 'error',
          message: 'Espera a que se conecte al menos un equipo para empezar.',
        });
        return;
      }
      room.phase = 'playing';
      room.remainingSec = room.durationSec;
      room.elapsedSec = 0;
      room.paused = false;
      room.notice = null;
      for (const t of room.teams) {
        t.lockStates = initTeamLockStates(room.pack);
        t.escaped = false;
        t.escapedElapsedSec = null;
        t.escapedRemainingSec = null;
        sendTeamBundle(room, t);
      }
      broadcastState(room);
      return;
    }

    case 'host:toggle_pause': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || room.phase !== 'playing') return;
      room.paused = !room.paused;
      broadcast(room, { type: 'timer:tick', timer: buildTimerDTO(room) });
      return;
    }

    case 'host:adjust_timer': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || room.phase !== 'playing') return;
      if (
        typeof msg.deltaSec !== 'number' ||
        !Number.isInteger(msg.deltaSec) ||
        Math.abs(msg.deltaSec) > 1800
      ) {
        return;
      }
      room.remainingSec = Math.max(
        0,
        Math.min(7200, room.remainingSec + msg.deltaSec),
      );
      if (room.remainingSec === 0) {
        finishRoom(room);
        return;
      }
      broadcastState(room);
      return;
    }

    case 'host:broadcast_notice': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      const clean = typeof msg.text === 'string' ? msg.text.trim().slice(0, 220) : '';
      if (!clean) return;
      room.notice = {
        id: crypto.randomUUID(),
        text: clean,
        sentAt: Date.now(),
      };
      broadcastState(room);
      return;
    }

    case 'host:clear_notice': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      room.notice = null;
      broadcastState(room);
      return;
    }

    case 'host:reveal_hint_for_team': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || room.phase !== 'playing') return;
      const team = room.teams.find((t) => t.id === msg.teamId);
      const lockIdx = room.pack.locks.findIndex((l) => l.id === msg.lockId);
      if (!team || lockIdx === -1) return;
      const lock = room.pack.locks[lockIdx];
      ensureTeamLockStates(room, team);
      const ls = team.lockStates[lockIdx];
      const nextHint = lock.hints.find((h) => !ls.revealedHintIds.includes(h.id));
      if (!nextHint) return;
      ls.revealedHintIds.push(nextHint.id);
      ls.hintsUsed += 1;
      sendJson(team.socket, {
        type: 'client:hint_revealed',
        lockId: lock.id,
        hintId: nextHint.id,
        text: nextHint.text,
        penaltyAddedSec: 0,
      });
      sendTeamBundle(room, team);
      broadcastState(room);
      return;
    }

    case 'host:unlock_next_for_team': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || room.phase !== 'playing') return;
      const team = room.teams.find((t) => t.id === msg.teamId);
      if (!team) return;
      ensureTeamLockStates(room, team);
      const idx = team.lockStates.findIndex((ls) => !ls.solved);
      if (idx === -1) return;
      const lock = room.pack.locks[idx];
      const ls = team.lockStates[idx];
      ls.solved = true;
      ls.solvedAtElapsedSec = room.elapsedSec;
      const feedback: EscapeLockAttemptFeedback = {
        ok: true,
        message: 'El profesor ha desbloqueado este candado para tu equipo.',
        explanation: lock.explanation,
        at: Date.now(),
      };
      ls.lastFeedback = feedback;
      if (team.lockStates.every((s) => s.solved)) {
        team.escaped = true;
        team.escapedElapsedSec = room.elapsedSec;
        team.escapedRemainingSec = getTeamRemainingSec(room, team);
      }
      sendJson(team.socket, {
        type: 'client:attempt_result',
        lockId: lock.id,
        feedback,
      });
      sendTeamBundle(room, team);
      broadcastState(room);
      checkAllTeamsEscaped(room);
      return;
    }

    case 'host:finish_now': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || room.phase === 'finished') return;
      finishRoom(room);
      return;
    }

    case 'host:request_csv': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      const teams = room.teams.map((t) => buildTeamPublicDTO(room, t));
      sendJson(ws, {
        type: 'host:csv',
        filename: `resultados_escape_${slugifyEscapeFilename(room.pack.title)}.csv`,
        content: generateEscapeCsv(room.pack, teams),
      });
      return;
    }

    case 'host:request_report': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      const teams = room.teams.map((t) => buildTeamPublicDTO(room, t));
      sendJson(ws, {
        type: 'host:report',
        filename: `informe_escape_${slugifyEscapeFilename(room.pack.title)}.txt`,
        content: generateEscapeReport(room.pack, teams, room.elapsedSec),
      });
      return;
    }

    case 'host:request_pack_json': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      sendJson(ws, {
        type: 'host:pack_json',
        filename: `${slugifyEscapeFilename(room.pack.title)}.json`,
        content: serializeEscapePackJson(room.pack),
      });
      return;
    }

    case 'client:auto_resume': {
      const meta = socketMeta.get(ws);
      const parsed = parseSessionCookie(meta?.cookies[COOKIE_ESCAPE_CLIENT]);
      if (!parsed) {
        sendJson(ws, { type: 'client:no_session' });
        return;
      }
      const room = rooms.get(parsed.roomCode);
      const team = room?.teams.find((t) => safeEqual(t.token, parsed.token));
      if (!room || !team) {
        sendJson(ws, { type: 'client:no_session' });
        return;
      }
      team.socket = ws;
      updateSocketMeta(ws, { role: 'client', roomCode: room.code, teamId: team.id });
      sendJson(ws, {
        type: 'client:joined',
        roomCode: room.code,
        clientToken: team.token,
        teamId: team.id,
        teamName: team.nombre,
        state: buildRoomStateDTO(room),
        bundle: buildClientBundle(room, team),
        resumed: true,
      });
      broadcastState(room);
      return;
    }

    case 'client:join': {
      const code = normalizeRoomCode(msg.roomCode);
      const room = rooms.get(code);
      if (!room) {
        sendJson(ws, {
          type: 'error',
          message: 'No se encontró ninguna sala con ese código.',
        });
        return;
      }
      const teamName = sanitizeTeamName(msg.teamName);
      if (teamName.length < 2) {
        sendJson(ws, {
          type: 'error',
          message: 'El nombre del equipo debe tener al menos 2 caracteres.',
        });
        return;
      }

      const existing = room.teams.find(
        (t) => t.nombre.toLowerCase() === teamName.toLowerCase(),
      );
      if (existing) {
        const isConnected = Boolean(
          existing.socket && existing.socket.readyState === WebSocket.OPEN,
        );
        if (!isConnected) {
          existing.socket = ws;
          updateSocketMeta(ws, {
            role: 'client',
            roomCode: code,
            teamId: existing.id,
          });
          sendJson(ws, {
            type: 'client:joined',
            roomCode: code,
            clientToken: existing.token,
            teamId: existing.id,
            teamName: existing.nombre,
            state: buildRoomStateDTO(room),
            bundle: buildClientBundle(room, existing),
            resumed: true,
          });
          broadcastState(room);
          return;
        }
        sendJson(ws, {
          type: 'error',
          message: `Ya hay un equipo llamado «${teamName}» en esta sala.`,
        });
        return;
      }

      if (room.phase !== 'lobby') {
        sendJson(ws, {
          type: 'error',
          message: 'La sala ya ha empezado. Solo puedes retomar un equipo desconectado.',
        });
        return;
      }
      if (room.teams.length >= MAX_TEAMS_PER_ROOM) {
        sendJson(ws, { type: 'error', message: 'La sala está llena.' });
        return;
      }

      const id = crypto.randomUUID();
      const token = generateToken();
      const color = ESCAPE_TEAM_COLORS[room.teams.length % ESCAPE_TEAM_COLORS.length];
      const team: EscapeLobbyTeam = {
        id,
        nombre: teamName,
        color,
        token,
        socket: ws,
        lockStates: initTeamLockStates(room.pack),
        escaped: false,
        escapedElapsedSec: null,
        escapedRemainingSec: null,
      };
      room.teams.push(team);
      updateSocketMeta(ws, { role: 'client', roomCode: code, teamId: id });
      sendJson(ws, {
        type: 'client:joined',
        roomCode: code,
        clientToken: token,
        teamId: id,
        teamName,
        state: buildRoomStateDTO(room),
        bundle: buildClientBundle(room, team),
        resumed: false,
      });
      broadcastState(room);
      return;
    }

    case 'client:resume': {
      const code = normalizeRoomCode(msg.roomCode);
      const room = rooms.get(code);
      if (!room || typeof msg.clientToken !== 'string') {
        sendJson(ws, { type: 'error', message: 'Sesión no encontrada.' });
        return;
      }
      const team = room.teams.find((t) => safeEqual(t.token, msg.clientToken));
      if (!team) {
        sendJson(ws, { type: 'error', message: 'Sesión de equipo no válida.' });
        return;
      }
      team.socket = ws;
      updateSocketMeta(ws, { role: 'client', roomCode: code, teamId: team.id });
      sendJson(ws, {
        type: 'client:joined',
        roomCode: code,
        clientToken: team.token,
        teamId: team.id,
        teamName: team.nombre,
        state: buildRoomStateDTO(room),
        bundle: buildClientBundle(room, team),
        resumed: true,
      });
      broadcastState(room);
      return;
    }

    case 'client:attempt_lock': {
      const code = normalizeRoomCode(msg.roomCode);
      const room = rooms.get(code);
      if (!room || typeof msg.clientToken !== 'string') {
        sendJson(ws, { type: 'error', message: 'Sesión no válida.' });
        return;
      }
      const team = room.teams.find((t) => safeEqual(t.token, msg.clientToken));
      if (!team) {
        sendJson(ws, { type: 'error', message: 'Equipo no autorizado.' });
        return;
      }
      if (room.phase !== 'playing') {
        sendJson(ws, {
          type: 'error',
          message: 'La sala no está activa en este momento.',
        });
        return;
      }
      ensureTeamLockStates(room, team);
      if (!team.escaped && getTeamRemainingSec(room, team) <= 0) {
        sendJson(ws, {
          type: 'error',
          message: 'Se ha agotado el tiempo de tu equipo.',
        });
        return;
      }
      const lockIdx = room.pack.locks.findIndex((l) => l.id === msg.lockId);
      if (lockIdx === -1) return;
      const firstUnsolvedIdx = team.lockStates.findIndex((s) => !s.solved);
      if (firstUnsolvedIdx !== lockIdx) {
        sendJson(ws, {
          type: 'error',
          message: 'Debes abrir los candados en orden.',
        });
        return;
      }

      const lock = room.pack.locks[lockIdx];
      const ls = team.lockStates[lockIdx];
      const check = checkLockAttempt(lock, msg.submission);
      ls.attempts += 1;

      if (check.ok) {
        ls.solved = true;
        ls.solvedAtElapsedSec = room.elapsedSec;
        const feedback: EscapeLockAttemptFeedback = {
          ok: true,
          message: check.message,
          matchedCount: check.matchedCount,
          totalCount: check.totalCount,
          explanation: lock.explanation,
          at: Date.now(),
        };
        ls.lastFeedback = feedback;
        if (team.lockStates.every((s) => s.solved)) {
          team.escaped = true;
          team.escapedElapsedSec = room.elapsedSec;
          team.escapedRemainingSec = getTeamRemainingSec(room, team);
        }
        sendJson(ws, {
          type: 'client:attempt_result',
          lockId: lock.id,
          feedback,
        });
        sendTeamBundle(room, team);
        broadcastState(room);
        checkAllTeamsEscaped(room);
      } else {
        const penalty = lock.wrongPenaltySec ?? room.wrongPenaltySec;
        ls.wrongAttempts += 1;
        ls.penaltySec += penalty;
        const feedback: EscapeLockAttemptFeedback = {
          ok: false,
          message: check.message,
          matchedCount: check.matchedCount,
          totalCount: check.totalCount,
          penaltyAddedSec: penalty,
          at: Date.now(),
        };
        ls.lastFeedback = feedback;
        sendJson(ws, {
          type: 'client:attempt_result',
          lockId: lock.id,
          feedback,
        });
        broadcastState(room);
        checkAllTeamsEscaped(room);
      }
      return;
    }

    case 'client:request_hint': {
      const code = normalizeRoomCode(msg.roomCode);
      const room = rooms.get(code);
      if (!room || typeof msg.clientToken !== 'string') {
        sendJson(ws, { type: 'error', message: 'Sesión no válida.' });
        return;
      }
      const team = room.teams.find((t) => safeEqual(t.token, msg.clientToken));
      if (!team || room.phase !== 'playing') return;
      ensureTeamLockStates(room, team);
      if (!team.escaped && getTeamRemainingSec(room, team) <= 0) {
        sendJson(ws, {
          type: 'error',
          message: 'Se ha agotado el tiempo de tu equipo.',
        });
        return;
      }
      const lockIdx = room.pack.locks.findIndex((l) => l.id === msg.lockId);
      if (lockIdx === -1) return;
      const lock = room.pack.locks[lockIdx];
      const ls = team.lockStates[lockIdx];
      if (ls.solved) return;
      const nextHint = lock.hints.find((h) => !ls.revealedHintIds.includes(h.id));
      if (!nextHint) {
        sendJson(ws, {
          type: 'error',
          message: 'No quedan más pistas disponibles en este candado.',
        });
        return;
      }
      ls.revealedHintIds.push(nextHint.id);
      ls.hintsUsed += 1;
      ls.penaltySec += nextHint.penaltySec;
      sendJson(ws, {
        type: 'client:hint_revealed',
        lockId: lock.id,
        hintId: nextHint.id,
        text: nextHint.text,
        penaltyAddedSec: nextHint.penaltySec,
      });
      sendTeamBundle(room, team);
      broadcastState(room);
      checkAllTeamsEscaped(room);
      return;
    }
  }
}

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (now - room.lastActivity > ROOM_IDLE_TTL_MS) {
      rooms.delete(code);
      continue;
    }
    if (room.phase === 'playing' && !room.paused) {
      room.elapsedSec += 1;
      room.remainingSec = Math.max(0, room.remainingSec - 1);
      const anyJustTimedOut = room.teams.some(
        (t) => !t.escaped && getTeamRemainingSec(room, t) === 0,
      );
      if (room.remainingSec === 0) {
        finishRoom(room);
      } else if (
        room.teams.length > 0 &&
        room.teams.every((t) => t.escaped || getTeamRemainingSec(room, t) === 0)
      ) {
        finishRoom(room);
      } else if (anyJustTimedOut) {
        broadcastState(room);
      } else {
        broadcast(room, { type: 'timer:tick', timer: buildTimerDTO(room) });
      }
    }
  }
}, 1000);

export function attachEscapeRoutes(
  app: Express,
  isOriginAllowed: (req: Request) => boolean,
): WebSocketServer {
  app.post('/api/escape/session/bind-host', (req, res) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origen no permitido.' });
      return;
    }
    const code = normalizeRoomCode(req.body?.roomCode);
    const token = typeof req.body?.hostToken === 'string' ? req.body.hostToken : '';
    const room = rooms.get(code);
    if (!room || !safeEqual(room.hostToken, token)) {
      res.status(401).json({ error: 'Sesión de profesor no válida.' });
      return;
    }
    setSessionCookie(req, res, COOKIE_ESCAPE_HOST, `${room.code}.${room.hostToken}`);
    res.json({ ok: true });
  });

  app.post('/api/escape/session/bind-client', (req, res) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origen no permitido.' });
      return;
    }
    const code = normalizeRoomCode(req.body?.roomCode);
    const token =
      typeof req.body?.clientToken === 'string' ? req.body.clientToken : '';
    const room = rooms.get(code);
    const team = room?.teams.find((t) => safeEqual(t.token, token));
    if (!room || !team) {
      res.status(401).json({ error: 'Sesión de equipo no válida.' });
      return;
    }
    setSessionCookie(req, res, COOKIE_ESCAPE_CLIENT, `${room.code}.${team.token}`);
    res.json({ ok: true });
  });

  app.post('/api/escape/session/clear', (req, res) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origen no permitido.' });
      return;
    }
    const role = req.body?.role;
    if (role === 'host') {
      clearSessionCookie(req, res, COOKIE_ESCAPE_HOST);
    } else if (role === 'client') {
      clearSessionCookie(req, res, COOKIE_ESCAPE_CLIENT);
    } else {
      clearSessionCookie(req, res, COOKIE_ESCAPE_HOST);
      clearSessionCookie(req, res, COOKIE_ESCAPE_CLIENT);
    }
    res.json({ ok: true });
  });

  const escapeWss = new WebSocketServer({
    noServer: true,
    maxPayload: 512 * 1024,
  });

  escapeWss.on('connection', (ws, req) => {
    socketMeta.set(ws, {
      role: null,
      roomCode: null,
      cookies: parseCookies(req.headers.cookie),
    });
    ws.on('message', (data) => handleMessage(ws, data));
    ws.on('error', () => {
      // Handled in close
    });
    ws.on('close', () => {
      const meta = socketMeta.get(ws);
      if (!meta || !meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      if (meta.role === 'host') {
        if (room.hostSocket === ws) room.hostSocket = null;
      } else if (meta.teamId) {
        const team = room.teams.find((t) => t.id === meta.teamId);
        if (team && team.socket === ws) {
          team.socket = null;
          broadcastState(room);
        }
      }
    });
  });

  return escapeWss;
}
