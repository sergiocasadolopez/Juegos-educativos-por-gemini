import type { PowerId, PublicRoleClass, RoleClass } from './classes';
import type { AptitudeChallenge, StoryData, StoryPage } from './storyFormat';
import type { HistoryEntry, MovementOption, TeamStatus } from './gameEngine';
import type { SessionResultSnapshot } from './scoring';
import type { SessionTimerSnapshot, StudentFogMapDTO } from './sessionExtras';
import type { ActiveSilencePenalty, TeamChatMessage } from './silenceGames';

export type RpgPhase = 'lobby' | 'playing' | 'paused' | 'finished';
export type VoteMode = 'majority' | 'any';

export interface RpgLobbyStudentDTO {
  id: string;
  name: string;
  connected: boolean;
  preferences: [PublicRoleClass, PublicRoleClass, PublicRoleClass];
}

export interface RpgMemberPublicDTO {
  id: string;
  name: string;
  roleClass: RoleClass | 'oculto';
  connected: boolean;
  isHiddenRole: boolean;
  preferenceRank: number | null;
}

export interface RpgTeamTeacherDTO {
  id: string;
  name: string;
  color: string;
  members: Array<{
    id: string;
    name: string;
    roleClass: RoleClass;
    connected: boolean;
    isHiddenRole: boolean;
    preferenceRank: number | null;
    activeSilenceTitle: string | null;
  }>;
  currentPageId: string;
  currentPageLabel: string;
  visitedPageIds: string[];
  hp: number;
  maxHp: number;
  shieldActive: boolean;
  status: TeamStatus;
  endingType?: 'good' | 'bad' | 'neutral' | 'defeated' | 'playing';
  trapsTriggered: number;
  challengesPassed: number;
  challengesFailed: number;
  activeChallengeTitle: string | null;
  powersUsed: number;
  votesCount: number;
  history: HistoryEntry[];
  lastFeedback: string | null;
  finishedAt: number | null;
}

export interface RpgFeedEntry {
  id: string;
  timestamp: number;
  teamId?: string;
  teamName?: string;
  teamColor?: string;
  text: string;
  tone: 'neutral' | 'good' | 'warning' | 'danger';
}

export interface RpgStorySummaryDTO {
  title: string;
  author: string;
  firstPageId: string;
  pageCount: number;
  endingCount: number;
  trapCount: number;
  backEdgeCount: number;
  data: StoryData; // Images stripped; served via /api/rpg/rooms/:code/image/:pageId
}

export interface RpgTeacherStateDTO {
  roomCode: string;
  phase: RpgPhase;
  voteMode: VoteMode;
  story: RpgStorySummaryDTO | null;
  students: RpgLobbyStudentDTO[];
  teams: RpgTeamTeacherDTO[];
  feed: RpgFeedEntry[];
  rogueCount: number;
  firstChoiceMatches: number;
  timer: SessionTimerSnapshot;
  resultSnapshot: SessionResultSnapshot | null;
}

export interface RpgStudentTeamDTO {
  id: string;
  name: string;
  color: string;
  members: RpgMemberPublicDTO[];
  currentPage: StoryPage;
  visitedTrail: Array<{ id: string; label: string }>;
  hp: number;
  maxHp: number;
  shieldActive: boolean;
  powersRemaining: Record<PowerId, number>;
  eliminatedChoiceIds: string[];
  hints: string[];
  votes: Record<string, string>;
  votesNeeded: number;
  movementOptions: MovementOption[];
  activeChallenge: Omit<AptitudeChallenge, 'correctOptionIndex'> | null;
  challengeVotes: Record<string, number>;
  eliminatedChallengeOptionIndices: number[];
  challengesPassed: number;
  challengesFailed: number;
  lastChallengeResult: {
    pageId: string;
    title: string;
    passed: boolean;
    message: string;
    hpDelta: number;
    blockedByShield: boolean;
  } | null;
  status: TeamStatus;
  trapsTriggered: number;
  powersUsed: number;
  lastFeedback: string | null;
  lastFeedbackTone: 'neutral' | 'good' | 'warning' | 'danger';
  canGoBack: boolean;
  chatMessages: TeamChatMessage[];
  fogMap: StudentFogMapDTO;
}

export interface RpgStudentRankingRow {
  teamId: string;
  teamName: string;
  color: string;
  status: TeamStatus;
  hp: number;
  maxHp: number;
  visitedCount: number;
  currentPageLabel: string;
}

export interface RpgStudentStateDTO {
  roomCode: string;
  phase: RpgPhase;
  voteMode: VoteMode;
  storyTitle: string | null;
  storyAuthor: string | null;
  storyLoaded: boolean;
  studentId: string;
  studentName: string;
  preferences: [PublicRoleClass, PublicRoleClass, PublicRoleClass];
  myRoleClass: RoleClass | null;
  isHiddenRole: boolean;
  waitingCount: number;
  team: RpgStudentTeamDTO | null;
  ranking: RpgStudentRankingRow[];
  timer: SessionTimerSnapshot;
  activeSilencePenalty: ActiveSilencePenalty | null;
}

export type RpgClientToServerMessage =
  | { type: 'rpg_host:auto_resume' }
  | { type: 'rpg_host:create'; voteMode?: VoteMode }
  | { type: 'rpg_host:set_vote_mode'; roomCode: string; hostToken: string; voteMode: VoteMode }
  | { type: 'rpg_host:set_timer'; roomCode: string; hostToken: string; durationMinutes: number }
  | { type: 'rpg_host:add_time'; roomCode: string; hostToken: string; extraSeconds: number }
  | { type: 'rpg_host:force_finish'; roomCode: string; hostToken: string }
  | { type: 'rpg_host:kick_student'; roomCode: string; hostToken: string; studentId: string }
  | { type: 'rpg_host:start'; roomCode: string; hostToken: string }
  | { type: 'rpg_host:toggle_pause'; roomCode: string; hostToken: string }
  | { type: 'rpg_host:reset_lobby'; roomCode: string; hostToken: string }
  | { type: 'rpg_host:move_team'; roomCode: string; hostToken: string; teamId: string; pageId: string }
  | { type: 'rpg_host:adjust_hp'; roomCode: string; hostToken: string; teamId: string; delta: number }
  | { type: 'rpg_host:silence_attack'; roomCode: string; hostToken: string; teamId: string; studentId: string }
  | { type: 'rpg_host:request_report'; roomCode: string; hostToken: string }
  | { type: 'rpg_client:auto_resume' }
  | {
      type: 'rpg_client:join';
      roomCode: string;
      studentName: string;
      preferences: [PublicRoleClass, PublicRoleClass, PublicRoleClass];
    }
  | { type: 'rpg_client:resume'; roomCode: string; clientToken: string }
  | { type: 'rpg_client:vote'; roomCode: string; clientToken: string; choiceId: string }
  | { type: 'rpg_client:answer_challenge'; roomCode: string; clientToken: string; optionIndex: number }
  | { type: 'rpg_client:use_power'; roomCode: string; clientToken: string; powerId: PowerId }
  | { type: 'rpg_client:chat'; roomCode: string; clientToken: string; text: string }
  | { type: 'rpg_client:silence_result'; roomCode: string; clientToken: string; penaltyId: string; passed: boolean };

export type RpgServerToClientMessage =
  | { type: 'rpg_host:no_session' }
  | {
      type: 'rpg_host:created';
      roomCode: string;
      hostToken: string;
      state: RpgTeacherStateDTO;
      resumed: boolean;
    }
  | { type: 'rpg_host:state'; state: RpgTeacherStateDTO }
  | { type: 'rpg_host:report'; filename: string; content: string }
  | { type: 'rpg_client:no_session' }
  | {
      type: 'rpg_client:joined';
      roomCode: string;
      clientToken: string;
      studentId: string;
      state: RpgStudentStateDTO;
      resumed: boolean;
    }
  | { type: 'rpg_client:state'; state: RpgStudentStateDTO }
  | { type: 'rpg_client:toast'; message: string; tone: 'neutral' | 'good' | 'warning' | 'danger' }
  | { type: 'rpg_kicked'; reason: string }
  | { type: 'rpg_error'; message: string };
