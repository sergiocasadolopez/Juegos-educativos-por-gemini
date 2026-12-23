import crypto from 'node:crypto';
import type http from 'node:http';
import express, { type Express } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { CLASS_DEFINITIONS, isValidPreferenceOrder, type PublicRoleClass } from './classes.ts';
import {
  activateTeamPower,
  advanceTeamByChoice,
  castChallengeVote,
  castTeamVote,
  createTeamGameState,
  forceMoveTeam,
  getTeamMovementOptions,
  resolveTeamChallenge,
  type TeamGameState,
} from './gameEngine.ts';
import type {
  RpgClientToServerMessage,
  RpgFeedEntry,
  RpgMemberPublicDTO,
  RpgPhase,
  RpgServerToClientMessage,
  RpgStorySummaryDTO,
  RpgStudentRankingRow,
  RpgStudentStateDTO,
  RpgTeacherStateDTO,
  RpgTeamTeacherDTO,
  VoteMode,
} from './protocol.ts';
import {
  analyzeStoryGraph,
  computeGridLayout,
  getPageDisplayLabel,
  inferEndingType,
  parseStoryFile,
  stripChallengeAnswer,
  stripImagesFromStory,
  type NormalizedGridLayout,
  type StoryData,
  type StoryGraphAnalysis,
} from './storyFormat.ts';
import {
  buildResultsTextSummary,
  computeStudentScores,
  type SessionResultSnapshot,
  type StudentSilenceStats,
} from './scoring.ts';
import {
  buildStudentFogMap,
  computeRemainingSeconds,
  type SessionTimerSnapshot,
} from './sessionExtras.ts';
import { buildTeams } from './teamBuilder.ts';
import {
  appendTeamChatMessage,
  applySilencePenaltyOutcome,
  createSilencePenalty,
  sanitizeChatText,
  type ActiveSilencePenalty,
  type TeamChatMessage,
} from './silenceGames.ts';

const MAX_RPG_ROOMS = 25;
const MAX_STUDENTS_PER_ROOM = 120;
const ROOM_IDLE_TTL_MS = 1000 * 60 * 60 * 4;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const COOKIE_RPG_HOST = 'je_rpg_host_session';
const COOKIE_RPG_CLIENT = 'je_rpg_client_session';

interface CachedImage {
  mime: string;
  buffer: Buffer;
}

interface LobbyStudent {
  id: string;
  name: string;
  token: string;
  socket: WebSocket | null;
  preferences: [PublicRoleClass, PublicRoleClass, PublicRoleClass];
}

interface RpgRoom {
  code: string;
  hostToken: string;
  hostSocket: WebSocket | null;
  phase: RpgPhase;
  voteMode: VoteMode;
  storyFull: StoryData | null;
  storyStripped: StoryData | null;
  graph: StoryGraphAnalysis | null;
  grid: NormalizedGridLayout | null;
  images: Map<string, CachedImage>;
  students: LobbyStudent[];
  teams: TeamGameState[];
  rogueCount: number;
  firstChoiceMatches: number;
  feed: RpgFeedEntry[];
  chatMessagesByTeam: Map<string, TeamChatMessage[]>;
  silencePenaltiesByStudent: Map<string, ActiveSilencePenalty>;
  silenceStatsByStudent: Map<string, StudentSilenceStats>;
  timerDurationSeconds: number | null;
  timerStartedAt: number | null;
  timerPausedAt: number | null;
  timerTotalPausedMs: number;
  resultSnapshot: SessionResultSnapshot | null;
  lastActivity: number;
}

interface SocketMeta {
  role: 'host' | 'client' | null;
  roomCode: string | null;
  studentId?: string;
  cookies: Record<string, string>;
}

const rpgRooms = new Map<string, RpgRoom>();
const socketMeta = new WeakMap<WebSocket, SocketMeta>();

function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, 28);
}

function generateRoomCode(): string {
  for (let i = 0; i < 100; i++) {
    let code = '';
    const bytes = crypto.randomBytes(4);
    for (let j = 0; j < 4; j++) {
      code += CODE_ALPHABET[bytes[j] % CODE_ALPHABET.length];
    }
    if (!rpgRooms.has(code)) return code;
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

function decodeImageDataUrl(dataUrl: string): CachedImage | null {
  const match = /^data:(image\/(?:webp|png|jpeg|jpg|gif));base64,([A-Za-z0-9+/=]+)$/.exec(
    dataUrl.trim(),
  );
  if (!match) return null;
  const mime = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  try {
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 8 * 1024 * 1024) return null;
    return { mime, buffer };
  } catch {
    return null;
  }
}

function isSecureRequest(req: express.Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] ?? '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return req.secure || proto === 'https';
}

function setSessionCookie(
  req: express.Request,
  res: express.Response,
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

function clearSessionCookie(
  req: express.Request,
  res: express.Response,
  name: string,
): void {
  const secure = isSecureRequest(req);
  const parts = [`${name}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (secure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function sendJson(ws: WebSocket | null, payload: RpgServerToClientMessage): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function pushFeed(
  room: RpgRoom,
  text: string,
  tone: RpgFeedEntry['tone'] = 'neutral',
  team?: TeamGameState,
): void {
  room.feed.push({
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    teamId: team?.id,
    teamName: team?.name,
    teamColor: team?.color,
    text,
    tone,
  });
  if (room.feed.length > 80) {
    room.feed.splice(0, room.feed.length - 80);
  }
}

function buildStorySummaryDTO(room: RpgRoom): RpgStorySummaryDTO | null {
  if (!room.storyStripped || !room.graph) return null;
  return {
    title: room.storyStripped.title,
    author: room.storyStripped.author,
    firstPageId: room.storyStripped.firstPageId,
    pageCount: room.storyStripped.pages.length,
    endingCount: room.graph.endingPageIds.length,
    trapCount: room.graph.trapPageIds.size,
    backEdgeCount: room.graph.backEdges.length,
    data: room.storyStripped,
  };
}

function isStudentConnected(room: RpgRoom, studentId: string): boolean {
  const st = room.students.find((s) => s.id === studentId);
  return Boolean(st?.socket && st.socket.readyState === WebSocket.OPEN);
}

function buildTimerSnapshot(room: RpgRoom, now = Date.now()): SessionTimerSnapshot {
  return {
    durationSeconds: room.timerDurationSeconds,
    remainingSeconds: computeRemainingSeconds({
      durationSeconds: room.timerDurationSeconds,
      startedAt: room.timerStartedAt,
      pausedAt: room.timerPausedAt,
      totalPausedMs: room.timerTotalPausedMs,
      now,
    }),
    isRunning:
      room.phase === 'playing' &&
      room.timerDurationSeconds !== null &&
      room.timerDurationSeconds > 0 &&
      room.timerStartedAt !== null &&
      room.timerPausedAt === null,
  };
}

function recordSilenceStat(room: RpgRoom, studentId: string, passed: boolean): void {
  const prev = room.silenceStatsByStudent.get(studentId) ?? { passed: 0, failed: 0 };
  room.silenceStatsByStudent.set(studentId, {
    passed: prev.passed + (passed ? 1 : 0),
    failed: prev.failed + (passed ? 0 : 1),
  });
}

function buildTeacherStateDTO(room: RpgRoom): RpgTeacherStateDTO {
  const teams: RpgTeamTeacherDTO[] = room.teams.map((t) => {
    const page = room.graph?.pageMap.get(t.currentPageId);
    return {
      id: t.id,
      name: t.name,
      color: t.color,
      members: t.members.map((m) => ({
        ...m,
        connected: isStudentConnected(room, m.id),
        activeSilenceTitle: room.silencePenaltiesByStudent.get(m.id)?.title ?? null,
      })),
      currentPageId: t.currentPageId,
      currentPageLabel: getPageDisplayLabel(page),
      visitedPageIds: [...t.visitedPageIds],
      hp: t.hp,
      maxHp: t.maxHp,
      shieldActive: t.shieldActive,
      status: t.status,
      endingType:
        t.status === 'defeated'
          ? 'defeated'
          : t.status === 'ended'
            ? inferEndingType(page)
            : 'playing',
      trapsTriggered: t.trapsTriggered,
      challengesPassed: t.challengesPassed,
      challengesFailed: t.challengesFailed,
      activeChallengeTitle:
        t.activeChallengePageId === t.currentPageId && page?.challenge
          ? page.challenge.title
          : null,
      powersUsed: t.powersUsed,
      votesCount: Object.keys(t.votes).length,
      history: [...t.history],
      lastFeedback: t.lastFeedback,
      finishedAt: t.finishedAt,
    };
  });

  return {
    roomCode: room.code,
    phase: room.phase,
    voteMode: room.voteMode,
    story: buildStorySummaryDTO(room),
    students: room.students.map((s) => ({
      id: s.id,
      name: s.name,
      connected: Boolean(s.socket && s.socket.readyState === WebSocket.OPEN),
      preferences: s.preferences,
    })),
    teams,
    feed: [...room.feed],
    rogueCount: room.rogueCount,
    firstChoiceMatches: room.firstChoiceMatches,
    timer: buildTimerSnapshot(room),
    resultSnapshot: room.resultSnapshot,
  };
}

function buildRankingRows(room: RpgRoom): RpgStudentRankingRow[] {
  return [...room.teams]
    .sort((a, b) => {
      const score = (s: TeamGameState['status']) =>
        s === 'ended' ? 2 : s === 'playing' ? 1 : 0;
      if (score(a.status) !== score(b.status)) return score(b.status) - score(a.status);
      if (a.status === 'ended' && b.status === 'ended') {
        return (a.finishedAt ?? Infinity) - (b.finishedAt ?? Infinity);
      }
      if (b.visitedPageIds.length !== a.visitedPageIds.length) {
        return b.visitedPageIds.length - a.visitedPageIds.length;
      }
      return b.hp - a.hp;
    })
    .map((t) => ({
      teamId: t.id,
      teamName: t.name,
      color: t.color,
      status: t.status,
      hp: t.hp,
      maxHp: t.maxHp,
      visitedCount: t.visitedPageIds.length,
      currentPageLabel: getPageDisplayLabel(room.graph?.pageMap.get(t.currentPageId)),
    }));
}

function buildStudentStateDTO(
  room: RpgRoom,
  student: LobbyStudent,
): RpgStudentStateDTO {
  const team = room.teams.find((t) => t.members.some((m) => m.id === student.id));
  const myMember = team?.members.find((m) => m.id === student.id) ?? null;

  let studentTeamDTO: RpgStudentStateDTO['team'] = null;
  if (team && room.graph) {
    const page = room.graph.pageMap.get(team.currentPageId);
    const activeMembers = team.members.filter((m) => isStudentConnected(room, m.id));
    const eligibleCount = Math.max(1, activeMembers.length || team.members.length);
    const votesNeeded =
      room.voteMode === 'any' ? 1 : Math.floor(eligibleCount / 2) + 1;

    // Secret role visibility: a hidden rogue is visible ONLY to themselves and their teammates once the game has started!
    const members: RpgMemberPublicDTO[] = team.members.map((m) => ({
      id: m.id,
      name: m.name,
      roleClass: m.roleClass,
      connected: isStudentConnected(room, m.id),
      isHiddenRole: m.isHiddenRole,
      preferenceRank: m.preferenceRank,
    }));

    if (page && room.storyStripped) {
      const movementOptions = getTeamMovementOptions(
        team,
        room.storyStripped,
        room.graph,
        room.grid ?? undefined,
      );
      const activeChallenge =
        team.activeChallengePageId === page.id && page.challenge
          ? stripChallengeAnswer(page.challenge)
          : null;
      studentTeamDTO = {
        id: team.id,
        name: team.name,
        color: team.color,
        members,
        currentPage: {
          ...page,
          challenge: activeChallenge ? undefined : null,
        },
        visitedTrail: team.visitedPageIds.map((pid) => ({
          id: pid,
          label: getPageDisplayLabel(room.graph?.pageMap.get(pid)),
        })),
        hp: team.hp,
        maxHp: team.maxHp,
        shieldActive: team.shieldActive,
        powersRemaining: { ...team.powersRemaining },
        eliminatedChoiceIds: [...(team.eliminatedChoicesByPage[page.id] ?? [])],
        hints: [...(team.hintsByPage[page.id] ?? [])],
        votes: { ...team.votes },
        votesNeeded,
        movementOptions,
        activeChallenge,
        challengeVotes: { ...team.challengeVotes },
        eliminatedChallengeOptionIndices: [
          ...(team.eliminatedChallengeOptionsByPage[page.id] ?? []),
        ],
        challengesPassed: team.challengesPassed,
        challengesFailed: team.challengesFailed,
        lastChallengeResult: team.lastChallengeResult,
        status: team.status,
        trapsTriggered: team.trapsTriggered,
        powersUsed: team.powersUsed,
        lastFeedback: team.lastFeedback,
        lastFeedbackTone: team.lastFeedbackTone,
        canGoBack: team.backStack.length > 0,
        chatMessages: [...(room.chatMessagesByTeam.get(team.id) ?? [])],
        fogMap: buildStudentFogMap(
          room.storyStripped,
          room.grid ?? computeGridLayout(room.storyStripped),
          team.visitedPageIds,
          team.currentPageId,
          room.graph,
        ),
      };
    }
  }

  return {
    roomCode: room.code,
    phase: room.phase,
    voteMode: room.voteMode,
    storyTitle: room.storyStripped?.title ?? null,
    storyAuthor: room.storyStripped?.author ?? null,
    storyLoaded: Boolean(room.storyStripped),
    studentId: student.id,
    studentName: student.name,
    preferences: student.preferences,
    myRoleClass: myMember?.roleClass ?? null,
    isHiddenRole: Boolean(myMember?.isHiddenRole),
    waitingCount: room.students.length,
    team: studentTeamDTO,
    ranking: room.phase === 'lobby' ? [] : buildRankingRows(room),
    timer: buildTimerSnapshot(room),
    activeSilencePenalty: room.silencePenaltiesByStudent.get(student.id) ?? null,
  };
}

function broadcastRoomState(room: RpgRoom): void {
  room.lastActivity = Date.now();
  sendJson(room.hostSocket, {
    type: 'rpg_host:state',
    state: buildTeacherStateDTO(room),
  });
  for (const s of room.students) {
    sendJson(s.socket, {
      type: 'rpg_client:state',
      state: buildStudentStateDTO(room, s),
    });
  }
}

function notifyTeam(
  room: RpgRoom,
  team: TeamGameState,
  message: string,
  tone: 'neutral' | 'good' | 'warning' | 'danger' = 'neutral',
): void {
  for (const m of team.members) {
    const st = room.students.find((s) => s.id === m.id);
    if (st) {
      sendJson(st.socket, { type: 'rpg_client:toast', message, tone });
    }
  }
}

function verifyHost(
  ws: WebSocket,
  roomCode: unknown,
  hostToken: unknown,
): RpgRoom | null {
  const code = normalizeRoomCode(roomCode);
  const room = rpgRooms.get(code);
  if (!room) {
    sendJson(ws, { type: 'rpg_error', message: 'La sala RPG no existe o ha expirado.' });
    return null;
  }
  if (typeof hostToken !== 'string' || !safeEqual(room.hostToken, hostToken)) {
    sendJson(ws, { type: 'rpg_error', message: 'Permisos de profesor no válidos.' });
    return null;
  }
  room.hostSocket = ws;
  updateSocketMeta(ws, { role: 'host', roomCode: room.code });
  return room;
}

function updateSocketMeta(ws: WebSocket, update: Partial<SocketMeta>): void {
  const prev = socketMeta.get(ws) ?? { role: null, roomCode: null, cookies: {} };
  socketMeta.set(ws, { ...prev, ...update });
}

function buildSessionSnapshot(
  room: RpgRoom,
  endedReason: SessionResultSnapshot['endedReason'] = 'all_finished',
): SessionResultSnapshot | null {
  if (!room.storyStripped) return null;
  const silenceMap: Record<string, StudentSilenceStats> = {};
  for (const [sid, stats] of room.silenceStatsByStudent.entries()) {
    silenceMap[sid] = stats;
  }
  const students = computeStudentScores(room.teams, room.storyStripped, silenceMap);
  return {
    sessionId: `${room.code}-${Date.now()}`,
    playedAt: new Date().toISOString(),
    roomCode: room.code,
    storyTitle: room.storyStripped.title,
    storyAuthor: room.storyStripped.author,
    teamCount: room.teams.length,
    studentCount: students.length,
    endedEarly: endedReason !== 'all_finished',
    endedReason,
    students,
  };
}

function generateTextReport(room: RpgRoom): string {
  const lines: string[] = [];
  const snapshot = room.resultSnapshot ?? buildSessionSnapshot(room);
  if (snapshot) {
    lines.push(buildResultsTextSummary(snapshot));
    lines.push('');
  }
  lines.push('======================================================');
  lines.push('REGISTRO DETALLADO POR EQUIPO');
  lines.push('======================================================');
  lines.push(`Sala: ${room.code}`);
  lines.push(`Historia: ${room.storyStripped?.title ?? '(sin historia)'}`);
  if (room.storyStripped?.author) {
    lines.push(`Autor: ${room.storyStripped.author}`);
  }
  lines.push(`Total de alumnos: ${room.students.length}`);
  lines.push(`Equipos creados: ${room.teams.length}`);
  lines.push('');

  for (const t of room.teams) {
    const endPage = room.graph?.pageMap.get(t.currentPageId);
    const endingKind = t.status === 'ended' ? inferEndingType(endPage) : null;
    const statusLabel =
      t.status === 'ended'
        ? endingKind === 'good'
          ? 'FINAL BUENO'
          : endingKind === 'bad'
            ? 'FINAL MALO'
            : 'FINAL ALCANZADO'
        : t.status === 'defeated'
          ? 'DERROTADO (0 PV)'
          : 'EN CURSO';
    lines.push(`--- ${t.name} [${statusLabel}] ---`);
    lines.push(`Salud: ${t.hp}/${t.maxHp} PV | Trampas: ${t.trapsTriggered} | Poderes usados: ${t.powersUsed}`);
    lines.push(
      `Integrantes: ${t.members
        .map((m) => `${m.name} (${CLASS_DEFINITIONS[m.roleClass].name}${m.isHiddenRole ? ' · rol oculto' : ''})`)
        .join(', ')}`,
    );
    lines.push('Recorrido:');
    for (const h of t.history) {
      lines.push(
        `  ${h.step}. ${h.pageTitle}${h.choiceText ? ` ← [${h.choiceText}]` : ''} (${h.hpAfter} PV)${h.eventNote ? ` · ${h.eventNote}` : ''}`,
      );
    }
    lines.push('');
  }
  return lines.join('\n');
}

function finishRoomSession(
  room: RpgRoom,
  reason: NonNullable<SessionResultSnapshot['endedReason']>,
): void {
  room.phase = 'finished';
  room.timerPausedAt = Date.now();
  room.silencePenaltiesByStudent.clear();
  room.resultSnapshot = buildSessionSnapshot(room, reason);
  const text =
    reason === 'timer_expired'
      ? 'Tiempo agotado. Partida cerrada automáticamente y puntuaciones listas para descarga.'
      : reason === 'teacher_closed'
        ? 'El profesor ha finalizado la partida anticipadamente. Puntuaciones listas para descarga.'
        : 'Todos los equipos han concluido la aventura. Resultados y puntuaciones listos para descarga.';
  pushFeed(room, text, reason === 'all_finished' ? 'good' : 'warning');
}

function checkAllTeamsFinished(room: RpgRoom): void {
  if (room.teams.length > 0 && room.teams.every((t) => t.status !== 'playing')) {
    if (room.phase !== 'finished') {
      finishRoomSession(room, 'all_finished');
    }
  } else if (room.phase === 'finished' && room.resultSnapshot?.endedReason === 'all_finished') {
    room.phase = 'playing';
    room.timerPausedAt = null;
    room.resultSnapshot = null;
  }
}

function handleMessage(ws: WebSocket, rawData: WebSocket.RawData): void {
  let msg: RpgClientToServerMessage;
  try {
    const text =
      typeof rawData === 'string'
        ? rawData
        : Buffer.from(rawData as Buffer).toString('utf8');
    msg = JSON.parse(text) as RpgClientToServerMessage;
  } catch {
    sendJson(ws, { type: 'rpg_error', message: 'Mensaje no válido.' });
    return;
  }
  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
    sendJson(ws, { type: 'rpg_error', message: 'Formato de mensaje inválido.' });
    return;
  }

  switch (msg.type) {
    case 'rpg_host:auto_resume': {
      const meta = socketMeta.get(ws);
      const parsed = parseSessionCookie(meta?.cookies[COOKIE_RPG_HOST]);
      if (!parsed) {
        sendJson(ws, { type: 'rpg_host:no_session' });
        return;
      }
      const room = rpgRooms.get(parsed.roomCode);
      if (!room || !safeEqual(room.hostToken, parsed.token)) {
        sendJson(ws, { type: 'rpg_host:no_session' });
        return;
      }
      room.hostSocket = ws;
      updateSocketMeta(ws, { role: 'host', roomCode: room.code });
      sendJson(ws, {
        type: 'rpg_host:created',
        roomCode: room.code,
        hostToken: room.hostToken,
        state: buildTeacherStateDTO(room),
        resumed: true,
      });
      return;
    }

    case 'rpg_host:create': {
      if (rpgRooms.size >= MAX_RPG_ROOMS) {
        sendJson(ws, {
          type: 'rpg_error',
          message: 'Se ha alcanzado el límite de salas RPG activas.',
        });
        return;
      }
      const code = generateRoomCode();
      const hostToken = generateToken();
      const voteMode: VoteMode = msg.voteMode === 'any' ? 'any' : 'majority';
      const room: RpgRoom = {
        code,
        hostToken,
        hostSocket: ws,
        phase: 'lobby',
        voteMode,
        storyFull: null,
        storyStripped: null,
        graph: null,
        grid: null,
        images: new Map(),
        students: [],
        teams: [],
        rogueCount: 0,
        firstChoiceMatches: 0,
        feed: [],
        chatMessagesByTeam: new Map(),
        silencePenaltiesByStudent: new Map(),
        silenceStatsByStudent: new Map(),
        timerDurationSeconds: null,
        timerStartedAt: null,
        timerPausedAt: null,
        timerTotalPausedMs: 0,
        resultSnapshot: null,
        lastActivity: Date.now(),
      };
      rpgRooms.set(code, room);
      updateSocketMeta(ws, { role: 'host', roomCode: code });
      sendJson(ws, {
        type: 'rpg_host:created',
        roomCode: code,
        hostToken,
        state: buildTeacherStateDTO(room),
        resumed: false,
      });
      return;
    }

    case 'rpg_host:set_vote_mode': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      room.voteMode = msg.voteMode === 'any' ? 'any' : 'majority';
      broadcastRoomState(room);
      return;
    }

    case 'rpg_host:set_timer': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      const mins =
        typeof msg.durationMinutes === 'number' && Number.isFinite(msg.durationMinutes)
          ? Math.max(0, Math.min(180, Math.trunc(msg.durationMinutes)))
          : 0;
      room.timerDurationSeconds = mins > 0 ? mins * 60 : null;
      if (room.phase === 'playing') {
        room.timerStartedAt = room.timerDurationSeconds ? Date.now() : null;
        room.timerPausedAt = null;
        room.timerTotalPausedMs = 0;
      } else if (room.phase === 'paused') {
        room.timerStartedAt = room.timerDurationSeconds ? Date.now() : null;
        room.timerPausedAt = room.timerDurationSeconds ? Date.now() : null;
        room.timerTotalPausedMs = 0;
      }
      broadcastRoomState(room);
      return;
    }

    case 'rpg_host:add_time': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || !room.timerDurationSeconds) return;
      const extra =
        typeof msg.extraSeconds === 'number' && Number.isFinite(msg.extraSeconds)
          ? Math.max(-600, Math.min(1800, Math.trunc(msg.extraSeconds)))
          : 0;
      room.timerDurationSeconds = Math.max(60, room.timerDurationSeconds + extra);
      pushFeed(
        room,
        `El profesor ajustó el reloj en ${extra >= 0 ? '+' : ''}${Math.round(extra / 60)} min.`,
        'neutral',
      );
      broadcastRoomState(room);
      return;
    }

    case 'rpg_host:force_finish': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      if (room.phase !== 'playing' && room.phase !== 'paused') return;
      finishRoomSession(room, 'teacher_closed');
      broadcastRoomState(room);
      return;
    }

    case 'rpg_host:kick_student': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      if (room.phase !== 'lobby') {
        sendJson(ws, {
          type: 'rpg_error',
          message: 'Solo se pueden retirar alumnos en la sala de espera.',
        });
        return;
      }
      const idx = room.students.findIndex((s) => s.id === msg.studentId);
      if (idx === -1) return;
      const [removed] = room.students.splice(idx, 1);
      sendJson(removed.socket, {
        type: 'rpg_kicked',
        reason: 'El profesor te ha retirado de la sala de espera.',
      });
      broadcastRoomState(room);
      return;
    }

    case 'rpg_host:start': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      if (room.phase !== 'lobby') return;
      if (!room.storyFull || !room.graph) {
        sendJson(ws, {
          type: 'rpg_error',
          message: 'Primero debes cargar un archivo de historia (.json).',
        });
        return;
      }
      if (room.students.length === 0) {
        sendJson(ws, {
          type: 'rpg_error',
          message: 'Debes esperar a que se conecte al menos un alumno.',
        });
        return;
      }

      const built = buildTeams(
        room.students.map((s) => ({
          id: s.id,
          name: s.name,
          preferences: s.preferences,
        })),
      );

      room.teams = built.teams.map((t) => createTeamGameState(t, room.storyFull!));
      room.rogueCount = built.rogueCount;
      room.firstChoiceMatches = built.firstChoiceMatches;
      room.phase = 'playing';
      room.resultSnapshot = null;
      room.feed = [];
      room.chatMessagesByTeam.clear();
      room.silencePenaltiesByStudent.clear();
      room.silenceStatsByStudent.clear();
      room.timerStartedAt = room.timerDurationSeconds ? Date.now() : null;
      room.timerPausedAt = null;
      room.timerTotalPausedMs = 0;
      pushFeed(
        room,
        `Partida iniciada con ${built.teams.length} equipo${built.teams.length === 1 ? '' : 's'} y ${room.students.length} alumno${room.students.length === 1 ? '' : 's'}.`,
        'good',
      );
      broadcastRoomState(room);
      return;
    }

    case 'rpg_host:toggle_pause': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      if (room.phase === 'playing') {
        room.phase = 'paused';
        room.timerPausedAt = Date.now();
        pushFeed(room, 'El profesor ha pausado la partida.', 'warning');
      } else if (room.phase === 'paused') {
        room.phase = 'playing';
        if (room.timerPausedAt) {
          room.timerTotalPausedMs += Math.max(0, Date.now() - room.timerPausedAt);
          room.timerPausedAt = null;
        }
        pushFeed(room, 'La partida se ha reanudado.', 'good');
      }
      broadcastRoomState(room);
      return;
    }

    case 'rpg_host:reset_lobby': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      room.phase = 'lobby';
      room.teams = [];
      room.rogueCount = 0;
      room.firstChoiceMatches = 0;
      room.resultSnapshot = null;
      room.feed = [];
      room.chatMessagesByTeam.clear();
      room.silencePenaltiesByStudent.clear();
      room.silenceStatsByStudent.clear();
      room.timerStartedAt = null;
      room.timerPausedAt = null;
      room.timerTotalPausedMs = 0;
      broadcastRoomState(room);
      return;
    }

    case 'rpg_host:move_team': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || !room.graph) return;
      const team = room.teams.find((t) => t.id === msg.teamId);
      if (!team) return;
      const res = forceMoveTeam(team, room.graph, msg.pageId);
      if (!res.ok) {
        sendJson(ws, { type: 'rpg_error', message: res.error ?? 'No se pudo mover al equipo.' });
        return;
      }
      const label = getPageDisplayLabel(room.graph.pageMap.get(msg.pageId));
      pushFeed(room, `Reubicación manual a "${label}".`, 'neutral', team);
      notifyTeam(room, team, `El profesor movió al equipo a "${label}".`, 'neutral');
      checkAllTeamsFinished(room);
      broadcastRoomState(room);
      return;
    }

    case 'rpg_host:adjust_hp': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      const team = room.teams.find((t) => t.id === msg.teamId);
      if (!team || typeof msg.delta !== 'number' || !Number.isFinite(msg.delta)) return;
      const delta = Math.max(-100, Math.min(100, Math.trunc(msg.delta)));
      team.hp = Math.max(0, Math.min(team.maxHp, team.hp + delta));
      if (team.hp === 0 && team.status === 'playing') {
        team.status = 'defeated';
        team.finishedAt = Date.now();
      } else if (team.hp > 0 && team.status === 'defeated') {
        team.status = 'playing';
        team.finishedAt = null;
      }
      pushFeed(room, `Ajuste manual de salud: ${delta >= 0 ? '+' : ''}${delta} PV.`, 'neutral', team);
      checkAllTeamsFinished(room);
      broadcastRoomState(room);
      return;
    }

    case 'rpg_host:silence_attack': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      if (room.phase !== 'playing') {
        sendJson(ws, {
          type: 'rpg_error',
          message: 'Solo puedes enviar pruebas de silencio con la partida en curso.',
        });
        return;
      }
      const team = room.teams.find((t) => t.id === msg.teamId);
      const member = team?.members.find((m) => m.id === msg.studentId);
      if (!team || !member || team.status !== 'playing') return;
      if (room.silencePenaltiesByStudent.has(member.id)) {
        sendJson(ws, {
          type: 'rpg_error',
          message: `${member.name} ya tiene una prueba de silencio activa.`,
        });
        return;
      }
      const penalty = createSilencePenalty(member.id, team.id);
      room.silencePenaltiesByStudent.set(member.id, penalty);
      pushFeed(
        room,
        `Sanción por hablar enviada a ${member.name}: "${penalty.title}" (${penalty.durationSec} s).`,
        'warning',
        team,
      );
      const student = room.students.find((s) => s.id === member.id);
      if (student) {
        sendJson(student.socket, {
          type: 'rpg_client:toast',
          message: `¡Silencio! El profesor te envió "${penalty.title}" (${penalty.durationSec} s).`,
          tone: 'warning',
        });
      }
      broadcastRoomState(room);
      return;
    }

    case 'rpg_host:request_report': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      const safeTitle = (room.storyStripped?.title ?? 'aventura')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .slice(0, 32);
      sendJson(ws, {
        type: 'rpg_host:report',
        filename: `informe_rol_${safeTitle}_${room.code}.txt`,
        content: generateTextReport(room),
      });
      return;
    }

    case 'rpg_client:auto_resume': {
      const meta = socketMeta.get(ws);
      const parsed = parseSessionCookie(meta?.cookies[COOKIE_RPG_CLIENT]);
      if (!parsed) {
        sendJson(ws, { type: 'rpg_client:no_session' });
        return;
      }
      const room = rpgRooms.get(parsed.roomCode);
      if (!room) {
        sendJson(ws, { type: 'rpg_client:no_session' });
        return;
      }
      const student = room.students.find((s) => safeEqual(s.token, parsed.token));
      if (!student) {
        sendJson(ws, { type: 'rpg_client:no_session' });
        return;
      }
      student.socket = ws;
      updateSocketMeta(ws, {
        role: 'client',
        roomCode: room.code,
        studentId: student.id,
      });
      sendJson(ws, {
        type: 'rpg_client:joined',
        roomCode: room.code,
        clientToken: student.token,
        studentId: student.id,
        state: buildStudentStateDTO(room, student),
        resumed: true,
      });
      broadcastRoomState(room);
      return;
    }

    case 'rpg_client:join': {
      const code = normalizeRoomCode(msg.roomCode);
      const room = rpgRooms.get(code);
      if (!room) {
        sendJson(ws, {
          type: 'rpg_error',
          message: 'No se encontró ninguna sala con ese código.',
        });
        return;
      }
      if (room.phase !== 'lobby') {
        sendJson(ws, {
          type: 'rpg_error',
          message: 'La partida ya ha comenzado. No se admiten nuevos jugadores.',
        });
        return;
      }
      if (room.students.length >= MAX_STUDENTS_PER_ROOM) {
        sendJson(ws, { type: 'rpg_error', message: 'La sala está llena.' });
        return;
      }
      const name = sanitizeName(msg.studentName);
      if (name.length < 2) {
        sendJson(ws, {
          type: 'rpg_error',
          message: 'Introduce un nombre de al menos 2 caracteres.',
        });
        return;
      }
      if (
        room.students.some((s) => s.name.toLowerCase() === name.toLowerCase())
      ) {
        sendJson(ws, {
          type: 'rpg_error',
          message: `Ya hay un alumno conectado con el nombre "${name}".`,
        });
        return;
      }
      if (!isValidPreferenceOrder(msg.preferences)) {
        sendJson(ws, {
          type: 'rpg_error',
          message: 'Ordena las tres clases disponibles sin repetir ninguna.',
        });
        return;
      }

      const id = crypto.randomUUID();
      const token = generateToken();
      const student: LobbyStudent = {
        id,
        name,
        token,
        socket: ws,
        preferences: [...msg.preferences] as [PublicRoleClass, PublicRoleClass, PublicRoleClass],
      };
      room.students.push(student);
      updateSocketMeta(ws, { role: 'client', roomCode: code, studentId: id });
      sendJson(ws, {
        type: 'rpg_client:joined',
        roomCode: code,
        clientToken: token,
        studentId: id,
        state: buildStudentStateDTO(room, student),
        resumed: false,
      });
      broadcastRoomState(room);
      return;
    }

    case 'rpg_client:resume': {
      const code = normalizeRoomCode(msg.roomCode);
      const room = rpgRooms.get(code);
      if (!room || typeof msg.clientToken !== 'string') {
        sendJson(ws, { type: 'rpg_error', message: 'Sesión no encontrada.' });
        return;
      }
      const student = room.students.find((s) => safeEqual(s.token, msg.clientToken));
      if (!student) {
        sendJson(ws, { type: 'rpg_error', message: 'Sesión de alumno no válida.' });
        return;
      }
      student.socket = ws;
      updateSocketMeta(ws, { role: 'client', roomCode: code, studentId: student.id });
      sendJson(ws, {
        type: 'rpg_client:joined',
        roomCode: code,
        clientToken: student.token,
        studentId: student.id,
        state: buildStudentStateDTO(room, student),
        resumed: true,
      });
      broadcastRoomState(room);
      return;
    }

    case 'rpg_client:vote': {
      const code = normalizeRoomCode(msg.roomCode);
      const room = rpgRooms.get(code);
      if (!room || !room.storyFull || !room.graph) return;
      if (room.phase !== 'playing') {
        sendJson(ws, {
          type: 'rpg_error',
          message:
            room.phase === 'paused'
              ? 'La partida está en pausa por el profesor.'
              : 'La partida no está activa.',
        });
        return;
      }
      if (typeof msg.clientToken !== 'string') return;
      const student = room.students.find((s) => safeEqual(s.token, msg.clientToken));
      if (!student) return;
      const team = room.teams.find((t) => t.members.some((m) => m.id === student.id));
      if (!team || team.status !== 'playing') return;

      const currentPage = room.graph.pageMap.get(team.currentPageId);
      if (!currentPage) return;

      const activeMemberIds = team.members
        .filter((m) => isStudentConnected(room, m.id))
        .map((m) => m.id);

      const moveOptions = getTeamMovementOptions(
        team,
        room.storyFull,
        room.graph,
        room.grid ?? undefined,
      );

      const resolution = castTeamVote(
        team,
        student.id,
        msg.choiceId,
        activeMemberIds,
        room.voteMode,
        moveOptions.map((c) => c.id),
      );

      if (resolution.resolvedChoiceId) {
        const chosen = moveOptions.find((c) => c.id === resolution.resolvedChoiceId);
        const res = advanceTeamByChoice(
          team,
          room.storyFull,
          room.graph,
          resolution.resolvedChoiceId,
          Date.now(),
          room.grid ?? undefined,
        );
        if (res.ok) {
          pushFeed(
            room,
            `Eligió "${chosen?.text ?? ''}". ${res.eventMessage ?? ''}`,
            res.reachedEnding
              ? 'good'
              : res.triggeredChallenge
                ? 'warning'
                : res.wasTrap && !res.shieldBlocked
                  ? 'danger'
                  : res.shieldBlocked
                    ? 'good'
                    : 'neutral',
            team,
          );
          if (res.eventMessage) {
            notifyTeam(
              room,
              team,
              res.eventMessage,
              res.reachedEnding
                ? 'good'
                : res.triggeredChallenge
                  ? 'warning'
                  : res.wasTrap && !res.shieldBlocked
                    ? 'danger'
                    : 'neutral',
            );
          }
          checkAllTeamsFinished(room);
        }
      } else if (resolution.tied) {
        notifyTeam(
          room,
          team,
          'Empate en la votación del equipo. Debatid y cambiad vuestro voto para avanzar.',
          'warning',
        );
      }

      broadcastRoomState(room);
      return;
    }

    case 'rpg_client:answer_challenge': {
      const code = normalizeRoomCode(msg.roomCode);
      const room = rpgRooms.get(code);
      if (!room || !room.storyFull || !room.graph) return;
      if (room.phase !== 'playing') {
        sendJson(ws, {
          type: 'rpg_error',
          message: 'La partida está en pausa por el profesor.',
        });
        return;
      }
      if (typeof msg.clientToken !== 'string') return;
      const student = room.students.find((s) => safeEqual(s.token, msg.clientToken));
      if (!student) return;
      const team = room.teams.find((t) => t.members.some((m) => m.id === student.id));
      if (!team || team.status !== 'playing') return;
      const page = room.graph.pageMap.get(team.currentPageId);
      if (!page?.challenge || team.activeChallengePageId !== page.id) return;

      const activeMemberIds = team.members
        .filter((m) => isStudentConnected(room, m.id))
        .map((m) => m.id);

      const resolution = castChallengeVote(
        team,
        student.id,
        msg.optionIndex,
        activeMemberIds,
        room.voteMode,
        page.challenge.options.length,
      );

      if (resolution.resolvedOptionIndex !== null) {
        const res = resolveTeamChallenge(
          team,
          room.storyFull,
          room.graph,
          resolution.resolvedOptionIndex,
        );
        if (res.ok && res.message) {
          pushFeed(
            room,
            res.message,
            res.passed ? 'good' : res.blockedByShield ? 'warning' : 'danger',
            team,
          );
          notifyTeam(
            room,
            team,
            res.message,
            res.passed ? 'good' : res.blockedByShield ? 'warning' : 'danger',
          );
          checkAllTeamsFinished(room);
        }
      } else if (resolution.tied) {
        notifyTeam(
          room,
          team,
          'Empate en la respuesta de la prueba. Debatid y llegad a mayoría.',
          'warning',
        );
      }

      broadcastRoomState(room);
      return;
    }

    case 'rpg_client:use_power': {
      const code = normalizeRoomCode(msg.roomCode);
      const room = rpgRooms.get(code);
      if (!room || !room.graph) return;
      if (room.phase !== 'playing') {
        sendJson(ws, {
          type: 'rpg_error',
          message: 'No puedes usar poderes mientras la partida está en pausa.',
        });
        return;
      }
      if (typeof msg.clientToken !== 'string') return;
      const student = room.students.find((s) => safeEqual(s.token, msg.clientToken));
      if (!student) return;
      const team = room.teams.find((t) => t.members.some((m) => m.id === student.id));
      if (!team) return;

      const res = activateTeamPower(team, room.graph, student.id, msg.powerId);
      if (!res.ok) {
        sendJson(ws, { type: 'rpg_error', message: res.error ?? 'No se pudo activar el poder.' });
        return;
      }
      if (res.message) {
        pushFeed(room, res.message, 'good', team);
        notifyTeam(room, team, res.message, 'good');
      }
      broadcastRoomState(room);
      return;
    }

    case 'rpg_client:chat': {
      const code = normalizeRoomCode(msg.roomCode);
      const room = rpgRooms.get(code);
      if (!room) return;
      if (typeof msg.clientToken !== 'string') return;
      const student = room.students.find((s) => safeEqual(s.token, msg.clientToken));
      if (!student) return;
      const team = room.teams.find((t) => t.members.some((m) => m.id === student.id));
      const member = team?.members.find((m) => m.id === student.id);
      if (!team || !member) return;
      const clean = sanitizeChatText(msg.text);
      if (!clean) return;
      const chatMsg: TeamChatMessage = {
        id: crypto.randomUUID(),
        teamId: team.id,
        senderId: student.id,
        senderName: student.name,
        senderRole: member.roleClass,
        text: clean,
        timestamp: Date.now(),
      };
      const prev = room.chatMessagesByTeam.get(team.id) ?? [];
      room.chatMessagesByTeam.set(team.id, appendTeamChatMessage(prev, chatMsg));
      broadcastRoomState(room);
      return;
    }

    case 'rpg_client:silence_result': {
      const code = normalizeRoomCode(msg.roomCode);
      const room = rpgRooms.get(code);
      if (!room) return;
      if (typeof msg.clientToken !== 'string') return;
      const student = room.students.find((s) => safeEqual(s.token, msg.clientToken));
      if (!student) return;
      const penalty = room.silencePenaltiesByStudent.get(student.id);
      if (!penalty || penalty.id !== msg.penaltyId) return;
      room.silencePenaltiesByStudent.delete(student.id);
      const team = room.teams.find((t) => t.id === penalty.teamId);
      if (!team) return;
      const withinGrace = Date.now() <= penalty.expiresAt + 2000;
      const passed = Boolean(msg.passed) && withinGrace;
      recordSilenceStat(room, student.id, passed);
      const outcome = applySilencePenaltyOutcome(team, penalty, passed, student.name);
      pushFeed(room, outcome.message, passed ? 'good' : 'danger', team);
      notifyTeam(room, team, outcome.message, passed ? 'good' : 'danger');
      checkAllTeamsFinished(room);
      broadcastRoomState(room);
      return;
    }
  }
}

export function attachRpgRoutes(
  app: Express,
  isOriginAllowed: (req: http.IncomingMessage) => boolean,
): WebSocketServer {
  // Upload full story JSON (with embedded base64 images) for a specific room
  app.post(
    '/api/rpg/rooms/:code/story',
    express.json({ limit: '25mb' }),
    (req, res) => {
      if (!isOriginAllowed(req)) {
        res.status(403).json({ error: 'Origen no permitido.' });
        return;
      }
      const code = normalizeRoomCode(req.params.code);
      const room = rpgRooms.get(code);
      if (!room) {
        res.status(404).json({ error: 'Sala RPG no encontrada.' });
        return;
      }
      const hostToken = String(req.headers['x-host-token'] ?? '');
      if (!hostToken || !safeEqual(room.hostToken, hostToken)) {
        res.status(401).json({ error: 'No autorizado para modificar esta sala.' });
        return;
      }
      if (room.phase !== 'lobby') {
        res.status(409).json({
          error: 'No se puede cambiar la historia una vez iniciada la partida.',
        });
        return;
      }

      try {
        const parsed = parseStoryFile(req.body?.storyFile ?? req.body);
        const images = new Map<string, CachedImage>();
        for (const p of parsed.story.pages) {
          if (p.picture?.dataUrl) {
            const decoded = decodeImageDataUrl(p.picture.dataUrl);
            if (decoded) images.set(p.id, decoded);
          }
        }
        const stripped = stripImagesFromStory(parsed.story);
        room.storyFull = parsed.story;
        room.storyStripped = stripped;
        room.graph = analyzeStoryGraph(stripped);
        room.grid = computeGridLayout(stripped);
        room.images = images;
        broadcastRoomState(room);
        res.json({ ok: true, story: buildStorySummaryDTO(room) });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'No se pudo leer el archivo de historia.',
        });
      }
    },
  );

  // Serve cached room images by pageId cleanly over HTTP
  app.get('/api/rpg/rooms/:code/image/:pageId', (req, res) => {
    const code = normalizeRoomCode(req.params.code);
    const room = rpgRooms.get(code);
    if (!room) {
      res.status(404).end();
      return;
    }
    const img = room.images.get(String(req.params.pageId));
    if (!img) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', img.mime);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(img.buffer);
  });

  app.post('/api/rpg/session/bind-host', (req, res) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origen no permitido.' });
      return;
    }
    const code = normalizeRoomCode(req.body?.roomCode);
    const token = typeof req.body?.hostToken === 'string' ? req.body.hostToken : '';
    const room = rpgRooms.get(code);
    if (!room || !safeEqual(room.hostToken, token)) {
      res.status(401).json({ error: 'Sesión RPG de profesor no válida.' });
      return;
    }
    setSessionCookie(req, res, COOKIE_RPG_HOST, `${room.code}.${room.hostToken}`);
    res.json({ ok: true });
  });

  app.post('/api/rpg/session/bind-client', (req, res) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origen no permitido.' });
      return;
    }
    const code = normalizeRoomCode(req.body?.roomCode);
    const token = typeof req.body?.clientToken === 'string' ? req.body.clientToken : '';
    const room = rpgRooms.get(code);
    const student = room?.students.find((s) => safeEqual(s.token, token));
    if (!room || !student) {
      res.status(401).json({ error: 'Sesión RPG de alumno no válida.' });
      return;
    }
    setSessionCookie(req, res, COOKIE_RPG_CLIENT, `${room.code}.${student.token}`);
    res.json({ ok: true });
  });

  app.post('/api/rpg/session/clear', (req, res) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origen no permitido.' });
      return;
    }
    const role = req.body?.role;
    if (role === 'host') {
      clearSessionCookie(req, res, COOKIE_RPG_HOST);
    } else if (role === 'client') {
      clearSessionCookie(req, res, COOKIE_RPG_CLIENT);
    } else {
      clearSessionCookie(req, res, COOKIE_RPG_HOST);
      clearSessionCookie(req, res, COOKIE_RPG_CLIENT);
    }
    res.json({ ok: true });
  });

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 64 * 1024,
  });

  wss.on('connection', (ws, req) => {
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
      const room = rpgRooms.get(meta.roomCode);
      if (!room) return;
      if (meta.role === 'host') {
        if (room.hostSocket === ws) room.hostSocket = null;
      } else if (meta.studentId) {
        const student = room.students.find((s) => s.id === meta.studentId);
        if (student && student.socket === ws) {
          student.socket = null;
          broadcastRoomState(room);
        }
      }
    });
  });

  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rpgRooms.entries()) {
      if (now - room.lastActivity > ROOM_IDLE_TTL_MS) {
        rpgRooms.delete(code);
        continue;
      }
      let expiredAny = false;
      for (const [studentId, penalty] of [...room.silencePenaltiesByStudent.entries()]) {
        if (now > penalty.expiresAt + 2000) {
          room.silencePenaltiesByStudent.delete(studentId);
          recordSilenceStat(room, studentId, false);
          const team = room.teams.find((t) => t.id === penalty.teamId);
          const student = room.students.find((s) => s.id === studentId);
          if (team) {
            const outcome = applySilencePenaltyOutcome(
              team,
              penalty,
              false,
              student?.name ?? 'Alumno',
              now,
            );
            pushFeed(room, outcome.message, 'danger', team);
            notifyTeam(room, team, outcome.message, 'danger');
            checkAllTeamsFinished(room);
            expiredAny = true;
          }
        }
      }
      if (room.phase === 'playing' && room.timerDurationSeconds && room.timerStartedAt) {
        const rem = computeRemainingSeconds({
          durationSeconds: room.timerDurationSeconds,
          startedAt: room.timerStartedAt,
          pausedAt: room.timerPausedAt,
          totalPausedMs: room.timerTotalPausedMs,
          now,
        });
        if (rem !== null && rem <= 0) {
          finishRoomSession(room, 'timer_expired');
          expiredAny = true;
        }
      }
      if (expiredAny) broadcastRoomState(room);
    }
  }, 1_000).unref();

  return wss;
}
