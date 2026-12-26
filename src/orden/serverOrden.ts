import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { getDefaultPackById } from './defaultPacks.ts';
import {
  aggregateRoundOverlay,
  computeFeedbackLine,
  generateOrdenCsv,
  generateOrdenReport,
  ORDEN_DEFAULT_TIMER_SEC,
  ORDEN_TEAM_COLORS,
  scoreRoundSubmission,
  validateSubmission,
} from './ordenLogic.ts';
import {
  serializePackJson,
  slugifyFilename,
  toPublicRound,
  validateAndNormalizePack,
} from './packFormat.ts';
import type {
  OrdenClientToServerMessage,
  OrdenPack,
  OrdenResolvingReason,
  OrdenRoundHistoryRecord,
  OrdenRoomPhase,
  OrdenRoomStateDTO,
  OrdenServerToClientMessage,
  OrdenSubmissionPayload,
  OrdenTeamPublicDTO,
  OrdenTeamRoundResult,
  OrdenTimerDTO,
} from './protocol.ts';

const MAX_ORDEN_ROOMS = 25;
const MAX_TEAMS_PER_ROOM = 30;
const RESOLVING_TIMEOUT_DELAY_MS = 2200;
const RESOLVING_ALL_SUBMITTED_DELAY_MS = 1400;
const ROOM_IDLE_TTL_MS = 1000 * 60 * 60 * 4;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const COOKIE_ORDEN_HOST = 'je_orden_host_session';
const COOKIE_ORDEN_CLIENT = 'je_orden_client_session';

interface OrdenLobbyTeam {
  id: string;
  nombre: string;
  color: string;
  token: string;
  socket: WebSocket | null;
  draft: OrdenSubmissionPayload | null;
  submitted: boolean;
  totalScore: number;
  roundsSubmitted: number;
  perfectRounds: number;
  history: OrdenTeamRoundResult[];
}

interface OrdenRoom {
  code: string;
  hostToken: string;
  hostSocket: WebSocket | null;
  phase: OrdenRoomPhase;
  resolvingReason: OrdenResolvingReason;
  pack: OrdenPack;
  currentRoundIdx: number;
  roundSeed: string;
  teams: OrdenLobbyTeam[];
  durationSec: number;
  remainingSec: number;
  paused: boolean;
  locked: boolean;
  autoAdvance: boolean;
  autoResolveAllSubmitted: boolean;
  pauseAfterRound: boolean;
  resolvingTimeout: NodeJS.Timeout | null;
  lastActivity: number;
  roundHistory: OrdenRoundHistoryRecord[];
  showDatesOverrides: Record<number, boolean>;
}

interface SocketMeta {
  role: 'host' | 'client' | null;
  roomCode: string | null;
  teamId?: string;
  cookies: Record<string, string>;
}

const rooms = new Map<string, OrdenRoom>();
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

function sendJson(ws: WebSocket | null, payload: OrdenServerToClientMessage): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function broadcast(room: OrdenRoom, payload: OrdenServerToClientMessage): void {
  sendJson(room.hostSocket, payload);
  for (const t of room.teams) {
    sendJson(t.socket, payload);
  }
}

function buildTimerDTO(room: OrdenRoom): OrdenTimerDTO {
  return {
    durationSec: room.durationSec,
    remainingSec: room.remainingSec,
    paused: room.paused,
    locked: room.locked,
    autoAdvance: room.autoAdvance,
    autoResolveAllSubmitted: room.autoResolveAllSubmitted,
    pauseAfterRound: room.pauseAfterRound,
  };
}

function buildTeamPublicDTOs(room: OrdenRoom): OrdenTeamPublicDTO[] {
  const completedCount = room.roundHistory.length;
  return room.teams.map((t) => ({
    id: t.id,
    nombre: t.nombre,
    color: t.color,
    connected: Boolean(t.socket && t.socket.readyState === WebSocket.OPEN),
    submitted: t.submitted,
    totalScore: t.totalScore,
    avgScore: completedCount > 0 ? Math.round(t.totalScore / completedCount) : 0,
    roundsSubmitted: t.roundsSubmitted,
    perfectRounds: t.perfectRounds,
    lastResult: t.history.length > 0 ? t.history[t.history.length - 1] : null,
    history: [...t.history],
  }));
}

function buildRoomStateDTO(room: OrdenRoom): OrdenRoomStateDTO {
  const teams = buildTeamPublicDTOs(room);
  const ranking = [...teams].sort(
    (a, b) =>
      b.totalScore - a.totalScore ||
      b.perfectRounds - a.perfectRounds ||
      a.nombre.localeCompare(b.nombre),
  );
  const activeRound =
    room.phase === 'lobby' || room.phase === 'finished'
      ? null
      : room.pack.rounds[room.currentRoundIdx] ?? null;

  const currentDebrief =
    room.phase === 'debrief' || room.phase === 'finished'
      ? room.roundHistory[room.roundHistory.length - 1] ?? null
      : null;

  return {
    roomCode: room.code,
    phase: room.phase,
    resolvingReason: room.resolvingReason,
    packMeta: {
      id: room.pack.id,
      title: room.pack.title,
      subject: room.pack.subject,
      description: room.pack.description,
      level: room.pack.level,
      totalRounds: room.pack.rounds.length,
      roundTypes: room.pack.rounds.map((r) => r.type),
    },
    currentRoundIdx: room.currentRoundIdx,
    currentRound:
      activeRound && (room.phase === 'playing' || room.phase === 'resolving')
        ? toPublicRound(
            activeRound,
            `${room.roundSeed}:${room.currentRoundIdx}`,
            room.showDatesOverrides[room.currentRoundIdx],
          )
        : null,
    currentDebrief,
    timer: buildTimerDTO(room),
    teams,
    roundHistory: room.roundHistory,
    ranking,
  };
}

function broadcastState(room: OrdenRoom): void {
  room.lastActivity = Date.now();
  broadcast(room, { type: 'room:state', state: buildRoomStateDTO(room) });
}

function updateSocketMeta(ws: WebSocket, update: Partial<SocketMeta>): void {
  const prev = socketMeta.get(ws) ?? { role: null, roomCode: null, cookies: {} };
  socketMeta.set(ws, { ...prev, ...update });
}

function verifyHost(
  ws: WebSocket,
  roomCode: unknown,
  hostToken: unknown,
): OrdenRoom | null {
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

function resolveCurrentRound(room: OrdenRoom): void {
  if (room.resolvingTimeout) {
    clearTimeout(room.resolvingTimeout);
    room.resolvingTimeout = null;
  }
  if (room.phase !== 'playing' && room.phase !== 'resolving') return;

  const round = room.pack.rounds[room.currentRoundIdx];
  if (!round) {
    room.phase = 'finished';
    room.paused = true;
    room.locked = true;
    room.remainingSec = 0;
    broadcastState(room);
    return;
  }

  const perTeamSubmissions: { submission: OrdenSubmissionPayload | null; score: number }[] = [];
  const teamResultsSummary: OrdenRoundHistoryRecord['teamResults'] = [];

  const showDatesOverride = room.showDatesOverrides[room.currentRoundIdx];
  for (const team of room.teams) {
    const submitted = team.submitted && team.draft !== null;
    const scored = scoreRoundSubmission(round, submitted ? team.draft : null, showDatesOverride);
    if (submitted) {
      team.roundsSubmitted += 1;
      if (scored.score === 100) team.perfectRounds += 1;
    }
    team.totalScore += scored.score;

    const roundResult: OrdenTeamRoundResult = {
      roundIdx: room.currentRoundIdx,
      roundId: round.id,
      roundTitle: round.title,
      roundType: round.type,
      submitted,
      score: scored.score,
      exactMatches: scored.exactMatches,
      totalItems: scored.totalItems,
      itemResults: scored.itemResults,
      feedbackLine: computeFeedbackLine(scored.score, round.type, submitted),
      submission: submitted ? team.draft : null,
    };
    team.history.push(roundResult);
    team.submitted = false;
    team.draft = null;

    perTeamSubmissions.push({
      submission: roundResult.submission,
      score: scored.score,
    });
    teamResultsSummary.push({
      teamId: team.id,
      nombre: team.nombre,
      color: team.color,
      submitted,
      score: scored.score,
      exactMatches: scored.exactMatches,
      totalItems: scored.totalItems,
    });
  }

  const overlay = aggregateRoundOverlay(round, perTeamSubmissions, showDatesOverride);
  room.roundHistory.push({
    roundIdx: room.currentRoundIdx,
    roundId: round.id,
    title: round.title,
    type: round.type,
    subject: round.subject,
    prompt: round.prompt,
    explanation: round.explanation ?? '',
    overlay,
    teamResults: teamResultsSummary,
  });

  room.resolvingReason = null;
  room.locked = true;
  room.paused = true;
  room.remainingSec = 0;

  if (room.pauseAfterRound || room.currentRoundIdx >= room.pack.rounds.length - 1) {
    room.phase =
      room.currentRoundIdx >= room.pack.rounds.length - 1 && !room.pauseAfterRound
        ? 'finished'
        : 'debrief';
  } else {
    openNextRound(room);
    return;
  }

  broadcastState(room);
}

function openNextRound(room: OrdenRoom): void {
  if (room.currentRoundIdx + 1 >= room.pack.rounds.length) {
    room.phase = 'finished';
    room.paused = true;
    room.locked = true;
    room.remainingSec = 0;
    broadcastState(room);
    return;
  }
  room.currentRoundIdx += 1;
  room.phase = 'playing';
  room.resolvingReason = null;
  room.remainingSec = room.durationSec;
  room.paused = false;
  room.locked = false;
  for (const t of room.teams) {
    t.draft = null;
    t.submitted = false;
  }
  broadcastState(room);
}

function triggerRoundLock(
  room: OrdenRoom,
  reason: 'timeout' | 'all_submitted',
): void {
  if (room.phase !== 'playing') return;
  room.locked = true;
  room.paused = true;
  room.resolvingReason = reason;
  if (reason === 'timeout') {
    room.remainingSec = 0;
  }
  if (reason === 'all_submitted' || room.autoAdvance) {
    room.phase = 'resolving';
    broadcastState(room);
    if (room.resolvingTimeout) clearTimeout(room.resolvingTimeout);
    const delay =
      reason === 'all_submitted'
        ? RESOLVING_ALL_SUBMITTED_DELAY_MS
        : RESOLVING_TIMEOUT_DELAY_MS;
    room.resolvingTimeout = setTimeout(() => {
      resolveCurrentRound(room);
    }, delay);
  } else {
    broadcastState(room);
  }
}

function maybeAutoResolveAllSubmitted(room: OrdenRoom): void {
  if (
    !room.autoResolveAllSubmitted ||
    room.phase !== 'playing' ||
    room.locked ||
    room.teams.length === 0
  ) {
    return;
  }
  if (room.teams.every((t) => t.submitted)) {
    triggerRoundLock(room, 'all_submitted');
  }
}

function handleMessage(ws: WebSocket, rawData: WebSocket.RawData): void {
  let msg: OrdenClientToServerMessage;
  try {
    const text =
      typeof rawData === 'string'
        ? rawData
        : Buffer.from(rawData as Buffer).toString('utf8');
    msg = JSON.parse(text) as OrdenClientToServerMessage;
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
      const parsed = parseSessionCookie(meta?.cookies[COOKIE_ORDEN_HOST]);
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
        resumed: true,
      });
      return;
    }

    case 'host:create': {
      if (rooms.size >= MAX_ORDEN_ROOMS) {
        sendJson(ws, {
          type: 'error',
          message: 'Se ha alcanzado el límite de salas activas.',
        });
        return;
      }

      let pack: OrdenPack;
      if (msg.pack) {
        const res = validateAndNormalizePack(msg.pack);
        if (!res.valid || !res.pack) {
          sendJson(ws, {
            type: 'error',
            message: res.errors[0] ?? 'El paquete no es válido.',
          });
          return;
        }
        pack = res.pack;
      } else {
        pack = getDefaultPackById(msg.packId);
      }

      const durationSec =
        typeof msg.durationSec === 'number' &&
        Number.isInteger(msg.durationSec) &&
        msg.durationSec >= 15 &&
        msg.durationSec <= 1800
          ? msg.durationSec
          : ORDEN_DEFAULT_TIMER_SEC;

      const code = generateRoomCode();
      const hostToken = generateToken();
      const room: OrdenRoom = {
        code,
        hostToken,
        hostSocket: ws,
        phase: 'lobby',
        resolvingReason: null,
        pack,
        currentRoundIdx: 0,
        roundSeed: `${code}-${Date.now()}`,
        teams: [],
        durationSec,
        remainingSec: durationSec,
        paused: true,
        locked: false,
        autoAdvance: typeof msg.autoAdvance === 'boolean' ? msg.autoAdvance : true,
        autoResolveAllSubmitted:
          typeof msg.autoResolveAllSubmitted === 'boolean'
            ? msg.autoResolveAllSubmitted
            : true,
        pauseAfterRound:
          typeof msg.pauseAfterRound === 'boolean' ? msg.pauseAfterRound : true,
        resolvingTimeout: null,
        lastActivity: Date.now(),
        roundHistory: [],
        showDatesOverrides: {},
      };
      rooms.set(code, room);
      updateSocketMeta(ws, { role: 'host', roomCode: code });
      sendJson(ws, {
        type: 'host:created',
        roomCode: code,
        hostToken,
        state: buildRoomStateDTO(room),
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
        msg.durationSec >= 15 &&
        msg.durationSec <= 1800
      ) {
        room.durationSec = msg.durationSec;
        if (room.phase === 'lobby') room.remainingSec = msg.durationSec;
      }
      if (typeof msg.autoAdvance === 'boolean') room.autoAdvance = msg.autoAdvance;
      if (typeof msg.autoResolveAllSubmitted === 'boolean') {
        room.autoResolveAllSubmitted = msg.autoResolveAllSubmitted;
      }
      if (typeof msg.pauseAfterRound === 'boolean') {
        room.pauseAfterRound = msg.pauseAfterRound;
      }
      broadcastState(room);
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
        const res = validateAndNormalizePack(msg.pack);
        if (!res.valid || !res.pack) {
          sendJson(ws, {
            type: 'error',
            message: res.errors[0] ?? 'El paquete no es válido.',
          });
          return;
        }
        room.pack = res.pack;
      } else {
        room.pack = getDefaultPackById(msg.packId);
      }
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
      room.currentRoundIdx = 0;
      room.roundHistory = [];
      room.showDatesOverrides = {};
      room.phase = 'playing';
      room.resolvingReason = null;
      room.remainingSec = room.durationSec;
      room.paused = false;
      room.locked = false;
      for (const t of room.teams) {
        t.draft = null;
        t.submitted = false;
        t.totalScore = 0;
        t.roundsSubmitted = 0;
        t.perfectRounds = 0;
        t.history = [];
      }
      broadcastState(room);
      return;
    }

    case 'host:adjust_timer': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || room.phase !== 'playing') return;
      if (
        typeof msg.deltaSec !== 'number' ||
        !Number.isInteger(msg.deltaSec) ||
        Math.abs(msg.deltaSec) > 600
      ) {
        return;
      }
      room.remainingSec = Math.max(0, Math.min(1800, room.remainingSec + msg.deltaSec));
      if (room.remainingSec > 0 && room.locked) {
        room.locked = false;
        room.resolvingReason = null;
      }
      if (room.remainingSec === 0) {
        triggerRoundLock(room, 'timeout');
        return;
      }
      broadcast(room, { type: 'timer:tick', timer: buildTimerDTO(room) });
      return;
    }

    case 'host:toggle_pause': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || room.phase !== 'playing') return;
      room.paused = !room.paused;
      broadcast(room, { type: 'timer:tick', timer: buildTimerDTO(room) });
      return;
    }

    case 'host:toggle_dates': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || (room.phase !== 'playing' && room.phase !== 'resolving')) return;
      const round = room.pack.rounds[room.currentRoundIdx];
      if (!round || round.type !== 'timeline') return;
      const current = room.showDatesOverrides[room.currentRoundIdx] ?? round.showDates;
      room.showDatesOverrides[room.currentRoundIdx] = !current;
      broadcastState(room);
      return;
    }

    case 'host:advance_now': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || (room.phase !== 'playing' && room.phase !== 'resolving')) return;
      resolveCurrentRound(room);
      return;
    }

    case 'host:next_round': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || room.phase !== 'debrief') return;
      openNextRound(room);
      return;
    }

    case 'host:request_csv': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      sendJson(ws, {
        type: 'host:csv',
        filename: `resultados_orden_${slugifyFilename(room.pack.title)}.csv`,
        content: generateOrdenCsv(room.pack, buildTeamPublicDTOs(room), room.roundHistory),
      });
      return;
    }

    case 'host:request_report': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      sendJson(ws, {
        type: 'host:report',
        filename: `informe_orden_${slugifyFilename(room.pack.title)}.txt`,
        content: generateOrdenReport(room.pack, buildTeamPublicDTOs(room), room.roundHistory),
      });
      return;
    }

    case 'host:request_pack_json': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      sendJson(ws, {
        type: 'host:pack_json',
        filename: `${slugifyFilename(room.pack.title)}.json`,
        content: serializePackJson(room.pack),
      });
      return;
    }

    case 'client:auto_resume': {
      const meta = socketMeta.get(ws);
      const parsed = parseSessionCookie(meta?.cookies[COOKIE_ORDEN_CLIENT]);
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
        draft: team.draft,
        state: buildRoomStateDTO(room),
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

      // Allow reclaiming a disconnected team seat mid-game with exact name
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
            draft: existing.draft,
            state: buildRoomStateDTO(room),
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
          message: 'La sesión ya ha empezado. Solo puedes retomar un equipo desconectado.',
        });
        return;
      }
      if (room.teams.length >= MAX_TEAMS_PER_ROOM) {
        sendJson(ws, { type: 'error', message: 'La sala está llena.' });
        return;
      }

      const id = crypto.randomUUID();
      const token = generateToken();
      const color = ORDEN_TEAM_COLORS[room.teams.length % ORDEN_TEAM_COLORS.length];
      const team: OrdenLobbyTeam = {
        id,
        nombre: teamName,
        color,
        token,
        socket: ws,
        draft: null,
        submitted: false,
        totalScore: 0,
        roundsSubmitted: 0,
        perfectRounds: 0,
        history: [],
      };
      room.teams.push(team);
      updateSocketMeta(ws, { role: 'client', roomCode: code, teamId: id });
      sendJson(ws, {
        type: 'client:joined',
        roomCode: code,
        clientToken: token,
        teamId: id,
        teamName,
        draft: null,
        state: buildRoomStateDTO(room),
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
        draft: team.draft,
        state: buildRoomStateDTO(room),
        resumed: true,
      });
      broadcastState(room);
      return;
    }

    case 'client:submit': {
      const code = normalizeRoomCode(msg.roomCode);
      const room = rooms.get(code);
      if (!room) {
        sendJson(ws, { type: 'error', message: 'La sala no está disponible.' });
        return;
      }
      if (typeof msg.clientToken !== 'string') {
        sendJson(ws, { type: 'error', message: 'Sesión no válida.' });
        return;
      }
      const team = room.teams.find((t) => safeEqual(t.token, msg.clientToken));
      if (!team) {
        sendJson(ws, { type: 'error', message: 'Equipo no autorizado.' });
        return;
      }
      if (room.phase !== 'playing' || room.locked || room.remainingSec <= 0) {
        sendJson(ws, {
          type: 'error',
          message: 'El tiempo de este reto ha terminado y ya no se aceptan envíos.',
        });
        return;
      }
      if (msg.roundIdx !== room.currentRoundIdx) {
        sendJson(ws, {
          type: 'error',
          message: 'El reto ya ha avanzado. Espera a la pantalla actualizada.',
        });
        return;
      }
      const round = room.pack.rounds[room.currentRoundIdx];
      const check = validateSubmission(round, msg.submission);
      if (!check.valid) {
        sendJson(ws, {
          type: 'error',
          message: check.error ?? 'Respuesta incompleta o inválida.',
        });
        return;
      }
      team.draft = msg.submission;
      team.submitted = true;
      sendJson(ws, {
        type: 'client:submit_ack',
        roundIdx: room.currentRoundIdx,
        submission: msg.submission,
      });
      broadcastState(room);
      maybeAutoResolveAllSubmitted(room);
      return;
    }
  }
}

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (now - room.lastActivity > ROOM_IDLE_TTL_MS) {
      if (room.resolvingTimeout) clearTimeout(room.resolvingTimeout);
      rooms.delete(code);
      continue;
    }
    if (room.phase === 'playing' && !room.paused && !room.locked) {
      room.remainingSec = Math.max(0, room.remainingSec - 1);
      if (room.remainingSec === 0) {
        triggerRoundLock(room, 'timeout');
      } else {
        broadcast(room, { type: 'timer:tick', timer: buildTimerDTO(room) });
      }
    }
  }
}, 1000);

export function attachOrdenRoutes(
  app: Express,
  isOriginAllowed: (req: Request) => boolean,
): WebSocketServer {
  app.post('/api/orden/session/bind-host', (req, res) => {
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
    setSessionCookie(req, res, COOKIE_ORDEN_HOST, `${room.code}.${room.hostToken}`);
    res.json({ ok: true });
  });

  app.post('/api/orden/session/bind-client', (req, res) => {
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
    setSessionCookie(req, res, COOKIE_ORDEN_CLIENT, `${room.code}.${team.token}`);
    res.json({ ok: true });
  });

  app.post('/api/orden/session/clear', (req, res) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origen no permitido.' });
      return;
    }
    const role = req.body?.role;
    if (role === 'host') {
      clearSessionCookie(req, res, COOKIE_ORDEN_HOST);
    } else if (role === 'client') {
      clearSessionCookie(req, res, COOKIE_ORDEN_CLIENT);
    } else {
      clearSessionCookie(req, res, COOKIE_ORDEN_HOST);
      clearSessionCookie(req, res, COOKIE_ORDEN_CLIENT);
    }
    res.json({ ok: true });
  });

  const ordenWss = new WebSocketServer({
    noServer: true,
    maxPayload: 256 * 1024,
  });

  ordenWss.on('connection', (ws, req) => {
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

  return ordenWss;
}
