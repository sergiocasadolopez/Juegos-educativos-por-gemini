export type OrdenRoundType = 'order' | 'classify' | 'connect' | 'timeline';

export type OrdenRoomPhase =
  | 'lobby'
  | 'playing'
  | 'resolving'
  | 'debrief'
  | 'finished';

export type OrdenResolvingReason = 'timeout' | 'all_submitted' | 'manual' | null;

export interface OrdenCard {
  id: string;
  label: string;
  hint?: string;
}

export interface OrdenOrderRound {
  id: string;
  type: 'order';
  title: string;
  prompt: string;
  subject: string;
  explanation?: string;
  axisLeft?: string;
  axisRight?: string;
  /** Ordered array from first (index 0) to last. */
  items: OrdenCard[];
}

export interface OrdenClassifyCategory {
  id: string;
  label: string;
}

export interface OrdenClassifyItem extends OrdenCard {
  categoryId: string;
}

export interface OrdenClassifyRound {
  id: string;
  type: 'classify';
  title: string;
  prompt: string;
  subject: string;
  explanation?: string;
  categories: OrdenClassifyCategory[];
  items: OrdenClassifyItem[];
}

export interface OrdenConnectPair {
  id: string;
  left: string;
  right: string;
  hint?: string;
}

export interface OrdenConnectRound {
  id: string;
  type: 'connect';
  title: string;
  prompt: string;
  subject: string;
  explanation?: string;
  leftLabel?: string;
  rightLabel?: string;
  pairs: OrdenConnectPair[];
}

export interface OrdenTimelineItem extends OrdenCard {
  year: number;
}

export interface OrdenTimelineRound {
  id: string;
  type: 'timeline';
  title: string;
  prompt: string;
  subject: string;
  explanation?: string;
  startYear: number;
  endYear: number;
  /** Whether tick year labels are shown to students by default (default true). */
  showDates: boolean;
  /** Accuracy margin in years (when the event is NOT directly on a visible tick). */
  toleranceYears: number;
  items: OrdenTimelineItem[];
}

export type OrdenRound =
  | OrdenOrderRound
  | OrdenClassifyRound
  | OrdenConnectRound
  | OrdenTimelineRound;

export interface OrdenPack {
  format: 'orden-conexiones-v1';
  id: string;
  title: string;
  subject: string;
  description: string;
  level?: string;
  rounds: OrdenRound[];
}

/** Public version of a round sent to students during 'playing' (solutions stripped). */
export type OrdenPublicRound =
  | {
      id: string;
      type: 'order';
      title: string;
      prompt: string;
      subject: string;
      axisLeft?: string;
      axisRight?: string;
      items: OrdenCard[];
    }
  | {
      id: string;
      type: 'classify';
      title: string;
      prompt: string;
      subject: string;
      categories: OrdenClassifyCategory[];
      items: OrdenCard[];
    }
  | {
      id: string;
      type: 'connect';
      title: string;
      prompt: string;
      subject: string;
      leftLabel?: string;
      rightLabel?: string;
      leftItems: { id: string; label: string; hint?: string }[];
      rightItems: { id: string; label: string }[];
    }
  | {
      id: string;
      type: 'timeline';
      title: string;
      prompt: string;
      subject: string;
      startYear: number;
      endYear: number;
      ticks: number[];
      stepYears: number;
      showDates: boolean;
      toleranceYears: number;
      items: OrdenCard[];
    };

export type OrdenSubmissionPayload =
  | {
      type: 'order';
      orderedIds: string[];
    }
  | {
      type: 'classify';
      assignments: Record<string, string>;
    }
  | {
      type: 'connect';
      links: Record<string, string>;
    }
  | {
      type: 'timeline';
      placements: Record<string, number>;
    };

export interface OrdenTimerDTO {
  durationSec: number;
  remainingSec: number;
  paused: boolean;
  locked: boolean;
  autoAdvance: boolean;
  autoResolveAllSubmitted: boolean;
  pauseAfterRound: boolean;
}

export interface OrdenOrderOverlayRow {
  itemId: string;
  label: string;
  correctPosition: number;
  /** Length = N positions; percentage (0-100) of teams that placed this card at slot idx. */
  slotPcts: number[];
  /** Number of teams per slot idx. */
  slotCounts: number[];
  correctPct: number;
  mostCommonWrongSlot: number | null;
  mostCommonWrongPct: number;
}

export interface OrdenClassifyOverlayRow {
  itemId: string;
  label: string;
  correctCategoryId: string;
  correctCategoryLabel: string;
  categoryCounts: Record<string, number>;
  categoryPcts: Record<string, number>;
  correctPct: number;
  mostCommonWrongCategoryLabel: string | null;
  mostCommonWrongPct: number;
}

export interface OrdenConnectOverlayRow {
  pairId: string;
  left: string;
  correctRight: string;
  /** Target rightId -> count of teams choosing it */
  targetCounts: Record<string, number>;
  targetPcts: Record<string, number>;
  correctPct: number;
  mostCommonWrongRightLabel: string | null;
  mostCommonWrongPct: number;
}

export interface OrdenTimelineOverlayRow {
  itemId: string;
  label: string;
  actualYear: number;
  onExactTick: boolean;
  effectiveTolerance: number;
  avgSubmittedYear: number | null;
  avgAbsError: number | null;
  avgSignedError: number | null;
  avgScore: number;
  submittedYears: number[];
}

export type OrdenRoundOverlay =
  | {
      type: 'order';
      totalResponses: number;
      avgScore: number;
      rows: OrdenOrderOverlayRow[];
      correctOrder: { id: string; label: string }[];
      topMisconception: string | null;
      discussionPrompt: string;
    }
  | {
      type: 'classify';
      totalResponses: number;
      avgScore: number;
      categories: OrdenClassifyCategory[];
      rows: OrdenClassifyOverlayRow[];
      topMisconception: string | null;
      discussionPrompt: string;
    }
  | {
      type: 'connect';
      totalResponses: number;
      avgScore: number;
      rightItems: { id: string; label: string }[];
      rows: OrdenConnectOverlayRow[];
      topMisconception: string | null;
      discussionPrompt: string;
    }
  | {
      type: 'timeline';
      totalResponses: number;
      avgScore: number;
      startYear: number;
      endYear: number;
      ticks: number[];
      stepYears: number;
      showDates: boolean;
      toleranceYears: number;
      rows: OrdenTimelineOverlayRow[];
      topMisconception: string | null;
      discussionPrompt: string;
    };

export interface OrdenTeamRoundResult {
  roundIdx: number;
  roundId: string;
  roundTitle: string;
  roundType: OrdenRoundType;
  submitted: boolean;
  score: number;
  exactMatches: number;
  totalItems: number;
  itemResults: Record<string, boolean>;
  feedbackLine: string;
  submission: OrdenSubmissionPayload | null;
}

export interface OrdenRoundHistoryRecord {
  roundIdx: number;
  roundId: string;
  title: string;
  type: OrdenRoundType;
  subject: string;
  prompt: string;
  explanation: string;
  overlay: OrdenRoundOverlay;
  teamResults: {
    teamId: string;
    nombre: string;
    color: string;
    submitted: boolean;
    score: number;
    exactMatches: number;
    totalItems: number;
  }[];
}

export interface OrdenTeamPublicDTO {
  id: string;
  nombre: string;
  color: string;
  connected: boolean;
  submitted: boolean;
  totalScore: number;
  avgScore: number;
  roundsSubmitted: number;
  perfectRounds: number;
  lastResult: OrdenTeamRoundResult | null;
  history: OrdenTeamRoundResult[];
}

export interface OrdenRoomStateDTO {
  roomCode: string;
  phase: OrdenRoomPhase;
  resolvingReason: OrdenResolvingReason;
  packMeta: {
    id: string;
    title: string;
    subject: string;
    description: string;
    level?: string;
    totalRounds: number;
    roundTypes: OrdenRoundType[];
  };
  currentRoundIdx: number;
  currentRound: OrdenPublicRound | null;
  /** Full solution/explanation only revealed in debrief or finished phases. */
  currentDebrief: OrdenRoundHistoryRecord | null;
  timer: OrdenTimerDTO;
  teams: OrdenTeamPublicDTO[];
  roundHistory: OrdenRoundHistoryRecord[];
  ranking: OrdenTeamPublicDTO[];
}

export type OrdenClientToServerMessage =
  | { type: 'host:auto_resume' }
  | {
      type: 'host:create';
      pack?: OrdenPack;
      packId?: string;
      durationSec?: number;
      autoAdvance?: boolean;
      autoResolveAllSubmitted?: boolean;
      pauseAfterRound?: boolean;
    }
  | {
      type: 'host:set_config';
      roomCode: string;
      hostToken: string;
      durationSec?: number;
      autoAdvance?: boolean;
      autoResolveAllSubmitted?: boolean;
      pauseAfterRound?: boolean;
    }
  | {
      type: 'host:set_pack';
      roomCode: string;
      hostToken: string;
      pack?: OrdenPack;
      packId?: string;
    }
  | {
      type: 'host:kick';
      roomCode: string;
      hostToken: string;
      teamId: string;
    }
  | {
      type: 'host:start';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'host:adjust_timer';
      roomCode: string;
      hostToken: string;
      deltaSec: number;
    }
  | {
      type: 'host:toggle_pause';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'host:toggle_dates';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'host:advance_now';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'host:next_round';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'host:request_csv';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'host:request_report';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'host:request_pack_json';
      roomCode: string;
      hostToken: string;
    }
  | { type: 'client:auto_resume' }
  | {
      type: 'client:join';
      roomCode: string;
      teamName: string;
    }
  | {
      type: 'client:resume';
      roomCode: string;
      clientToken: string;
    }
  | {
      type: 'client:submit';
      roomCode: string;
      clientToken: string;
      roundIdx: number;
      submission: OrdenSubmissionPayload;
    };

export type OrdenServerToClientMessage =
  | {
      type: 'host:created';
      roomCode: string;
      hostToken: string;
      state: OrdenRoomStateDTO;
      resumed?: boolean;
    }
  | { type: 'host:no_session' }
  | {
      type: 'client:joined';
      roomCode: string;
      clientToken: string;
      teamId: string;
      teamName: string;
      draft: OrdenSubmissionPayload | null;
      state: OrdenRoomStateDTO;
      resumed?: boolean;
    }
  | { type: 'client:no_session' }
  | { type: 'room:state'; state: OrdenRoomStateDTO }
  | { type: 'timer:tick'; timer: OrdenTimerDTO }
  | {
      type: 'client:submit_ack';
      roundIdx: number;
      submission: OrdenSubmissionPayload;
    }
  | { type: 'host:csv'; filename: string; content: string }
  | { type: 'host:report'; filename: string; content: string }
  | { type: 'host:pack_json'; filename: string; content: string }
  | { type: 'kicked'; reason: string }
  | { type: 'error'; message: string };
