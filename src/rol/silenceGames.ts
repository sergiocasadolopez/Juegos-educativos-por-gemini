import type { RoleClass } from './classes';
import type { TeamGameState } from './gameEngine';

export type SilenceGameKind =
  | 'reflex_dots'
  | 'number_order'
  | 'color_match'
  | 'odd_one_out'
  | 'rapid_tap';

export interface SilenceGameConfig {
  kind: SilenceGameKind;
  title: string;
  shortInstruction: string;
  durationSec: number;
  hpPenalty: number;
}

export const SILENCE_HP_PENALTY = 10;
export const MAX_CHAT_LENGTH = 240;
export const MAX_CHAT_MESSAGES = 60;

export const SILENCE_GAMES: SilenceGameConfig[] = [
  {
    kind: 'reflex_dots',
    title: 'Caza de puntos',
    shortInstruction: 'Pulsa 5 puntos luminosos antes de que termine el tiempo.',
    durationSec: 10,
    hpPenalty: SILENCE_HP_PENALTY,
  },
  {
    kind: 'number_order',
    title: 'Orden rápido',
    shortInstruction: 'Pulsa los números del 1 al 6 en orden ascendente.',
    durationSec: 12,
    hpPenalty: SILENCE_HP_PENALTY,
  },
  {
    kind: 'color_match',
    title: 'Ojo al color',
    shortInstruction: 'Pulsa la palabra cuya TINTA coincida con el color pedido (3 rondas).',
    durationSec: 12,
    hpPenalty: SILENCE_HP_PENALTY,
  },
  {
    kind: 'odd_one_out',
    title: 'Encuentra el intruso',
    shortInstruction: 'Detecta y pulsa el único símbolo distinto (2 rondas).',
    durationSec: 11,
    hpPenalty: SILENCE_HP_PENALTY,
  },
  {
    kind: 'rapid_tap',
    title: 'Pulso veloz',
    shortInstruction: 'Llena la barra dando 12 toques rápidos.',
    durationSec: 8,
    hpPenalty: SILENCE_HP_PENALTY,
  },
];

export interface ActiveSilencePenalty {
  id: string;
  studentId: string;
  teamId: string;
  kind: SilenceGameKind;
  title: string;
  instruction: string;
  durationSec: number;
  hpPenalty: number;
  startedAt: number;
  expiresAt: number;
}

export interface TeamChatMessage {
  id: string;
  teamId: string;
  senderId: string;
  senderName: string;
  senderRole: RoleClass;
  text: string;
  timestamp: number;
}

export function createSilencePenalty(
  studentId: string,
  teamId: string,
  options?: { kind?: SilenceGameKind; now?: number; random?: () => number },
): ActiveSilencePenalty {
  const now = options?.now ?? Date.now();
  const rand = options?.random ?? Math.random;
  const config =
    options?.kind != null
      ? SILENCE_GAMES.find((g) => g.kind === options.kind) ?? SILENCE_GAMES[0]
      : SILENCE_GAMES[Math.floor(rand() * SILENCE_GAMES.length) % SILENCE_GAMES.length];
  return {
    id: `sil-${now}-${Math.floor(rand() * 1_000_000)}`,
    studentId,
    teamId,
    kind: config.kind,
    title: config.title,
    instruction: config.shortInstruction,
    durationSec: config.durationSec,
    hpPenalty: config.hpPenalty,
    startedAt: now,
    expiresAt: now + config.durationSec * 1000,
  };
}

export function sanitizeChatText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_CHAT_LENGTH);
  return cleaned.length > 0 ? cleaned : null;
}

export function appendTeamChatMessage(
  existing: TeamChatMessage[],
  msg: TeamChatMessage,
): TeamChatMessage[] {
  const next = [...existing, msg];
  if (next.length > MAX_CHAT_MESSAGES) {
    return next.slice(next.length - MAX_CHAT_MESSAGES);
  }
  return next;
}

export interface SilenceOutcomeResult {
  hpDelta: number;
  defeated: boolean;
  message: string;
}

export function applySilencePenaltyOutcome(
  team: TeamGameState,
  penalty: ActiveSilencePenalty,
  passed: boolean,
  studentName: string,
  now = Date.now(),
): SilenceOutcomeResult {
  if (passed) {
    const message = `${studentName} superó "${penalty.title}" a tiempo. Sin pérdida de vida.`;
    team.lastFeedback = message;
    team.lastFeedbackTone = 'good';
    return { hpDelta: 0, defeated: false, message };
  }

  const before = team.hp;
  team.hp = Math.max(0, team.hp - penalty.hpPenalty);
  const hpDelta = team.hp - before;
  let defeated = false;
  let message = `${studentName} falló "${penalty.title}" (sanción por hablar). El equipo pierde ${penalty.hpPenalty} PV.`;

  if (team.hp === 0 && team.status === 'playing') {
    team.status = 'defeated';
    team.finishedAt = now;
    defeated = true;
    message = `${studentName} falló "${penalty.title}" (sanción por hablar) y el equipo cayó a 0 PV.`;
  }

  team.lastFeedback = message;
  team.lastFeedbackTone = 'danger';
  return { hpDelta, defeated, message };
}
