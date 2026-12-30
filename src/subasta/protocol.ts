export const SUBASTA_MAX_ROUNDS = 15;
export const SUBASTA_MIN_ROUNDS = 1;
export const SUBASTA_MAX_LOTS_PER_ROUND = 10;
export const SUBASTA_MIN_LOTS_PER_ROUND = 1;

export type SubastaRoundType =
  | 'choice'
  | 'multiselect'
  | 'number'
  | 'word'
  | 'fill'
  | 'order'
  | 'match'
  | 'manual';

export type SubastaLotTier = 'direct' | 'intermediate' | 'indirect';

export type SubastaRoomPhase =
  | 'lobby'
  | 'auction'
  | 'solving'
  | 'grading'
  | 'review'
  | 'finished';

export type SubastaBlindMode = 'hide_identity' | 'hide_price_and_identity';

export type SubastaBidStatus = 'none' | 'winning' | 'outbid';

export interface SubastaOptionItem {
  id: string;
  label: string;
}

export interface SubastaOrderItem {
  id: string;
  label: string;
}

export interface SubastaMatchPair {
  id: string;
  left: string;
  right: string;
}

export interface SubastaLot {
  id: string;
  title: string;
  /** Descripción pública que ven los equipos durante la subasta (sin revelar la pista real) */
  teaser: string;
  /** Nivel de cercanía a la solución */
  tier: SubastaLotTier;
  /** Precio mínimo de salida para iniciar las pujas */
  startingBid: number;
  /** Contenido secreto desvelado únicamente al ganador del lote */
  content: string;
  /** Imagen opcional del contenido secreto */
  imageUrl?: string;
}

interface SubastaRoundBase {
  id: string;
  title: string;
  subject: string;
  /** Resumen breve visible durante la subasta si showPromptInAuction es false */
  auctionSummary: string;
  /** Enunciado completo del reto */
  prompt: string;
  /** Si se muestra el enunciado completo ya durante la subasta */
  showPromptInAuction: boolean;
  /** Explicación pedagógica mostrada al cerrar la ronda */
  explanation?: string;
  /** Premio fijo por acertar (si se omite usa el de la sala) */
  reward?: number;
  /** Penalización por fallar o no entregar (si se omite usa la de la sala) */
  penalty?: number;
  /** Lotes disponibles simultáneamente en esta ronda */
  lots: SubastaLot[];
}

export interface SubastaChoiceRound extends SubastaRoundBase {
  type: 'choice';
  options: SubastaOptionItem[];
  correctOptionId: string;
}

export interface SubastaMultiselectRound extends SubastaRoundBase {
  type: 'multiselect';
  options: SubastaOptionItem[];
  correctOptionIds: string[];
}

export interface SubastaNumberRound extends SubastaRoundBase {
  type: 'number';
  solution: number;
  tolerance: number;
  unit?: string;
  placeholder?: string;
}

export interface SubastaWordRound extends SubastaRoundBase {
  type: 'word';
  acceptedAnswers: string[];
  placeholder?: string;
}

export interface SubastaFillRound extends SubastaRoundBase {
  type: 'fill';
  template: string;
  answers: string[];
}

export interface SubastaOrderRound extends SubastaRoundBase {
  type: 'order';
  items: SubastaOrderItem[];
}

export interface SubastaMatchRound extends SubastaRoundBase {
  type: 'match';
  pairs: SubastaMatchPair[];
}

export interface SubastaManualRound extends SubastaRoundBase {
  type: 'manual';
  /** Criterios o guía de corrección para el profesor */
  rubric?: string;
  placeholder?: string;
}

export type SubastaRound =
  | SubastaChoiceRound
  | SubastaMultiselectRound
  | SubastaNumberRound
  | SubastaWordRound
  | SubastaFillRound
  | SubastaOrderRound
  | SubastaMatchRound
  | SubastaManualRound;

export interface SubastaPack {
  format: 'subasta-conocimiento-v1';
  id: string;
  title: string;
  subject: string;
  description: string;
  level?: string;
  defaultStartingBudget: number;
  defaultReward: number;
  defaultPenalty: number;
  defaultBidIncrement: number;
  defaultAuctionDurationSec: number;
  defaultSolvingDurationSec: number;
  rounds: SubastaRound[];
}

export type SubastaSubmission =
  | { type: 'choice'; optionId: string }
  | { type: 'multiselect'; optionIds: string[] }
  | { type: 'number'; value: string }
  | { type: 'word'; value: string }
  | { type: 'fill'; values: string[] }
  | { type: 'order'; orderedIds: string[] }
  | { type: 'match'; links: Record<string, string> }
  | { type: 'manual'; note: string; ready: boolean };

export interface SubastaRoomConfigDTO {
  startingBudget: number;
  rewardDefault: number;
  penaltyDefault: number;
  bidIncrement: number;
  auctionDurationSec: number;
  solvingDurationSec: number;
  blindMode: SubastaBlindMode;
  showLotTiers: boolean;
  pedagogicalPause: boolean;
  autoCloseAllSubmitted: boolean;
  currencySymbol: string;
}

export interface SubastaTimerDTO {
  phase: 'auction' | 'solving' | 'idle';
  durationSec: number;
  remainingSec: number;
  paused: boolean;
}

export interface SubastaRoundTeamRecord {
  roundId: string;
  roundIndex: number;
  roundTitle: string;
  wonLotIds: string[];
  wonLotTitles: string[];
  spent: number;
  submitted: boolean;
  submissionSummary: string;
  manualNote?: string;
  graded: boolean;
  correct: boolean | null;
  manualOverride?: boolean;
  rewardApplied: number;
  penaltyApplied: number;
  netProfit: number;
  profitabilityPct: number;
  cashAfter: number;
}

export interface SubastaTeamPublicDTO {
  id: string;
  nombre: string;
  color: string;
  connected: boolean;
  cash: number;
  reserved: number;
  availableCash: number;
  correctCount: number;
  answeredCount: number;
  totalSpent: number;
  totalNetProfit: number;
  avgProfitabilityPct: number;
  currentRoundSubmitted: boolean;
  currentRoundWonLotCount: number;
  currentRoundSpent: number;
  currentRoundCorrect: boolean | null;
  currentRoundGraded: boolean;
  currentRoundSubmissionSummary: string;
  currentRoundManualNote?: string;
  history: SubastaRoundTeamRecord[];
}

export interface SubastaLeaderboardEntryDTO {
  teamId: string;
  nombre: string;
  color: string;
  cash: number;
  correctCount: number;
  answeredCount: number;
  totalSpent: number;
  totalNetProfit: number;
  avgProfitabilityPct: number;
  rankCash: number;
  rankCorrect: number;
  rankProfitability: number;
  rankSum: number;
  rankGlobal: number;
}

export interface SubastaLeaderboardsDTO {
  byCash: SubastaLeaderboardEntryDTO[];
  byCorrect: SubastaLeaderboardEntryDTO[];
  byProfitability: SubastaLeaderboardEntryDTO[];
  global: SubastaLeaderboardEntryDTO[];
}

export interface SubastaLotPublicHostDTO {
  id: string;
  title: string;
  teaser: string;
  tier: SubastaLotTier;
  startingBid: number;
  bidCount: number;
  hasBids: boolean;
  currentPrice: number;
  /** Solo presente tras cerrar la subasta (review/finished) o en panel privado del profesor */
  winnerTeamId: string | null;
  winnerTeamName: string | null;
  /** Solo presente tras cerrar la subasta (review/finished) */
  content?: string;
  imageUrl?: string;
}

export interface SubastaLotPrivateHostDTO {
  id: string;
  title: string;
  leaderTeamId: string | null;
  leaderTeamName: string | null;
  leaderBid: number;
  bidCount: number;
  content: string;
  imageUrl?: string;
}

export interface SubastaLotClientDTO {
  id: string;
  title: string;
  teaser: string;
  tier?: SubastaLotTier;
  startingBid: number;
  hasBids: boolean;
  bidCount: number;
  status: SubastaBidStatus;
  myBid: number | null;
  /** Puja mínima para entrar o superar (null si blindMode es hide_price_and_identity y hay puja previa) */
  minNextBid: number | null;
  /** Disponible solo en solving/review para quien ganó el lote (y en review para todos) */
  wonByMe: boolean;
  soldPrice?: number;
  content?: string;
  imageUrl?: string;
}

export interface SubastaPublicRoundMetaDTO {
  id: string;
  index: number;
  title: string;
  subject: string;
  type: SubastaRoundType;
  auctionSummary: string;
  prompt: string;
  showPromptInAuction: boolean;
  reward: number;
  penalty: number;
  unit?: string;
  placeholder?: string;
  expectedCountHint?: number;
  options?: SubastaOptionItem[];
  segments?: string[];
  blankCount?: number;
  items?: SubastaOrderItem[];
  leftItems?: SubastaOptionItem[];
  rightItems?: SubastaOptionItem[];
  rubric?: string;
}

export interface SubastaRoundReviewDTO {
  roundId: string;
  roundIndex: number;
  title: string;
  type: SubastaRoundType;
  prompt: string;
  solutionSummary: string;
  explanation: string;
  reward: number;
  penalty: number;
  lots: SubastaLotPublicHostDTO[];
}

export interface SubastaClientBundleDTO {
  phase: SubastaRoomPhase;
  myCash: number;
  myReserved: number;
  myAvailableCash: number;
  round: SubastaPublicRoundMetaDTO | null;
  lots: SubastaLotClientDTO[];
  mySubmissionSummary: string | null;
  mySubmitted: boolean;
  myRoundRecord: SubastaRoundTeamRecord | null;
  roundReview: SubastaRoundReviewDTO | null;
}

export interface SubastaHostPrivateDTO {
  lots: SubastaLotPrivateHostDTO[];
  solutionSummary: string;
  explanation: string;
  rubric?: string;
}

export interface SubastaRoomStateDTO {
  roomCode: string;
  phase: SubastaRoomPhase;
  roundIndex: number;
  totalRounds: number;
  packMeta: {
    id: string;
    title: string;
    subject: string;
    description: string;
    level?: string;
    roundTitles: string[];
    roundTypes: SubastaRoundType[];
  };
  config: SubastaRoomConfigDTO;
  timer: SubastaTimerDTO;
  activeRound: {
    id: string;
    title: string;
    subject: string;
    type: SubastaRoundType;
    auctionSummary: string;
    prompt: string;
    showPromptInAuction: boolean;
    reward: number;
    penalty: number;
    submittedCount: number;
    totalTeams: number;
  } | null;
  projectorLots: SubastaLotPublicHostDTO[];
  roundReview: SubastaRoundReviewDTO | null;
  teams: SubastaTeamPublicDTO[];
  leaderboards: SubastaLeaderboardsDTO;
  allRoundsReview: SubastaRoundReviewDTO[];
}

export type SubastaClientToServerMessage =
  | { type: 'host:auto_resume' }
  | {
      type: 'host:create';
      packId?: string;
      pack?: unknown;
      config?: Partial<SubastaRoomConfigDTO>;
    }
  | {
      type: 'host:set_pack';
      roomCode: string;
      hostToken: string;
      packId?: string;
      pack?: unknown;
    }
  | {
      type: 'host:set_config';
      roomCode: string;
      hostToken: string;
      config: Partial<SubastaRoomConfigDTO>;
    }
  | {
      type: 'host:set_round_economy';
      roomCode: string;
      hostToken: string;
      reward: number;
      penalty: number;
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
      type: 'host:toggle_pause';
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
      type: 'host:close_auction';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'host:close_solving';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'host:grade_team';
      roomCode: string;
      hostToken: string;
      teamId: string;
      roundId?: string;
      correct: boolean;
      customReward?: number;
      customPenalty?: number;
    }
  | {
      type: 'host:finalize_grading';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'host:next_round';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'host:finish_now';
      roomCode: string;
      hostToken: string;
    }
  | { type: 'host:request_csv'; roomCode: string; hostToken: string }
  | { type: 'host:request_report'; roomCode: string; hostToken: string }
  | { type: 'host:request_pack_json'; roomCode: string; hostToken: string }
  | { type: 'client:auto_resume' }
  | { type: 'client:join'; roomCode: string; teamName: string }
  | { type: 'client:resume'; roomCode: string; clientToken: string }
  | {
      type: 'client:place_bid';
      roomCode: string;
      clientToken: string;
      lotId: string;
      amount: number;
    }
  | {
      type: 'client:submit_answer';
      roomCode: string;
      clientToken: string;
      submission: SubastaSubmission;
    };

export type SubastaServerToClientMessage =
  | { type: 'host:no_session' }
  | {
      type: 'host:created';
      roomCode: string;
      hostToken: string;
      state: SubastaRoomStateDTO;
      privateHost: SubastaHostPrivateDTO | null;
      resumed: boolean;
    }
  | { type: 'host:private'; privateHost: SubastaHostPrivateDTO | null }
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
      state: SubastaRoomStateDTO;
      bundle: SubastaClientBundleDTO;
      resumed: boolean;
    }
  | { type: 'client:bundle'; bundle: SubastaClientBundleDTO }
  | {
      type: 'client:outbid';
      lotId: string;
      lotTitle: string;
      previousBid: number;
      minNextBid: number | null;
      at: number;
    }
  | {
      type: 'client:bid_ack';
      lotId: string;
      status: 'winning' | 'still_outbid';
      amount: number;
      message: string;
    }
  | {
      type: 'client:submit_ack';
      summary: string;
      message: string;
    }
  | { type: 'room:state'; state: SubastaRoomStateDTO }
  | { type: 'timer:tick'; timer: SubastaTimerDTO }
  | { type: 'kicked'; reason: string }
  | { type: 'error'; message: string };
