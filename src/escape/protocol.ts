export type EscapeLockType =
  | 'code'
  | 'word'
  | 'number'
  | 'choice'
  | 'multiselect'
  | 'fill'
  | 'order'
  | 'match';

export const ESCAPE_MIN_LOCKS = 2;
export const ESCAPE_MAX_LOCKS = 20;

export type EscapeRoomPhase = 'lobby' | 'playing' | 'finished';

export interface EscapeHint {
  id: string;
  text: string;
  penaltySec: number;
}

export interface EscapeOrderItem {
  id: string;
  label: string;
}

export interface EscapeMatchPair {
  id: string;
  left: string;
  right: string;
}

interface EscapeLockBase {
  id: string;
  title: string;
  subject: string;
  prompt: string;
  clueText?: string;
  clueImageUrl?: string;
  explanation?: string;
  hints: EscapeHint[];
  wrongPenaltySec?: number;
}

export interface EscapeCodeLock extends EscapeLockBase {
  type: 'code';
  solution: string;
  numericOnly?: boolean;
  placeholder?: string;
}

export interface EscapeWordLock extends EscapeLockBase {
  type: 'word';
  acceptedAnswers: string[];
  placeholder?: string;
}

export interface EscapeOrderLock extends EscapeLockBase {
  type: 'order';
  items: EscapeOrderItem[];
}

export interface EscapeMatchLock extends EscapeLockBase {
  type: 'match';
  pairs: EscapeMatchPair[];
}

export interface EscapeOptionItem {
  id: string;
  label: string;
}

export interface EscapeChoiceLock extends EscapeLockBase {
  type: 'choice';
  options: EscapeOptionItem[];
  correctOptionId: string;
}

export interface EscapeMultiSelectLock extends EscapeLockBase {
  type: 'multiselect';
  options: EscapeOptionItem[];
  correctOptionIds: string[];
}

export interface EscapeNumberLock extends EscapeLockBase {
  type: 'number';
  solution: number;
  tolerance: number;
  unit?: string;
  placeholder?: string;
}

export interface EscapeFillLock extends EscapeLockBase {
  type: 'fill';
  /** Texto con marcadores {{hueco}} (de 1 a 6 huecos). */
  template: string;
  /** Lista de respuestas válidas por hueco (separadas por "|" si hay sinónimos). */
  answers: string[];
}

export type EscapeLock =
  | EscapeCodeLock
  | EscapeWordLock
  | EscapeNumberLock
  | EscapeChoiceLock
  | EscapeMultiSelectLock
  | EscapeFillLock
  | EscapeOrderLock
  | EscapeMatchLock;

export interface EscapePack {
  format: 'escape-room-v1';
  id: string;
  title: string;
  subject: string;
  description: string;
  level?: string;
  defaultDurationSec: number;
  defaultWrongPenaltySec: number;
  locks: EscapeLock[];
}

export interface EscapePublicHint {
  id: string;
  penaltySec: number;
  revealed: boolean;
  text: string | null;
}

interface EscapePublicLockBase {
  id: string;
  type: EscapeLockType;
  title: string;
  subject: string;
  prompt: string;
  clueText?: string;
  clueImageUrl?: string;
  hints: EscapePublicHint[];
  wrongPenaltySec: number;
}

export interface EscapePublicCodeLock extends EscapePublicLockBase {
  type: 'code';
  numericOnly: boolean;
  lengthHint: number;
  placeholder: string;
}

export interface EscapePublicWordLock extends EscapePublicLockBase {
  type: 'word';
  placeholder: string;
}

export interface EscapePublicOrderLock extends EscapePublicLockBase {
  type: 'order';
  items: EscapeOrderItem[];
}

export interface EscapePublicMatchLock extends EscapePublicLockBase {
  type: 'match';
  leftItems: { id: string; label: string }[];
  rightItems: { id: string; label: string }[];
}

export interface EscapePublicChoiceLock extends EscapePublicLockBase {
  type: 'choice';
  options: EscapeOptionItem[];
}

export interface EscapePublicMultiSelectLock extends EscapePublicLockBase {
  type: 'multiselect';
  options: EscapeOptionItem[];
  expectedCountHint?: number;
}

export interface EscapePublicNumberLock extends EscapePublicLockBase {
  type: 'number';
  unit?: string;
  placeholder: string;
}

export interface EscapePublicFillLock extends EscapePublicLockBase {
  type: 'fill';
  /** Segmentos de texto alternando con los huecos (segments.length === blankCount + 1). */
  segments: string[];
  blankCount: number;
}

export type EscapePublicLock =
  | EscapePublicCodeLock
  | EscapePublicWordLock
  | EscapePublicNumberLock
  | EscapePublicChoiceLock
  | EscapePublicMultiSelectLock
  | EscapePublicFillLock
  | EscapePublicOrderLock
  | EscapePublicMatchLock;

export type EscapeLockSubmission =
  | { type: 'code'; value: string }
  | { type: 'word'; value: string }
  | { type: 'number'; value: string }
  | { type: 'choice'; optionId: string }
  | { type: 'multiselect'; optionIds: string[] }
  | { type: 'fill'; values: string[] }
  | { type: 'order'; orderedIds: string[] }
  | { type: 'match'; links: Record<string, string> };

export interface EscapeLockAttemptFeedback {
  ok: boolean;
  message: string;
  matchedCount?: number;
  totalCount?: number;
  penaltyAddedSec?: number;
  explanation?: string;
  at: number;
}

export interface EscapeTeamLockState {
  lockId: string;
  solved: boolean;
  attempts: number;
  wrongAttempts: number;
  hintsUsed: number;
  revealedHintIds: string[];
  penaltySec: number;
  solvedAtElapsedSec: number | null;
  lastFeedback: EscapeLockAttemptFeedback | null;
}

export interface EscapeTeamPublicDTO {
  id: string;
  nombre: string;
  color: string;
  connected: boolean;
  currentLockIdx: number;
  solvedCount: number;
  totalLocks: number;
  failedAttempts: number;
  hintsUsed: number;
  totalPenaltySec: number;
  escaped: boolean;
  timedOut: boolean;
  escapedElapsedSec: number | null;
  escapedRemainingSec: number | null;
  remainingSec: number;
  effectiveTimeSec: number;
  score: number;
  lockStates: EscapeTeamLockState[];
}

export interface EscapeLockSummaryDTO {
  lockId: string;
  index: number;
  title: string;
  type: EscapeLockType;
  subject: string;
  solvedBy: number;
  totalTeams: number;
  totalAttempts: number;
  totalWrongAttempts: number;
  totalHintsUsed: number;
  avgSolvedSec: number | null;
}

export interface EscapeLockSolutionDTO {
  lockId: string;
  index: number;
  title: string;
  type: EscapeLockType;
  subject: string;
  prompt: string;
  solutionSummary: string;
  explanation: string;
  hints: EscapeHint[];
}

export interface EscapeTimerDTO {
  durationSec: number;
  remainingSec: number;
  elapsedSec: number;
  paused: boolean;
}

export interface EscapeNoticeDTO {
  id: string;
  text: string;
  sentAt: number;
}

export interface EscapePackMetaDTO {
  id: string;
  title: string;
  subject: string;
  description: string;
  level?: string;
  totalLocks: number;
  lockTypes: EscapeLockType[];
  defaultDurationSec: number;
  defaultWrongPenaltySec: number;
}

export interface EscapeRoomStateDTO {
  roomCode: string;
  phase: EscapeRoomPhase;
  packMeta: EscapePackMetaDTO;
  timer: EscapeTimerDTO;
  notice: EscapeNoticeDTO | null;
  teams: EscapeTeamPublicDTO[];
  ranking: EscapeTeamPublicDTO[];
  lockSummaries: EscapeLockSummaryDTO[];
  solutionReview: EscapeLockSolutionDTO[] | null;
}

export interface EscapeClientLockBundle {
  locks: EscapePublicLock[];
  unlockedExplanations: Record<string, string>;
}

export type EscapeClientToServerMessage =
  | { type: 'host:auto_resume' }
  | {
      type: 'host:create';
      packId?: string;
      pack?: unknown;
      durationSec?: number;
      wrongPenaltySec?: number;
    }
  | {
      type: 'host:set_config';
      roomCode: string;
      hostToken: string;
      durationSec?: number;
      wrongPenaltySec?: number;
    }
  | {
      type: 'host:set_pack';
      roomCode: string;
      hostToken: string;
      packId?: string;
      pack?: unknown;
    }
  | { type: 'host:kick'; roomCode: string; hostToken: string; teamId: string }
  | { type: 'host:start'; roomCode: string; hostToken: string }
  | { type: 'host:toggle_pause'; roomCode: string; hostToken: string }
  | {
      type: 'host:adjust_timer';
      roomCode: string;
      hostToken: string;
      deltaSec: number;
    }
  | {
      type: 'host:broadcast_notice';
      roomCode: string;
      hostToken: string;
      text: string;
    }
  | { type: 'host:clear_notice'; roomCode: string; hostToken: string }
  | {
      type: 'host:unlock_next_for_team';
      roomCode: string;
      hostToken: string;
      teamId: string;
    }
  | {
      type: 'host:reveal_hint_for_team';
      roomCode: string;
      hostToken: string;
      teamId: string;
      lockId: string;
    }
  | { type: 'host:finish_now'; roomCode: string; hostToken: string }
  | { type: 'host:request_csv'; roomCode: string; hostToken: string }
  | { type: 'host:request_report'; roomCode: string; hostToken: string }
  | { type: 'host:request_pack_json'; roomCode: string; hostToken: string }
  | { type: 'client:auto_resume' }
  | { type: 'client:join'; roomCode: string; teamName: string }
  | { type: 'client:resume'; roomCode: string; clientToken: string }
  | {
      type: 'client:attempt_lock';
      roomCode: string;
      clientToken: string;
      lockId: string;
      submission: EscapeLockSubmission;
    }
  | {
      type: 'client:request_hint';
      roomCode: string;
      clientToken: string;
      lockId: string;
    };

export type EscapeServerToClientMessage =
  | { type: 'error'; message: string }
  | { type: 'host:no_session' }
  | {
      type: 'host:created';
      roomCode: string;
      hostToken: string;
      state: EscapeRoomStateDTO;
      solutions: EscapeLockSolutionDTO[];
      resumed: boolean;
    }
  | { type: 'host:solutions'; solutions: EscapeLockSolutionDTO[] }
  | { type: 'host:csv'; filename: string; content: string }
  | { type: 'host:report'; filename: string; content: string }
  | { type: 'host:pack_json'; filename: string; content: string }
  | { type: 'client:no_session' }
  | {
      type: 'client:joined';
      roomCode: string;
      clientToken: string;
      teamId: string;
      teamName: string;
      state: EscapeRoomStateDTO;
      bundle: EscapeClientLockBundle;
      resumed: boolean;
    }
  | { type: 'client:bundle'; bundle: EscapeClientLockBundle }
  | {
      type: 'client:attempt_result';
      lockId: string;
      feedback: EscapeLockAttemptFeedback;
    }
  | {
      type: 'client:hint_revealed';
      lockId: string;
      hintId: string;
      text: string;
      penaltyAddedSec: number;
    }
  | { type: 'room:state'; state: EscapeRoomStateDTO }
  | { type: 'timer:tick'; timer: EscapeTimerDTO }
  | { type: 'kicked'; reason: string };
