import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { getDefaultSubastaPackById } from './defaultPacks.ts';
import {
  serializeSubastaPackJson,
  slugifySubastaFilename,
  toPublicSubastaRound,
  validateAndNormalizeSubastaPack,
} from './packFormat.ts';
import type {
  SubastaClientBundleDTO,
  SubastaClientToServerMessage,
  SubastaHostPrivateDTO,
  SubastaLotClientDTO,
  SubastaLotPublicHostDTO,
  SubastaPack,
  SubastaRoomConfigDTO,
  SubastaRoomPhase,
  SubastaRoomStateDTO,
  SubastaRound,
  SubastaRoundReviewDTO,
  SubastaRoundTeamRecord,
  SubastaServerToClientMessage,
  SubastaSubmission,
  SubastaTeamPublicDTO,
  SubastaTimerDTO,
} from './protocol.ts';
import {
  applyBlindBid,
  buildRoundSolutionSummary,
  checkRoundAttempt,
  computeAvgProfitability,
  computeLeaderboards,
  computeRoundProfitability,
  computeTeamReserved,
  generateSubastaCsv,
  generateSubastaReport,
  getMinBidForLot,
  getRoundPenalty,
  getRoundReward,
  initLotBidStates,
  type LotBidState,
  overrideTeamRoundHistory,
  safeImageUrl,
  SUBASTA_DEFAULT_CONFIG,
  SUBASTA_TEAM_COLORS,
  summarizeSubmission,
} from './subastaLogic.ts';

const MAX_ROOMS = 25;
const MAX_TEAMS_PER_ROOM = 30;
const ROOM_IDLE_TTL_MS = 1000 * 60 * 60 * 4;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const COOKIE_HOST = 'je_subasta_host_session';
const COOKIE_CLIENT = 'je_subasta_client_session';

interface TeamRoundDraft {
  submitted: boolean;
  submission: SubastaSubmission | null;
  submissionSummary: string;
  manualNote: string;
  wonLotIds: string[];
  spent: number;
  graded: boolean;
  correct: boolean | null;
  manualOverride?: boolean;
  rewardApplied: number;
  penaltyApplied: number;
  netProfit: number;
  profitabilityPct: number;
}

interface SubastaTeam {
  id: string;
  nombre: string;
  color: string;
  token: string;
  socket: WebSocket | null;
  cash: number;
  history: SubastaRoundTeamRecord[];
  current: TeamRoundDraft;
}

interface SubastaRoom {
  code: string;
  hostToken: string;
  hostSocket: WebSocket | null;
  phase: SubastaRoomPhase;
  pack: SubastaPack;
  config: SubastaRoomConfigDTO;
  roundIndex: number;
  roundRewardOverride: number | null;
  roundPenaltyOverride: number | null;
  bidStates: Record<string, LotBidState>;
  timerPhase: SubastaTimerDTO['phase'];
  timerDurationSec: number;
  timerRemainingSec: number;
  timerPaused: boolean;
  seed: string;
  teams: SubastaTeam[];
  allRoundsReview: SubastaRoundReviewDTO[];
  currentReview: SubastaRoundReviewDTO | null;
  lastActivity: number;
}

interface SocketMeta {
  role: 'host' | 'client' | null;
  roomCode: string | null;
  teamId?: string;
  cookies: Record<string, string>;
}

const rooms = new Map<string, SubastaRoom>();
const socketMeta = new WeakMap<WebSocket, SocketMeta>();

function emptyDraft(): TeamRoundDraft {
  return {
    submitted: false,
    submission: null,
    submissionSummary: '',
    manualNote: '',
    wonLotIds: [],
    spent: 0,
    graded: false,
    correct: null,
    rewardApplied: 0,
    penaltyApplied: 0,
    netProfit: 0,
    profitabilityPct: 0,
  };
}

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

function sendJson(ws: WebSocket | null, payload: SubastaServerToClientMessage): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function broadcast(room: SubastaRoom, payload: SubastaServerToClientMessage): void {
  sendJson(room.hostSocket, payload);
  for (const t of room.teams) {
    sendJson(t.socket, payload);
  }
}

function clampConfig(
  base: SubastaRoomConfigDTO,
  patch?: Partial<SubastaRoomConfigDTO>,
): SubastaRoomConfigDTO {
  if (!patch) return { ...base };
  const intRange = (v: unknown, min: number, max: number, fb: number) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fb;
    return Math.max(min, Math.min(max, Math.round(n)));
  };
  return {
    startingBudget: intRange(patch.startingBudget, 100, 100000, base.startingBudget),
    rewardDefault: intRange(patch.rewardDefault, 0, 100000, base.rewardDefault),
    penaltyDefault: intRange(patch.penaltyDefault, 0, 100000, base.penaltyDefault),
    bidIncrement: intRange(patch.bidIncrement, 1, 10000, base.bidIncrement),
    auctionDurationSec: intRange(patch.auctionDurationSec, 20, 3600, base.auctionDurationSec),
    solvingDurationSec: intRange(patch.solvingDurationSec, 20, 3600, base.solvingDurationSec),
    blindMode:
      patch.blindMode === 'hide_price_and_identity'
        ? 'hide_price_and_identity'
        : patch.blindMode === 'hide_identity'
          ? 'hide_identity'
          : base.blindMode,
    showLotTiers:
      typeof patch.showLotTiers === 'boolean' ? patch.showLotTiers : base.showLotTiers,
    pedagogicalPause:
      typeof patch.pedagogicalPause === 'boolean'
        ? patch.pedagogicalPause
        : base.pedagogicalPause,
    autoCloseAllSubmitted:
      typeof patch.autoCloseAllSubmitted === 'boolean'
        ? patch.autoCloseAllSubmitted
        : base.autoCloseAllSubmitted,
    currencySymbol:
      typeof patch.currencySymbol === 'string' && patch.currencySymbol.trim()
        ? patch.currencySymbol.trim().slice(0, 6)
        : base.currencySymbol,
  };
}

function activeRoundOf(room: SubastaRoom): SubastaRound | null {
  if (room.roundIndex < 0 || room.roundIndex >= room.pack.rounds.length) return null;
  return room.pack.rounds[room.roundIndex] ?? null;
}

function effectiveReward(room: SubastaRoom, round: SubastaRound): number {
  return room.roundRewardOverride !== null
    ? room.roundRewardOverride
    : getRoundReward(round, room.config);
}

function effectivePenalty(room: SubastaRoom, round: SubastaRound): number {
  return room.roundPenaltyOverride !== null
    ? room.roundPenaltyOverride
    : getRoundPenalty(round, room.config);
}

function buildTimerDTO(room: SubastaRoom): SubastaTimerDTO {
  return {
    phase: room.timerPhase,
    durationSec: room.timerDurationSec,
    remainingSec: room.timerRemainingSec,
    paused: room.timerPaused,
  };
}

function buildTeamPublicDTO(
  room: SubastaRoom,
  team: SubastaTeam,
  exposePrivateReservation = false,
): SubastaTeamPublicDTO {
  const reserved =
    room.phase === 'auction' && exposePrivateReservation
      ? computeTeamReserved(room.bidStates, team.id)
      : 0;
  const correctCount = team.history.filter((h) => h.graded && h.correct).length;
  const answeredCount = team.history.filter((h) => h.graded && h.submitted).length;
  const totalSpent = team.history.reduce((sum, h) => sum + h.spent, 0);
  const totalNetProfit = team.history.reduce((sum, h) => sum + h.netProfit, 0);
  const avgProfitabilityPct = computeAvgProfitability(team.history);

  return {
    id: team.id,
    nombre: team.nombre,
    color: team.color,
    connected: Boolean(team.socket && team.socket.readyState === WebSocket.OPEN),
    cash: team.cash,
    reserved,
    availableCash: Math.max(0, team.cash - reserved),
    correctCount,
    answeredCount,
    totalSpent,
    totalNetProfit,
    avgProfitabilityPct,
    currentRoundSubmitted: team.current.submitted,
    currentRoundWonLotCount: team.current.wonLotIds.length,
    currentRoundSpent: team.current.spent,
    currentRoundCorrect: team.current.correct,
    currentRoundGraded: team.current.graded,
    currentRoundSubmissionSummary: team.current.submissionSummary,
    currentRoundManualNote: team.current.manualNote || undefined,
    history: team.history.map((h) => ({ ...h, wonLotIds: [...h.wonLotIds], wonLotTitles: [...h.wonLotTitles] })),
  };
}

function buildProjectorLots(room: SubastaRoom): SubastaLotPublicHostDTO[] {
  const round = activeRoundOf(room);
  if (!round) return [];
  const revealAll = room.phase === 'review' || room.phase === 'finished';

  return round.lots.map((lot) => {
    const st = room.bidStates[lot.id];
    const winner =
      revealAll && st?.leaderTeamId
        ? room.teams.find((t) => t.id === st.leaderTeamId) ?? null
        : null;
    return {
      id: lot.id,
      title: lot.title,
      teaser: lot.teaser,
      tier: lot.tier,
      startingBid: lot.startingBid,
      bidCount: st?.bidCount ?? 0,
      hasBids: Boolean(st?.leaderTeamId),
      currentPrice:
        room.config.blindMode === 'hide_price_and_identity' && !revealAll
          ? lot.startingBid
          : st?.leaderTeamId
            ? st.leaderBid
            : lot.startingBid,
      winnerTeamId: winner?.id ?? null,
      winnerTeamName: winner?.nombre ?? null,
      content: revealAll ? lot.content : undefined,
      imageUrl: revealAll ? safeImageUrl(lot.imageUrl) ?? undefined : undefined,
    };
  });
}

function buildHostPrivateDTO(room: SubastaRoom): SubastaHostPrivateDTO | null {
  const round = activeRoundOf(room);
  if (!round) return null;
  return {
    lots: round.lots.map((lot) => {
      const st = room.bidStates[lot.id];
      const leader = st?.leaderTeamId
        ? room.teams.find((t) => t.id === st.leaderTeamId) ?? null
        : null;
      return {
        id: lot.id,
        title: lot.title,
        leaderTeamId: leader?.id ?? null,
        leaderTeamName: leader?.nombre ?? null,
        leaderBid: st?.leaderBid ?? 0,
        bidCount: st?.bidCount ?? 0,
        content: lot.content,
        imageUrl: safeImageUrl(lot.imageUrl) ?? undefined,
      };
    }),
    solutionSummary: buildRoundSolutionSummary(round),
    explanation: round.explanation ?? '',
    rubric: round.type === 'manual' ? round.rubric : undefined,
  };
}

function buildClientBundle(room: SubastaRoom, team: SubastaTeam): SubastaClientBundleDTO {
  const round = activeRoundOf(room);
  const revealAll = room.phase === 'review' || room.phase === 'finished';

  const lots: SubastaLotClientDTO[] = round
    ? round.lots.map((lot) => {
        const st = room.bidStates[lot.id];
        const myLastBid = st?.lastBidByTeam[team.id] ?? null;
        const isLeading = st?.leaderTeamId === team.id;
        const wonByMe = team.current.wonLotIds.includes(lot.id);
        const status: SubastaLotClientDTO['status'] = isLeading
          ? 'winning'
          : myLastBid !== null
            ? 'outbid'
            : 'none';

        const showContent =
          (room.phase === 'solving' || room.phase === 'grading' || revealAll) &&
          (wonByMe || revealAll);

        const minNextBid =
          room.phase !== 'auction'
            ? null
            : room.config.blindMode === 'hide_price_and_identity' && st?.leaderTeamId && !isLeading
              ? null
              : st
                ? getMinBidForLot(st, room.config.bidIncrement)
                : lot.startingBid;

        return {
          id: lot.id,
          title: lot.title,
          teaser: lot.teaser,
          tier: room.config.showLotTiers ? lot.tier : undefined,
          startingBid: lot.startingBid,
          hasBids: Boolean(st?.leaderTeamId),
          bidCount: st?.bidCount ?? 0,
          status,
          myBid: myLastBid,
          minNextBid,
          wonByMe,
          soldPrice:
            wonByMe || revealAll
              ? st?.leaderTeamId
                ? st.leaderBid
                : undefined
              : undefined,
          content: showContent ? lot.content : undefined,
          imageUrl: showContent ? safeImageUrl(lot.imageUrl) ?? undefined : undefined,
        };
      })
    : [];

  const lastRecord = round
    ? team.history.find((h) => h.roundId === round.id) ?? null
    : null;

  const myReserved =
    room.phase === 'auction' ? computeTeamReserved(room.bidStates, team.id) : 0;

  return {
    phase: room.phase,
    myCash: team.cash,
    myReserved,
    myAvailableCash: Math.max(0, team.cash - myReserved),
    round:
      round && room.phase !== 'lobby'
        ? (() => {
            const pub = toPublicSubastaRound(
              round,
              room.roundIndex,
              room.seed,
              room.config,
            );
            pub.reward = effectiveReward(room, round);
            pub.penalty = effectivePenalty(room, round);
            if (room.phase === 'auction' && !round.showPromptInAuction) {
              pub.prompt = '';
            }
            return pub;
          })()
        : null,
    lots,
    mySubmissionSummary: team.current.submitted ? team.current.submissionSummary : null,
    mySubmitted: team.current.submitted,
    myRoundRecord: lastRecord,
    roundReview: revealAll ? room.currentReview : null,
  };
}

function buildRoomStateDTO(room: SubastaRoom): SubastaRoomStateDTO {
  const teams = room.teams.map((t) => buildTeamPublicDTO(room, t));
  const leaderboards = computeLeaderboards(teams);
  const round = activeRoundOf(room);
  const revealAll = room.phase === 'review' || room.phase === 'finished';

  return {
    roomCode: room.code,
    phase: room.phase,
    roundIndex: room.roundIndex,
    totalRounds: room.pack.rounds.length,
    packMeta: {
      id: room.pack.id,
      title: room.pack.title,
      subject: room.pack.subject,
      description: room.pack.description,
      level: room.pack.level,
      roundTitles: room.pack.rounds.map((r) => r.title),
      roundTypes: room.pack.rounds.map((r) => r.type),
    },
    config: { ...room.config },
    timer: buildTimerDTO(room),
    activeRound:
      round && room.phase !== 'lobby'
        ? {
            id: round.id,
            title: round.title,
            subject: round.subject,
            type: round.type,
            auctionSummary: round.auctionSummary,
            prompt:
              room.phase === 'auction' && !round.showPromptInAuction
                ? ''
                : round.prompt,
            showPromptInAuction: round.showPromptInAuction,
            reward: effectiveReward(room, round),
            penalty: effectivePenalty(room, round),
            submittedCount: room.teams.filter((t) => t.current.submitted).length,
            totalTeams: room.teams.length,
          }
        : null,
    projectorLots: buildProjectorLots(room),
    roundReview: revealAll ? room.currentReview : null,
    teams,
    leaderboards,
    allRoundsReview:
      room.phase === 'review' || room.phase === 'finished'
        ? room.allRoundsReview
        : [],
  };
}

function sendPrivateHost(room: SubastaRoom): void {
  sendJson(room.hostSocket, {
    type: 'host:private',
    privateHost: buildHostPrivateDTO(room),
  });
}

function sendAllClientBundles(room: SubastaRoom): void {
  for (const team of room.teams) {
    sendJson(team.socket, {
      type: 'client:bundle',
      bundle: buildClientBundle(room, team),
    });
  }
}

function broadcastState(room: SubastaRoom): void {
  room.lastActivity = Date.now();
  broadcast(room, { type: 'room:state', state: buildRoomStateDTO(room) });
  sendPrivateHost(room);
  sendAllClientBundles(room);
}

function buildRoundReviewSnapshot(room: SubastaRoom, round: SubastaRound): SubastaRoundReviewDTO {
  const lots: SubastaLotPublicHostDTO[] = round.lots.map((lot) => {
    const st = room.bidStates[lot.id];
    const winner = st?.leaderTeamId
      ? room.teams.find((t) => t.id === st.leaderTeamId) ?? null
      : null;
    return {
      id: lot.id,
      title: lot.title,
      teaser: lot.teaser,
      tier: lot.tier,
      startingBid: lot.startingBid,
      bidCount: st?.bidCount ?? 0,
      hasBids: Boolean(st?.leaderTeamId),
      currentPrice: st?.leaderTeamId ? st.leaderBid : lot.startingBid,
      winnerTeamId: winner?.id ?? null,
      winnerTeamName: winner?.nombre ?? null,
      content: lot.content,
      imageUrl: safeImageUrl(lot.imageUrl) ?? undefined,
    };
  });

  return {
    roundId: round.id,
    roundIndex: room.roundIndex,
    title: round.title,
    type: round.type,
    prompt: round.prompt,
    solutionSummary: buildRoundSolutionSummary(round),
    explanation: round.explanation ?? '',
    reward: effectiveReward(room, round),
    penalty: effectivePenalty(room, round),
    lots,
  };
}

function startAuctionForRound(room: SubastaRoom, index: number): void {
  const round = room.pack.rounds[index];
  if (!round) {
    room.phase = 'finished';
    room.timerPhase = 'idle';
    room.timerPaused = true;
    room.timerRemainingSec = 0;
    broadcastState(room);
    return;
  }
  room.roundIndex = index;
  room.roundRewardOverride = null;
  room.roundPenaltyOverride = null;
  room.bidStates = initLotBidStates(round.lots);
  room.currentReview = null;
  for (const t of room.teams) {
    t.current = emptyDraft();
  }
  room.phase = 'auction';
  room.timerPhase = 'auction';
  room.timerDurationSec = room.config.auctionDurationSec;
  room.timerRemainingSec = room.config.auctionDurationSec;
  room.timerPaused = false;
  broadcastState(room);
}

function closeAuctionAndStartSolving(room: SubastaRoom): void {
  const round = activeRoundOf(room);
  if (!round || room.phase !== 'auction') return;

  for (const t of room.teams) {
    t.current.wonLotIds = [];
    t.current.spent = 0;
  }

  for (const lot of round.lots) {
    const st = room.bidStates[lot.id];
    if (!st || !st.leaderTeamId) continue;
    const winner = room.teams.find((t) => t.id === st.leaderTeamId);
    if (!winner) continue;
    const debit = Math.min(winner.cash, st.leaderBid);
    winner.cash -= debit;
    winner.current.wonLotIds.push(lot.id);
    winner.current.spent += debit;
  }

  room.phase = 'solving';
  room.timerPhase = 'solving';
  room.timerDurationSec = room.config.solvingDurationSec;
  room.timerRemainingSec = room.config.solvingDurationSec;
  room.timerPaused = false;
  broadcastState(room);
}

function upsertTeamRoundRecord(room: SubastaRoom, round: SubastaRound, team: SubastaTeam): void {
  const wonLotTitles = team.current.wonLotIds
    .map((lid) => round.lots.find((l) => l.id === lid)?.title ?? lid);

  const rec: SubastaRoundTeamRecord = {
    roundId: round.id,
    roundIndex: room.roundIndex,
    roundTitle: round.title,
    wonLotIds: [...team.current.wonLotIds],
    wonLotTitles,
    spent: team.current.spent,
    submitted: team.current.submitted,
    submissionSummary: team.current.submissionSummary || 'Sin entregar',
    manualNote: team.current.manualNote || undefined,
    graded: team.current.graded,
    correct: team.current.correct,
    manualOverride: team.current.manualOverride || undefined,
    rewardApplied: team.current.rewardApplied,
    penaltyApplied: team.current.penaltyApplied,
    netProfit: team.current.netProfit,
    profitabilityPct: team.current.profitabilityPct,
    cashAfter: team.cash,
  };

  const existingIdx = team.history.findIndex((h) => h.roundId === round.id);
  if (existingIdx >= 0) {
    team.history[existingIdx] = rec;
  } else {
    team.history.push(rec);
  }
}

function applyTeamGrade(
  room: SubastaRoom,
  round: SubastaRound,
  team: SubastaTeam,
  correct: boolean,
  customReward?: number,
  customPenalty?: number,
): void {
  const wasAlreadyGraded = team.current.graded;
  // Si ya había sido corregido antes en esta ronda, deshacemos el ajuste previo en caja
  if (wasAlreadyGraded) {
    team.cash -= team.current.rewardApplied;
    team.cash += team.current.penaltyApplied;
  }

  const reward =
    typeof customReward === 'number' && Number.isFinite(customReward) && customReward >= 0
      ? Math.round(customReward)
      : effectiveReward(room, round);
  const penalty =
    typeof customPenalty === 'number' && Number.isFinite(customPenalty) && customPenalty >= 0
      ? Math.round(customPenalty)
      : effectivePenalty(room, round);

  const res = computeRoundProfitability({
    spent: team.current.spent,
    correct,
    reward,
    penalty,
  });

  team.cash += res.rewardApplied;
  team.cash -= res.penaltyApplied;
  team.current.graded = true;
  team.current.correct = correct;
  if (wasAlreadyGraded) {
    team.current.manualOverride = true;
  }
  team.current.rewardApplied = res.rewardApplied;
  team.current.penaltyApplied = res.penaltyApplied;
  team.current.netProfit = res.netProfit;
  team.current.profitabilityPct = res.profitabilityPct;

  upsertTeamRoundRecord(room, round, team);
}

function finalizeReview(room: SubastaRoom): void {
  const round = activeRoundOf(room);
  if (!round) return;

  // Asegurar que todo equipo sin calificar queda marcado como incorrecto con penalización
  for (const team of room.teams) {
    if (!team.current.graded) {
      applyTeamGrade(room, round, team, false);
    }
  }

  const review = buildRoundReviewSnapshot(room, round);
  room.currentReview = review;
  const existingIdx = room.allRoundsReview.findIndex((r) => r.roundId === round.id);
  if (existingIdx >= 0) {
    room.allRoundsReview[existingIdx] = review;
  } else {
    room.allRoundsReview.push(review);
  }

  room.timerPhase = 'idle';
  room.timerPaused = true;
  room.timerRemainingSec = 0;

  if (room.roundIndex >= room.pack.rounds.length - 1 && !room.config.pedagogicalPause) {
    room.phase = 'finished';
  } else {
    room.phase = 'review';
  }
  broadcastState(room);
}

function closeSolving(room: SubastaRoom): void {
  const round = activeRoundOf(room);
  if (!round || room.phase !== 'solving') return;

  room.timerPhase = 'idle';
  room.timerPaused = true;
  room.timerRemainingSec = 0;

  if (round.type === 'manual') {
    room.phase = 'grading';
    // Guardamos borrador inicial para mostrar lotes/notas en el panel de evaluación
    for (const team of room.teams) {
      if (!team.current.graded) {
        upsertTeamRoundRecord(room, round, team);
      }
    }
    broadcastState(room);
    return;
  }

  for (const team of room.teams) {
    let ok = false;
    if (team.current.submitted && team.current.submission) {
      ok = checkRoundAttempt(round, team.current.submission).ok;
    }
    applyTeamGrade(room, round, team, ok);
  }

  finalizeReview(room);
}

function updateSocketMeta(ws: WebSocket, update: Partial<SocketMeta>): void {
  const prev = socketMeta.get(ws) ?? { role: null, roomCode: null, cookies: {} };
  socketMeta.set(ws, { ...prev, ...update });
}

function verifyHost(
  ws: WebSocket,
  roomCode: unknown,
  hostToken: unknown,
): SubastaRoom | null {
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
  let msg: SubastaClientToServerMessage;
  try {
    const text =
      typeof rawData === 'string'
        ? rawData
        : Buffer.from(rawData as Buffer).toString('utf8');
    msg = JSON.parse(text) as SubastaClientToServerMessage;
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
      const parsed = parseSessionCookie(meta?.cookies[COOKIE_HOST]);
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
        privateHost: buildHostPrivateDTO(room),
        resumed: true,
      });
      return;
    }

    case 'host:create': {
      if (rooms.size >= MAX_ROOMS) {
        sendJson(ws, {
          type: 'error',
          message: 'Se ha alcanzado el límite de salas activas.',
        });
        return;
      }
      let pack: SubastaPack;
      if (msg.pack) {
        const res = validateAndNormalizeSubastaPack(msg.pack);
        if (!res.valid || !res.pack) {
          sendJson(ws, {
            type: 'error',
            message: res.errors[0] ?? 'El paquete no es válido.',
          });
          return;
        }
        pack = res.pack;
      } else {
        pack = getDefaultSubastaPackById(msg.packId);
      }

      const defaultCfg: SubastaRoomConfigDTO = {
        ...SUBASTA_DEFAULT_CONFIG,
        startingBudget: pack.defaultStartingBudget,
        rewardDefault: pack.defaultReward,
        penaltyDefault: pack.defaultPenalty,
        bidIncrement: pack.defaultBidIncrement,
        auctionDurationSec: pack.defaultAuctionDurationSec,
        solvingDurationSec: pack.defaultSolvingDurationSec,
      };
      const config = clampConfig(defaultCfg, msg.config);
      const code = generateRoomCode();
      const hostToken = generateToken();
      const room: SubastaRoom = {
        code,
        hostToken,
        hostSocket: ws,
        phase: 'lobby',
        pack,
        config,
        roundIndex: -1,
        roundRewardOverride: null,
        roundPenaltyOverride: null,
        bidStates: {},
        timerPhase: 'idle',
        timerDurationSec: config.auctionDurationSec,
        timerRemainingSec: config.auctionDurationSec,
        timerPaused: true,
        seed: `${code}-${Date.now()}`,
        teams: [],
        allRoundsReview: [],
        currentReview: null,
        lastActivity: Date.now(),
      };
      rooms.set(code, room);
      updateSocketMeta(ws, { role: 'host', roomCode: code });
      sendJson(ws, {
        type: 'host:created',
        roomCode: code,
        hostToken,
        state: buildRoomStateDTO(room),
        privateHost: buildHostPrivateDTO(room),
        resumed: false,
      });
      return;
    }

    case 'host:set_pack': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      if (room.phase !== 'lobby') {
        sendJson(ws, {
          type: 'error',
          message: 'Solo puedes cambiar el paquete antes de iniciar la partida.',
        });
        return;
      }
      if (msg.pack) {
        const res = validateAndNormalizeSubastaPack(msg.pack);
        if (!res.valid || !res.pack) {
          sendJson(ws, {
            type: 'error',
            message: res.errors[0] ?? 'El paquete no es válido.',
          });
          return;
        }
        room.pack = res.pack;
      } else {
        room.pack = getDefaultSubastaPackById(msg.packId);
      }
      room.config = clampConfig(room.config, {
        startingBudget: room.pack.defaultStartingBudget,
        rewardDefault: room.pack.defaultReward,
        penaltyDefault: room.pack.defaultPenalty,
        bidIncrement: room.pack.defaultBidIncrement,
        auctionDurationSec: room.pack.defaultAuctionDurationSec,
        solvingDurationSec: room.pack.defaultSolvingDurationSec,
      });
      for (const t of room.teams) {
        t.cash = room.config.startingBudget;
      }
      broadcastState(room);
      return;
    }

    case 'host:set_config': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      const prevBudget = room.config.startingBudget;
      room.config = clampConfig(room.config, msg.config);
      if (room.phase === 'lobby' && room.config.startingBudget !== prevBudget) {
        for (const t of room.teams) {
          t.cash = room.config.startingBudget;
        }
      }
      if (room.phase === 'lobby') {
        room.timerDurationSec = room.config.auctionDurationSec;
        room.timerRemainingSec = room.config.auctionDurationSec;
      }
      broadcastState(room);
      return;
    }

    case 'host:set_round_economy': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      const round = activeRoundOf(room);
      if (!round) return;
      if (typeof msg.reward === 'number' && Number.isFinite(msg.reward) && msg.reward >= 0) {
        room.roundRewardOverride = Math.min(100000, Math.round(msg.reward));
      }
      if (typeof msg.penalty === 'number' && Number.isFinite(msg.penalty) && msg.penalty >= 0) {
        room.roundPenaltyOverride = Math.min(100000, Math.round(msg.penalty));
      }
      broadcastState(room);
      return;
    }

    case 'host:kick': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || room.phase !== 'lobby') return;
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
      room.allRoundsReview = [];
      for (const t of room.teams) {
        t.cash = room.config.startingBudget;
        t.history = [];
        t.current = emptyDraft();
      }
      startAuctionForRound(room, 0);
      return;
    }

    case 'host:toggle_pause': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || (room.phase !== 'auction' && room.phase !== 'solving')) return;
      room.timerPaused = !room.timerPaused;
      broadcast(room, { type: 'timer:tick', timer: buildTimerDTO(room) });
      return;
    }

    case 'host:adjust_timer': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || (room.phase !== 'auction' && room.phase !== 'solving')) return;
      if (
        typeof msg.deltaSec !== 'number' ||
        !Number.isInteger(msg.deltaSec) ||
        Math.abs(msg.deltaSec) > 600
      ) {
        return;
      }
      room.timerRemainingSec = Math.max(
        0,
        Math.min(3600, room.timerRemainingSec + msg.deltaSec),
      );
      if (room.timerRemainingSec === 0) {
        if (room.phase === 'auction') closeAuctionAndStartSolving(room);
        else closeSolving(room);
        return;
      }
      broadcast(room, { type: 'timer:tick', timer: buildTimerDTO(room) });
      return;
    }

    case 'host:close_auction': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || room.phase !== 'auction') return;
      closeAuctionAndStartSolving(room);
      return;
    }

    case 'host:close_solving': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || room.phase !== 'solving') return;
      closeSolving(room);
      return;
    }

    case 'host:grade_team': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      if (room.phase !== 'grading' && room.phase !== 'review' && room.phase !== 'finished') {
        return;
      }
      const team = room.teams.find((t) => t.id === msg.teamId);
      if (!team) return;

      const activeRound = activeRoundOf(room);
      const targetRoundId = msg.roundId ?? activeRound?.id;
      if (!targetRoundId) return;

      const isActiveCurrent =
        activeRound !== null &&
        targetRoundId === activeRound.id &&
        (room.phase === 'grading' || room.phase === 'review');

      if (isActiveCurrent) {
        applyTeamGrade(
          room,
          activeRound,
          team,
          Boolean(msg.correct),
          msg.customReward,
          msg.customPenalty,
        );
      } else {
        const snapshot = room.allRoundsReview.find((r) => r.roundId === targetRoundId);
        const packRound = room.pack.rounds.find((r) => r.id === targetRoundId);
        if (!snapshot && !packRound) return;
        const roundReward = snapshot
          ? snapshot.reward
          : getRoundReward(packRound!, room.config);
        const roundPenalty = snapshot
          ? snapshot.penalty
          : getRoundPenalty(packRound!, room.config);
        const res = overrideTeamRoundHistory({
          history: team.history,
          roundId: targetRoundId,
          currentCash: team.cash,
          correct: Boolean(msg.correct),
          roundReward,
          roundPenalty,
          customReward: msg.customReward,
          customPenalty: msg.customPenalty,
        });
        if (!res.updatedRecord) return;
        team.history = res.history;
        team.cash = res.cash;
        if (activeRound && targetRoundId === activeRound.id) {
          team.current.graded = true;
          team.current.correct = res.updatedRecord.correct;
          team.current.manualOverride = true;
          team.current.rewardApplied = res.updatedRecord.rewardApplied;
          team.current.penaltyApplied = res.updatedRecord.penaltyApplied;
          team.current.netProfit = res.updatedRecord.netProfit;
          team.current.profitabilityPct = res.updatedRecord.profitabilityPct;
        }
      }
      broadcastState(room);
      return;
    }

    case 'host:finalize_grading': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || room.phase !== 'grading') return;
      finalizeReview(room);
      return;
    }

    case 'host:next_round': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || room.phase !== 'review') return;
      if (room.roundIndex + 1 < room.pack.rounds.length) {
        startAuctionForRound(room, room.roundIndex + 1);
      } else {
        room.phase = 'finished';
        room.timerPhase = 'idle';
        room.timerPaused = true;
        broadcastState(room);
      }
      return;
    }

    case 'host:finish_now': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || room.phase === 'finished') return;
      if (room.phase === 'auction') {
        closeAuctionAndStartSolving(room);
      }
      if (room.phase === 'solving') {
        closeSolving(room);
      }
      if (room.phase === 'grading') {
        finalizeReview(room);
      }
      room.phase = 'finished';
      room.timerPhase = 'idle';
      room.timerPaused = true;
      broadcastState(room);
      return;
    }

    case 'host:request_csv': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      const teams = room.teams.map((t) => buildTeamPublicDTO(room, t));
      sendJson(ws, {
        type: 'host:csv',
        filename: `resultados_subasta_${slugifySubastaFilename(room.pack.title)}.csv`,
        content: generateSubastaCsv(room.pack, teams, room.config.currencySymbol),
      });
      return;
    }

    case 'host:request_report': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      const teams = room.teams.map((t) => buildTeamPublicDTO(room, t));
      sendJson(ws, {
        type: 'host:report',
        filename: `informe_subasta_${slugifySubastaFilename(room.pack.title)}.txt`,
        content: generateSubastaReport(room.pack, teams, room.config),
      });
      return;
    }

    case 'host:request_pack_json': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      sendJson(ws, {
        type: 'host:pack_json',
        filename: `${slugifySubastaFilename(room.pack.title)}.json`,
        content: serializeSubastaPackJson(room.pack),
      });
      return;
    }

    case 'client:auto_resume': {
      const meta = socketMeta.get(ws);
      const parsed = parseSessionCookie(meta?.cookies[COOKIE_CLIENT]);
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
          updateSocketMeta(ws, { role: 'client', roomCode: code, teamId: existing.id });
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
          message: 'La partida ya ha comenzado. Solo puedes retomar un equipo desconectado.',
        });
        return;
      }
      if (room.teams.length >= MAX_TEAMS_PER_ROOM) {
        sendJson(ws, { type: 'error', message: 'La sala está llena.' });
        return;
      }
      const id = crypto.randomUUID();
      const token = generateToken();
      const color = SUBASTA_TEAM_COLORS[room.teams.length % SUBASTA_TEAM_COLORS.length];
      const team: SubastaTeam = {
        id,
        nombre: teamName,
        color,
        token,
        socket: ws,
        cash: room.config.startingBudget,
        history: [],
        current: emptyDraft(),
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

    case 'client:place_bid': {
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
      if (room.phase !== 'auction') {
        sendJson(ws, {
          type: 'error',
          message: 'La fase de subasta no está activa en este momento.',
        });
        return;
      }
      const round = activeRoundOf(room);
      const lot = round?.lots.find((l) => l.id === msg.lotId);
      if (!round || !lot) {
        sendJson(ws, { type: 'error', message: 'Lote no encontrado.' });
        return;
      }

      const res = applyBlindBid({
        bidStates: room.bidStates,
        lotId: lot.id,
        teamId: team.id,
        teamCash: team.cash,
        amount: Number(msg.amount),
        bidIncrement: room.config.bidIncrement,
        blindMode: room.config.blindMode,
      });

      if (!res.ok) {
        sendJson(ws, { type: 'error', message: res.error ?? 'Puja no válida.' });
        return;
      }

      if (res.outbidTeamId && res.outbidTeamId !== team.id) {
        const displaced = room.teams.find((t) => t.id === res.outbidTeamId);
        if (displaced) {
          sendJson(displaced.socket, {
            type: 'client:outbid',
            lotId: lot.id,
            lotTitle: lot.title,
            previousBid: res.previousLeaderBid ?? 0,
            minNextBid:
              room.config.blindMode === 'hide_price_and_identity'
                ? null
                : res.newMinNextBid ?? null,
            at: Date.now(),
          });
        }
      }

      sendJson(team.socket, {
        type: 'client:bid_ack',
        lotId: lot.id,
        status: res.status ?? 'winning',
        amount: Math.round(Number(msg.amount)),
        message:
          res.status === 'still_outbid'
            ? 'Tu puja sigue por debajo de la puja líder oculta. Tu dinero no se retiene.'
            : 'Vas ganando este lote. El importe queda reservado de tu presupuesto.',
      });

      broadcastState(room);
      return;
    }

    case 'client:submit_answer': {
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
      if (room.phase !== 'solving') {
        sendJson(ws, {
          type: 'error',
          message: 'El envío de respuestas no está abierto en este momento.',
        });
        return;
      }
      const round = activeRoundOf(room);
      if (!round) return;

      const check = checkRoundAttempt(round, msg.submission);
      if (!check.validFormat) {
        sendJson(ws, { type: 'error', message: check.message });
        return;
      }

      team.current.submitted = true;
      team.current.submission = msg.submission;
      team.current.submissionSummary = summarizeSubmission(round, msg.submission);
      team.current.manualNote =
        msg.submission.type === 'manual' ? msg.submission.note.trim().slice(0, 240) : '';

      sendJson(team.socket, {
        type: 'client:submit_ack',
        summary: team.current.submissionSummary,
        message:
          round.type === 'manual'
            ? 'Marcado como listo. El profesor evaluará vuestra respuesta.'
            : 'Respuesta registrada. Espera a que finalice la ronda.',
      });

      broadcastState(room);

      if (
        room.config.autoCloseAllSubmitted &&
        room.teams.length > 0 &&
        room.teams.every((t) => t.current.submitted)
      ) {
        closeSolving(room);
      }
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
    if (
      (room.phase === 'auction' || room.phase === 'solving') &&
      !room.timerPaused
    ) {
      room.timerRemainingSec = Math.max(0, room.timerRemainingSec - 1);
      if (room.timerRemainingSec === 0) {
        if (room.phase === 'auction') closeAuctionAndStartSolving(room);
        else closeSolving(room);
      } else {
        broadcast(room, { type: 'timer:tick', timer: buildTimerDTO(room) });
      }
    }
  }
}, 1000);

export function attachSubastaRoutes(
  app: Express,
  isOriginAllowed: (req: Request) => boolean,
): WebSocketServer {
  app.post('/api/subasta/session/bind-host', (req, res) => {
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
    setSessionCookie(req, res, COOKIE_HOST, `${room.code}.${room.hostToken}`);
    res.json({ ok: true });
  });

  app.post('/api/subasta/session/bind-client', (req, res) => {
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
    setSessionCookie(req, res, COOKIE_CLIENT, `${room.code}.${team.token}`);
    res.json({ ok: true });
  });

  app.post('/api/subasta/session/clear', (req, res) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origen no permitido.' });
      return;
    }
    const role = req.body?.role;
    if (role === 'host') {
      clearSessionCookie(req, res, COOKIE_HOST);
    } else if (role === 'client') {
      clearSessionCookie(req, res, COOKIE_CLIENT);
    } else {
      clearSessionCookie(req, res, COOKIE_HOST);
      clearSessionCookie(req, res, COOKIE_CLIENT);
    }
    res.json({ ok: true });
  });

  const subastaWss = new WebSocketServer({
    noServer: true,
    maxPayload: 512 * 1024,
  });

  subastaWss.on('connection', (ws, req) => {
    socketMeta.set(ws, {
      role: null,
      roomCode: null,
      cookies: parseCookies(req.headers.cookie),
    });
    ws.on('message', (data) => handleMessage(ws, data));
    ws.on('error', () => {
      // Cleanup handled in close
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

  return subastaWss;
}
