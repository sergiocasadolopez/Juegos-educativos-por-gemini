import { useEffect, useMemo, useRef, useState } from 'react';
import { ProjectorToggleButton } from '../ProjectorMode';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Flag,
  FlaskConical,
  Heart,
  HelpCircle,
  RotateCcw,
  Shield,
  Skull,
  Sparkles,
  Trophy,
  Users,
  VolumeX,
} from 'lucide-react';
import { CLASS_DEFINITIONS, type PowerId, type RoleClass } from '../../rol/classes';
import classCaballeroImg from '../../assets/images/class_caballero_1798040292092.jpg';
import classMagoImg from '../../assets/images/class_mago_1798040291194.jpg';
import classSanadorImg from '../../assets/images/class_sanador_1798040291247.jpg';
import { DEMO_TEST_STORY } from '../../rol/demoTestStory';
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
} from '../../rol/gameEngine';
import {
  buildCumulativeHistoryCsv,
  buildResultsJson,
  buildResultsTextSummary,
  buildScoresCsv,
  buildScoresFilename,
  computeStudentScores,
  loadSavedSessions,
  saveSessionToHistory,
  type SessionResultSnapshot,
  type StudentSilenceStats,
} from '../../rol/scoring';
import {
  buildStudentFogMap,
  computeRemainingSeconds,
  TIMER_PRESET_MINUTES,
  type SessionTimerSnapshot,
} from '../../rol/sessionExtras';
import {
  analyzeStoryGraph,
  computeGridLayout,
  getGridCoordinateLabel,
  getPageDisplayLabel,
  inferEndingType,
} from '../../rol/storyFormat';
import type { BuiltTeam } from '../../rol/teamBuilder';
import {
  appendTeamChatMessage,
  applySilencePenaltyOutcome,
  createSilencePenalty,
  sanitizeChatText,
  type ActiveSilencePenalty,
  type TeamChatMessage,
} from '../../rol/silenceGames';
import { SessionTimerBadge } from './SessionTimerBadge';
import { SilencePenaltyGame } from './SilencePenaltyGame';
import { SoundToggleButton } from './SoundToggleButton';
import { StoryGridMap } from './StoryGridMap';
import type { MapTeamToken } from './StoryMapCanvas';
import { StudentMiniMap } from './StudentMiniMap';
import { TeamChatPanel } from './TeamChatPanel';
import { playRpgSound } from '../../rol/soundEngine';

const CLASS_IMAGES: Partial<Record<RoleClass, string>> = {
  caballero: classCaballeroImg,
  mago: classMagoImg,
  sanador: classSanadorImg,
};

interface FeedItem {
  id: string;
  teamName?: string;
  teamColor?: string;
  text: string;
  tone: 'neutral' | 'good' | 'warning' | 'danger';
}

const DEMO_TEAMS: BuiltTeam[] = [
  {
    id: 'demo_team_1',
    name: 'Equipo Norte',
    color: '#0284C7',
    members: [
      { id: 'd1_cab', name: 'Ana', roleClass: 'caballero', isHiddenRole: false, preferenceRank: 1 },
      { id: 'd1_mag', name: 'Beto', roleClass: 'mago', isHiddenRole: false, preferenceRank: 1 },
      { id: 'd1_san', name: 'Clara', roleClass: 'sanador', isHiddenRole: false, preferenceRank: 1 },
    ],
  },
  {
    id: 'demo_team_2',
    name: 'Equipo Sur',
    color: '#B45309',
    members: [
      { id: 'd2_cab', name: 'Dani', roleClass: 'caballero', isHiddenRole: false, preferenceRank: 1 },
      { id: 'd2_mag', name: 'Elena', roleClass: 'mago', isHiddenRole: false, preferenceRank: 1 },
      { id: 'd2_san', name: 'Fede', roleClass: 'sanador', isHiddenRole: false, preferenceRank: 1 },
    ],
  },
];

function cloneTeam(t: TeamGameState): TeamGameState {
  return {
    ...t,
    visitedPageIds: [...t.visitedPageIds],
    backStack: [...t.backStack],
    resolvedChallengePageIds: [...t.resolvedChallengePageIds],
    powersRemaining: { ...t.powersRemaining },
    powersUsedByMember: { ...t.powersUsedByMember },
    votesCastByMember: { ...t.votesCastByMember },
    eliminatedChoicesByPage: Object.fromEntries(
      Object.entries(t.eliminatedChoicesByPage).map(([k, v]) => [k, [...v]]),
    ),
    eliminatedChallengeOptionsByPage: Object.fromEntries(
      Object.entries(t.eliminatedChallengeOptionsByPage).map(([k, v]) => [k, [...v]]),
    ),
    hintsByPage: Object.fromEntries(
      Object.entries(t.hintsByPage).map(([k, v]) => [k, [...v]]),
    ),
    votes: { ...t.votes },
    challengeVotes: { ...t.challengeVotes },
    history: [...t.history],
    lastChallengeResult: t.lastChallengeResult ? { ...t.lastChallengeResult } : null,
  };
}

function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function createInitialTeams(): TeamGameState[] {
  const now = Date.now();
  return DEMO_TEAMS.map((t) => createTeamGameState(t, DEMO_TEST_STORY, now));
}

export function RpgTestSandbox({ onBack }: { onBack: () => void }) {
  const graph = useMemo(() => analyzeStoryGraph(DEMO_TEST_STORY), []);
  const grid = useMemo(() => computeGridLayout(DEMO_TEST_STORY), []);
  const [teams, setTeams] = useState<TeamGameState[]>(() => createInitialTeams());
  const [runCounter, setRunCounter] = useState(1);
  const [selectedPageId, setSelectedPageId] = useState<string | null>(
    DEMO_TEST_STORY.firstPageId,
  );
  // Strict projector default: hide what each room is and whether it contains a challenge/danger
  const [hideServerMap, setHideServerMap] = useState(true);
  const [feed, setFeed] = useState<FeedItem[]>([
    {
      id: 'init',
      text: 'Modo de prueba listo: cuadrícula 3×4 oculta en el servidor y 2 equipos de 3 alumnos.',
      tone: 'neutral',
    },
  ]);
  const [resultSnapshot, setResultSnapshot] = useState<SessionResultSnapshot | null>(null);
  const [savedSessions, setSavedSessions] = useState<SessionResultSnapshot[]>(() =>
    loadSavedSessions(),
  );
  const [autoNotice, setAutoNotice] = useState<string | null>(null);
  const [chatByTeam, setChatByTeam] = useState<Record<string, TeamChatMessage[]>>({});
  const [penaltiesByStudent, setPenaltiesByStudent] = useState<
    Record<string, ActiveSilencePenalty>
  >({});
  const [silenceStatsByStudent, setSilenceStatsByStudent] = useState<
    Record<string, StudentSilenceStats>
  >({});
  const [timerDurationSec, setTimerDurationSec] = useState<number | null>(null);
  const [timerStartedAt, setTimerStartedAt] = useState<number | null>(null);
  const [forcedEndReason, setForcedEndReason] = useState<
    SessionResultSnapshot['endedReason'] | null
  >(null);
  const [confirmEarlyFinish, setConfirmEarlyFinish] = useState(false);

  const downloadedRunRef = useRef<number | null>(null);
  const teamsRef = useRef<TeamGameState[]>(teams);
  teamsRef.current = teams;
  const penaltiesRef = useRef<Record<string, ActiveSilencePenalty>>(penaltiesByStudent);
  penaltiesRef.current = penaltiesByStudent;
  const silenceStatsRef = useRef<Record<string, StudentSilenceStats>>(silenceStatsByStudent);
  silenceStatsRef.current = silenceStatsByStudent;

  const commitTeams = (next: TeamGameState[]) => {
    teamsRef.current = next;
    setTeams(next);
  };

  const commitPenalties = (next: Record<string, ActiveSilencePenalty>) => {
    penaltiesRef.current = next;
    setPenaltiesByStudent(next);
  };

  const commitSilenceStats = (next: Record<string, StudentSilenceStats>) => {
    silenceStatsRef.current = next;
    setSilenceStatsByStudent(next);
  };

  const allFinished =
    forcedEndReason !== null || teams.every((t) => t.status !== 'playing');

  const timerSnapshot: SessionTimerSnapshot = useMemo(
    () => ({
      durationSeconds: timerDurationSec,
      remainingSeconds: allFinished
        ? timerDurationSec !== null
          ? computeRemainingSeconds({
              durationSeconds: timerDurationSec,
              startedAt: timerStartedAt,
              pausedAt: Date.now(),
              totalPausedMs: 0,
            })
          : null
        : computeRemainingSeconds({
            durationSeconds: timerDurationSec,
            startedAt: timerStartedAt,
            pausedAt: null,
            totalPausedMs: 0,
          }),
      isRunning: !allFinished && timerDurationSec !== null && timerStartedAt !== null,
    }),
    [allFinished, timerDurationSec, timerStartedAt],
  );

  // Auto-finish demo when global timer reaches zero
  useEffect(() => {
    if (allFinished || !timerDurationSec || !timerStartedAt) return;
    const id = window.setInterval(() => {
      const rem = computeRemainingSeconds({
        durationSeconds: timerDurationSec,
        startedAt: timerStartedAt,
        pausedAt: null,
        totalPausedMs: 0,
      });
      if (rem !== null && rem <= 0) {
        setForcedEndReason('timer_expired');
        commitPenalties({});
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [allFinished, timerDurationSec, timerStartedAt]);

  useEffect(() => {
    if (!allFinished) {
      setResultSnapshot(null);
      return;
    }
    if (downloadedRunRef.current === runCounter) return;
    downloadedRunRef.current = runCounter;

    const reason: NonNullable<SessionResultSnapshot['endedReason']> =
      forcedEndReason ?? 'all_finished';
    const students = computeStudentScores(
      teams,
      DEMO_TEST_STORY,
      silenceStatsRef.current,
    );
    const snap: SessionResultSnapshot = {
      sessionId: `TEST-${runCounter}-${Date.now()}`,
      playedAt: new Date().toISOString(),
      roomCode: 'TEST',
      storyTitle: DEMO_TEST_STORY.title,
      storyAuthor: DEMO_TEST_STORY.author,
      teamCount: teams.length,
      studentCount: students.length,
      endedEarly: reason !== 'all_finished',
      endedReason: reason,
      students,
    };
    setResultSnapshot(snap);
    const updated = saveSessionToHistory(snap);
    setSavedSessions(updated);
    const filename = buildScoresFilename(snap.storyTitle, snap.roomCode, 'csv');
    downloadFile(filename, buildScoresCsv(snap), 'text/csv;charset=utf-8');
    setAutoNotice(
      reason === 'timer_expired'
        ? `Tiempo agotado. Resultados descargados: ${filename}`
        : reason === 'teacher_closed'
          ? `Partida cerrada anticipadamente. Resultados descargados: ${filename}`
          : `Resultados descargados automáticamente: ${filename}`,
    );
    setFeed((prev) => [
      {
        id: `fin-${Date.now()}`,
        text:
          reason === 'all_finished'
            ? 'Ambos equipos terminaron la prueba. Puntuaciones calculadas y CSV descargado automáticamente.'
            : reason === 'timer_expired'
              ? 'Tiempo agotado. Puntuaciones calculadas y CSV descargado automáticamente.'
              : 'Partida finalizada anticipadamente por el profesor. Puntuaciones y CSV descargados.',
        tone: reason === 'all_finished' ? 'good' : 'warning',
      },
      ...prev.slice(0, 29),
    ]);
    playRpgSound('teacher_finish');
  }, [allFinished, forcedEndReason, runCounter, teams]);

  const pushFeed = (item: Omit<FeedItem, 'id'>) => {
    setFeed((prev) => [
      { id: `${Date.now()}-${Math.random()}`, ...item },
      ...prev.slice(0, 29),
    ]);
  };

  const handleReset = () => {
    commitTeams(createInitialTeams());
    setChatByTeam({});
    commitPenalties({});
    commitSilenceStats({});
    setForcedEndReason(null);
    setConfirmEarlyFinish(false);
    setTimerStartedAt(timerDurationSec ? Date.now() : null);
    setRunCounter((c) => c + 1);
    setResultSnapshot(null);
    setAutoNotice(null);
    setSelectedPageId(DEMO_TEST_STORY.firstPageId);
    setFeed([
      {
        id: `reset-${Date.now()}`,
        text: 'Partida de prueba reiniciada. Ambos equipos vuelven a A1 con salud completa.',
        tone: 'neutral',
      },
    ]);
  };

  const handleMoveVote = (teamId: string, studentId: string, choiceId: string) => {
    const next = teamsRef.current.map(cloneTeam);
    const team = next.find((t) => t.id === teamId);
    if (!team || team.status !== 'playing') return;
    const moveOptions = getTeamMovementOptions(team, DEMO_TEST_STORY, graph, grid);
    const member = team.members.find((m) => m.id === studentId);
    const option = moveOptions.find((o) => o.id === choiceId);
    if (!option) return;

    const resolution = castTeamVote(
      team,
      studentId,
      choiceId,
      team.members.map((m) => m.id),
      'majority',
      moveOptions.map((o) => o.id),
    );

    if (resolution.resolvedChoiceId) {
      const res = advanceTeamByChoice(
        team,
        DEMO_TEST_STORY,
        graph,
        resolution.resolvedChoiceId,
        Date.now(),
        grid,
      );
      if (res.ok) {
        if (res.defeated) playRpgSound('defeat');
        else if (res.reachedEnding) {
          playRpgSound(
            inferEndingType(graph.pageMap.get(team.currentPageId)) === 'bad'
              ? 'ending_bad'
              : 'ending_good',
          );
        } else if (res.triggeredChallenge) playRpgSound('challenge_start');
        else playRpgSound('move');
        setSelectedPageId(team.currentPageId);
        const coord = getGridCoordinateLabel(grid.positions[team.currentPageId]);
        pushFeed({
          teamName: team.name,
          teamColor: team.color,
          text: hideServerMap
            ? `Se movió hacia la casilla ${coord}.`
            : `Se movió (${option.text}) a ${coord} · ${getPageDisplayLabel(graph.pageMap.get(team.currentPageId))}.`,
          tone: res.defeated
            ? 'danger'
            : res.triggeredChallenge
              ? 'warning'
              : res.reachedEnding
                ? inferEndingType(graph.pageMap.get(team.currentPageId)) === 'bad'
                  ? 'danger'
                  : 'good'
                : 'neutral',
        });
      }
    } else if (resolution.tied) {
      playRpgSound('teacher_pause');
      pushFeed({
        teamName: team.name,
        teamColor: team.color,
        text: 'Empate en el movimiento: hace falta mayoría (2 de 3 votos).',
        tone: 'warning',
      });
    } else {
      playRpgSound('vote');
      pushFeed({
        teamName: team.name,
        teamColor: team.color,
        text: `${member?.name ?? 'Alumno'} votó moverse (${option.text}).`,
        tone: 'neutral',
      });
    }
    commitTeams(next);
  };

  const handleChallengeVote = (teamId: string, studentId: string, optionIndex: number) => {
    const next = teamsRef.current.map(cloneTeam);
    const team = next.find((t) => t.id === teamId);
    if (!team || team.status !== 'playing') return;
    const page = graph.pageMap.get(team.currentPageId);
    const challenge = page?.challenge;
    if (!page || !challenge || team.activeChallengePageId !== page.id) return;
    const member = team.members.find((m) => m.id === studentId);

    const resolution = castChallengeVote(
      team,
      studentId,
      optionIndex,
      team.members.map((m) => m.id),
      'majority',
      challenge.options.length,
    );

    if (resolution.resolvedOptionIndex !== null) {
      const res = resolveTeamChallenge(
        team,
        DEMO_TEST_STORY,
        graph,
        resolution.resolvedOptionIndex,
      );
      if (res.ok && res.message) {
        if (res.defeated) playRpgSound('defeat');
        else if (res.passed) playRpgSound('challenge_pass');
        else playRpgSound('challenge_fail');
        setSelectedPageId(team.currentPageId);
        pushFeed({
          teamName: team.name,
          teamColor: team.color,
          text: hideServerMap
            ? res.passed
              ? 'Resolvió un evento con éxito.'
              : `Sufrió una penalización (${res.hpDelta ?? 0} PV).`
            : res.message,
          tone: res.passed ? 'good' : res.blockedByShield ? 'warning' : 'danger',
        });
      }
    } else if (resolution.tied) {
      playRpgSound('teacher_pause');
      pushFeed({
        teamName: team.name,
        teamColor: team.color,
        text: 'Empate en la respuesta: hace falta mayoría (2 de 3 votos).',
        tone: 'warning',
      });
    } else {
      playRpgSound('vote');
      pushFeed({
        teamName: team.name,
        teamColor: team.color,
        text: `${member?.name ?? 'Alumno'} votó una respuesta en ${challenge.subject}.`,
        tone: 'neutral',
      });
    }
    commitTeams(next);
  };

  const handleUsePower = (teamId: string, studentId: string, powerId: PowerId) => {
    const next = teamsRef.current.map(cloneTeam);
    const team = next.find((t) => t.id === teamId);
    if (!team) return;
    const res = activateTeamPower(team, graph, studentId, powerId);
    if (res.ok && res.message) {
      playRpgSound('power');
      pushFeed({
        teamName: team.name,
        teamColor: team.color,
        text: res.message,
        tone: 'good',
      });
    }
    commitTeams(next);
  };

  const handleTeacherMove = (teamId: string, pageId: string) => {
    const next = teamsRef.current.map(cloneTeam);
    const team = next.find((t) => t.id === teamId);
    if (!team) return;
    const res = forceMoveTeam(team, graph, pageId);
    if (res.ok) {
      setSelectedPageId(pageId);
      pushFeed({
        teamName: team.name,
        teamColor: team.color,
        text: `Profesor reubicó al equipo en casilla ${getGridCoordinateLabel(grid.positions[pageId])}.`,
        tone: 'neutral',
      });
    }
    commitTeams(next);
  };

  const handleTeacherHp = (teamId: string, delta: number) => {
    const next = teamsRef.current.map(cloneTeam);
    const team = next.find((t) => t.id === teamId);
    if (!team) return;
    team.hp = Math.max(0, Math.min(team.maxHp, team.hp + delta));
    if (team.hp === 0 && team.status === 'playing') {
      team.status = 'defeated';
      team.finishedAt = Date.now();
      team.lastFeedback =
        '¡Colapso del equipo (0 PV)! Sin puntos de vida, la expedición queda sellada hasta que el profesor intervenga.';
      team.lastFeedbackTone = 'danger';
    } else if (team.hp > 0 && team.status === 'defeated') {
      team.status = 'playing';
      team.finishedAt = null;
      team.lastFeedback = `El profesor restauró ${delta} PV.`;
      team.lastFeedbackTone = 'good';
    }
    playRpgSound('teacher_pause');
    pushFeed({
      teamName: team.name,
      teamColor: team.color,
      text: `Ajuste manual de salud: ${delta >= 0 ? '+' : ''}${delta} PV.`,
      tone: delta >= 0 ? 'good' : 'warning',
    });
    commitTeams(next);
  };

  const handleSendChat = (teamId: string, studentId: string, rawText: string) => {
    const clean = sanitizeChatText(rawText);
    if (!clean) return;
    const team = teamsRef.current.find((t) => t.id === teamId);
    const member = team?.members.find((m) => m.id === studentId);
    if (!team || !member) return;
    playRpgSound('chat_send');
    const msg: TeamChatMessage = {
      id: `chat-${Date.now()}-${Math.random()}`,
      teamId,
      senderId: member.id,
      senderName: member.name,
      senderRole: member.roleClass,
      text: clean,
      timestamp: Date.now(),
    };
    setChatByTeam((prev) => ({
      ...prev,
      [teamId]: appendTeamChatMessage(prev[teamId] ?? [], msg),
    }));
  };

  const handleSilenceAttack = (teamId: string, studentId: string) => {
    const team = teamsRef.current.find((t) => t.id === teamId);
    const member = team?.members.find((m) => m.id === studentId);
    if (!team || !member || team.status !== 'playing') return;
    if (penaltiesRef.current[studentId]) return;
    const penalty = createSilencePenalty(studentId, teamId);
    commitPenalties({ ...penaltiesRef.current, [studentId]: penalty });
    playRpgSound('teacher_alert');
    pushFeed({
      teamName: team.name,
      teamColor: team.color,
      text: `Sanción por hablar enviada a ${member.name}: "${penalty.title}" (${penalty.durationSec} s).`,
      tone: 'warning',
    });
  };

  const handleSilenceResult = (studentId: string, penaltyId: string, passed: boolean) => {
    const active = penaltiesRef.current[studentId];
    if (!active || active.id !== penaltyId) return;
    const nextPenalties = { ...penaltiesRef.current };
    delete nextPenalties[studentId];
    commitPenalties(nextPenalties);

    const nextTeams = teamsRef.current.map(cloneTeam);
    const team = nextTeams.find((t) => t.id === active.teamId);
    const member = team?.members.find((m) => m.id === studentId);
    if (!team || !member) return;

    const prevStat = silenceStatsRef.current[studentId] ?? { passed: 0, failed: 0 };
    commitSilenceStats({
      ...silenceStatsRef.current,
      [studentId]: {
        passed: prevStat.passed + (passed ? 1 : 0),
        failed: prevStat.failed + (passed ? 0 : 1),
      },
    });
    const outcome = applySilencePenaltyOutcome(team, active, passed, member.name);
    if (outcome.defeated) playRpgSound('defeat');
    else playRpgSound(passed ? 'silence_pass' : 'silence_fail');
    pushFeed({
      teamName: team.name,
      teamColor: team.color,
      text: outcome.message,
      tone: passed ? 'good' : 'danger',
    });
    commitTeams(nextTeams);
  };

  const mapTokens: MapTeamToken[] = useMemo(
    () =>
      teams.map((t) => ({
        id: t.id,
        name: t.name,
        color: t.color,
        currentPageId: t.currentPageId,
        status: t.status,
      })),
    [teams],
  );

  const selectedPage = selectedPageId ? graph.pageMap.get(selectedPageId) ?? null : null;

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-[#E2E8F0] px-4 md:px-6 h-16 shrink-0 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[38px] px-2.5 inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Menú</span>
          </button>
          <div className="min-w-0">
            <h1 className="text-sm md:text-base font-bold text-[#0F172A] flex items-center gap-2 truncate">
              <FlaskConical className="w-4 h-4 text-[#B45309] shrink-0" />
              Modo de prueba · {DEMO_TEST_STORY.title}
            </h1>
            <p className="text-[11px] text-[#64748B] truncate">
              Cuadrícula 3×4 oculta en servidor + 6 pantallas individuales con chat de equipo y pruebas de silencio
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <SessionTimerBadge timer={timerSnapshot} compact />
          {!allFinished && (
            <select
              aria-label="Temporizador global de la prueba"
              value={timerDurationSec ? Math.round(timerDurationSec / 60) : 0}
              onChange={(e) => {
                const mins = Number(e.target.value);
                setTimerDurationSec(mins > 0 ? mins * 60 : null);
                setTimerStartedAt(mins > 0 ? Date.now() : null);
              }}
              className="min-h-[36px] border border-[#CBD5E1] rounded-lg px-2 text-xs bg-white text-[#334155]"
            >
              {TIMER_PRESET_MINUTES.map((m) => (
                <option key={m} value={m}>
                  {m === 0 ? 'Sin límite' : `${m} min`}
                </option>
              ))}
            </select>
          )}
          <ProjectorToggleButton />
          <SoundToggleButton />
          <button
            type="button"
            onClick={() => setHideServerMap((v) => !v)}
            className="min-h-[36px] px-3 inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#334155] cursor-pointer whitespace-nowrap"
          >
            {hideServerMap ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            {hideServerMap ? 'Revelar mapa (solo profe)' : 'Ocultar mapa (proyector)'}
          </button>
          {!allFinished &&
            (confirmEarlyFinish ? (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmEarlyFinish(false);
                    commitPenalties({});
                    setForcedEndReason('teacher_closed');
                  }}
                  className="min-h-[36px] px-2.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Confirmar cierre
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmEarlyFinish(false)}
                  className="min-h-[36px] px-2 rounded-lg border border-[#CBD5E1] bg-white text-xs font-medium text-[#475569] cursor-pointer whitespace-nowrap"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmEarlyFinish(true)}
                className="min-h-[36px] px-3 inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-[#B91C1C] text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Flag className="w-3.5 h-3.5" />
                Finalizar ahora
              </button>
            ))}
          {savedSessions.length > 0 && (
            <button
              type="button"
              onClick={() =>
                downloadFile(
                  `historial_rol_${new Date().toISOString().slice(0, 10)}.csv`,
                  buildCumulativeHistoryCsv(savedSessions),
                  'text/csv;charset=utf-8',
                )
              }
              className="min-h-[36px] px-3 inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#334155] cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Historial ({savedSessions.length})
            </button>
          )}
          <button
            type="button"
            onClick={handleReset}
            className="min-h-[36px] px-3 inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reiniciar prueba
          </button>
        </div>
      </header>

      {autoNotice && (
        <div className="px-4 md:px-6 py-2 bg-[#F0FDF4] border-b border-[#BBF7D0] text-xs text-[#166534] flex items-center justify-between gap-3">
          <span className="font-medium">{autoNotice}</span>
          <button
            type="button"
            onClick={() => setAutoNotice(null)}
            className="underline cursor-pointer shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      <main className="flex-1 w-full max-w-[1600px] mx-auto p-4 md:p-5 space-y-5">
        {/* TOP: TEACHER / SERVER SECTION */}
        <section className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-sm">
          <div className="px-4 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 bg-[#F8FAFC]">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-[#0F172A]">
                Vista del Profesor (Servidor · Cuadrícula en tiempo real)
              </span>
              <span className="text-xs text-[#64748B]">
                · {hideServerMap ? 'Salas y peligros ocultos para el alumnado' : 'Vista revelada solo para profesor'}
              </span>
            </div>
            <span className="text-xs font-mono text-[#475569]">
              {allFinished ? 'Partida finalizada' : 'Exploración en curso'}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Live Grid Map */}
            <div className="lg:col-span-8 min-h-[370px] border-b lg:border-b-0 lg:border-r border-[#E2E8F0]">
              <StoryGridMap
                story={DEMO_TEST_STORY}
                selectedPageId={selectedPageId}
                onSelectPage={setSelectedPageId}
                teams={mapTokens}
                hiddenMode={hideServerMap}
              />
            </div>

            {/* Teacher controls & feed */}
            <div className="lg:col-span-4 p-4 flex flex-col gap-3 max-h-[430px] overflow-y-auto">
              <div className="space-y-2.5">
                {teams.map((t) => {
                  const pct = Math.max(0, Math.min(100, (t.hp / Math.max(1, t.maxHp)) * 100));
                  const page = graph.pageMap.get(t.currentPageId);
                  const coord = getGridCoordinateLabel(grid.positions[t.currentPageId]);
                  const ending = t.status === 'ended' ? inferEndingType(page) : null;
                  return (
                    <div
                      key={t.id}
                      className="p-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: t.color }}
                          />
                          <span className="text-xs font-bold text-[#0F172A] truncate">
                            {t.name}
                          </span>
                        </div>
                        <span
                          className={`text-[11px] font-semibold ${
                            t.status === 'defeated' || (!hideServerMap && ending === 'bad')
                              ? 'text-[#DC2626]'
                              : !hideServerMap && ending === 'good'
                                ? 'text-[#059669]'
                                : 'text-[#475569]'
                          }`}
                        >
                          {t.status === 'defeated'
                            ? 'Derrotado (0 PV)'
                            : t.status === 'ended'
                              ? hideServerMap
                                ? `Final (${coord})`
                                : ending === 'good'
                                  ? 'Final bueno'
                                  : 'Final malo'
                              : hideServerMap
                                ? `Casilla ${coord}`
                                : `${coord} · ${getPageDisplayLabel(page)}`}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
                          <div
                            className="h-full transition-all duration-300"
                            style={{
                              width: `${pct}%`,
                              backgroundColor:
                                pct > 50 ? '#059669' : pct > 25 ? '#D97706' : '#DC2626',
                            }}
                          />
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-[#334155]">
                          {t.hp}/{t.maxHp} PV
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <select
                          aria-label={`Mover ${t.name}`}
                          value={t.currentPageId}
                          onChange={(e) => handleTeacherMove(t.id, e.target.value)}
                          className="flex-1 min-w-0 text-[11px] border border-[#CBD5E1] rounded-md px-1.5 py-1 bg-white text-[#334155]"
                        >
                          {DEMO_TEST_STORY.pages.map((p, idx) => (
                            <option key={p.id} value={p.id}>
                              {getGridCoordinateLabel(grid.positions[p.id])}
                              {hideServerMap ? '' : ` · ${getPageDisplayLabel(p, idx)}`}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleTeacherHp(t.id, -30)}
                          className="px-2 py-1 text-[11px] font-mono border border-[#FECACA] text-[#B91C1C] bg-white hover:bg-[#FEF2F2] rounded-md cursor-pointer"
                        >
                          -30
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTeacherHp(t.id, 30)}
                          className="px-2 py-1 text-[11px] font-mono border border-[#BBF7D0] text-[#15803D] bg-white hover:bg-[#F0FDF4] rounded-md cursor-pointer"
                        >
                          +30
                        </button>
                      </div>

                      {/* Per-student silence penalty attack buttons */}
                      <div className="pt-1.5 border-t border-[#E2E8F0] space-y-1">
                        <div className="text-[10px] font-semibold text-[#64748B]">
                          Sanción por hablar (prueba rápida aleatoria):
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {t.members.map((m) => {
                            const hasPenalty = Boolean(penaltiesByStudent[m.id]);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                disabled={allFinished || t.status !== 'playing' || hasPenalty}
                                onClick={() => handleSilenceAttack(t.id, m.id)}
                                aria-label={`Atacar por hablar a ${m.name}`}
                                className={`min-h-[26px] px-2 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 transition-colors ${
                                  hasPenalty
                                    ? 'bg-[#FEF2F2] border-[#FCA5A5] text-[#DC2626] cursor-default'
                                    : allFinished || t.status !== 'playing'
                                      ? 'bg-[#F1F5F9] border-[#E2E8F0] text-[#94A3B8] cursor-not-allowed'
                                      : 'bg-white border-[#FECACA] hover:bg-[#FEF2F2] text-[#B91C1C] cursor-pointer'
                                }`}
                              >
                                <VolumeX className="w-3 h-3" />
                                {m.name}
                                {hasPenalty ? ' (en prueba)' : ''}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {selectedPage && !hideServerMap && (
                <div className="p-2.5 rounded-lg border border-[#E2E8F0] bg-white space-y-1">
                  <div className="text-[11px] font-bold text-[#0F172A]">
                    {getGridCoordinateLabel(grid.positions[selectedPage.id])} ·{' '}
                    {getPageDisplayLabel(selectedPage)}
                  </div>
                  <p className="text-[11px] text-[#475569] leading-snug">
                    {selectedPage.challenge
                      ? `[${selectedPage.challenge.subject}] ${selectedPage.challenge.question}`
                      : selectedPage.text}
                  </p>
                </div>
              )}

              <div className="pt-2 border-t border-[#E2E8F0] space-y-1.5">
                <div className="text-[11px] font-bold text-[#0F172A]">Registro del servidor</div>
                <ul className="space-y-1 max-h-36 overflow-y-auto">
                  {feed.slice(0, 12).map((item) => (
                    <li
                      key={item.id}
                      className={`text-[11px] leading-snug ${
                        item.tone === 'danger'
                          ? 'text-[#B91C1C]'
                          : item.tone === 'good'
                            ? 'text-[#047857]'
                            : item.tone === 'warning'
                              ? 'text-[#92400E]'
                              : 'text-[#475569]'
                      }`}
                    >
                      {item.teamName && (
                        <strong
                          className="mr-1"
                          style={{ color: item.teamColor ?? '#0F172A' }}
                        >
                          [{item.teamName}]
                        </strong>
                      )}
                      {item.text}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Results scoreboard when both teams finish */}
          {resultSnapshot && (
            <div className="p-4 md:p-5 border-t border-[#A7F3D0] bg-[#F0FDF4]/60 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-[#059669]" />
                  <div>
                    <h2 className="text-sm font-bold text-[#0F172A]">
                      Resultados y puntuaciones individuales (0–100)
                    </h2>
                    <p className="text-xs text-[#475569]">
                      {resultSnapshot.endedReason === 'teacher_closed'
                        ? 'Partida cerrada anticipadamente por el profesor. El CSV se descargó automáticamente y se guardó en el historial local.'
                        : resultSnapshot.endedReason === 'timer_expired'
                          ? 'Tiempo agotado: la partida se cerró automáticamente. El CSV se descargó y se guardó en el historial local.'
                          : 'Ambos equipos han terminado. El CSV se descargó automáticamente y se guardó en el historial local.'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadFile(
                        buildScoresFilename(
                          resultSnapshot.storyTitle,
                          resultSnapshot.roomCode,
                          'csv',
                        ),
                        buildScoresCsv(resultSnapshot),
                        'text/csv;charset=utf-8',
                      )
                    }
                    className="min-h-[34px] px-3 inline-flex items-center gap-1.5 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> CSV (Excel)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadFile(
                        buildScoresFilename(
                          resultSnapshot.storyTitle,
                          resultSnapshot.roomCode,
                          'json',
                        ),
                        buildResultsJson(resultSnapshot),
                        'application/json;charset=utf-8',
                      )
                    }
                    className="min-h-[34px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#334155] cursor-pointer"
                  >
                    JSON
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadFile(
                        buildScoresFilename(
                          resultSnapshot.storyTitle,
                          resultSnapshot.roomCode,
                          'txt',
                        ),
                        buildResultsTextSummary(resultSnapshot),
                        'text/plain;charset=utf-8',
                      )
                    }
                    className="min-h-[34px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#334155] cursor-pointer"
                  >
                    TXT
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto bg-white border border-[#E2E8F0] rounded-xl">
                <table className="w-full text-xs text-left">
                    <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                    <tr>
                      <th className="py-2 px-3 font-semibold">#</th>
                      <th className="py-2 px-3 font-semibold">Alumno</th>
                      <th className="py-2 px-3 font-semibold">Equipo</th>
                      <th className="py-2 px-3 font-semibold">Clase</th>
                      <th className="py-2 px-3 font-semibold">Desenlace</th>
                      <th className="py-2 px-2 font-semibold text-right">Pruebas</th>
                      <th className="py-2 px-2 font-semibold text-right">Silencio</th>
                      <th className="py-2 px-3 font-semibold text-right">PV</th>
                      <th className="py-2 px-2 font-semibold text-right">Votos</th>
                      <th className="py-2 px-2 font-semibold text-right">Poderes</th>
                      <th className="py-2 px-3 font-semibold text-right">Puntos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {resultSnapshot.students.map((s, idx) => (
                      <tr key={s.studentId}>
                        <td className="py-2 px-3 font-mono tabular-nums text-[#64748B]">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 font-semibold text-[#0F172A]">
                          {s.studentName}
                        </td>
                        <td className="py-2 px-3 text-[#475569]">{s.teamName}</td>
                        <td className="py-2 px-3 text-[#475569]">{s.roleLabel}</td>
                        <td
                          className={`py-2 px-3 font-medium ${
                            s.endingType === 'good'
                              ? 'text-[#059669]'
                              : s.endingType === 'bad' || s.endingType === 'defeated'
                                ? 'text-[#DC2626]'
                                : 'text-[#475569]'
                          }`}
                        >
                          {s.endingLabel}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-[#475569]">
                          +{s.challengesPassed ?? 0}/-{s.challengesFailed ?? 0}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-[#475569]">
                          +{s.silencePassed ?? 0}/-{s.silenceFailed ?? 0}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {s.hp}/{s.maxHp}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {s.votesCastByStudent}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {s.powersUsedByStudent}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold tabular-nums text-[#0F172A]">
                          {s.score}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        {/* BOTTOM: 6 INDIVIDUAL STUDENT SCREENS (3 per team) */}
        <section className="space-y-6">
          {teams.map((team) => {
            const page = graph.pageMap.get(team.currentPageId);
            const coord = getGridCoordinateLabel(grid.positions[team.currentPageId]);
            const activeChallenge =
              team.activeChallengePageId === team.currentPageId && page?.challenge
                ? page.challenge
                : null;
            const moveOptions = activeChallenge
              ? []
              : getTeamMovementOptions(team, DEMO_TEST_STORY, graph, grid);
            const hints = team.hintsByPage[team.currentPageId] ?? [];
            const endingType = team.status === 'ended' ? inferEndingType(page) : null;
            const hpPct = Math.max(
              0,
              Math.min(100, (team.hp / Math.max(1, team.maxHp)) * 100),
            );
            const teamChat = chatByTeam[team.id] ?? [];
            const fogMap = buildStudentFogMap(
              DEMO_TEST_STORY,
              grid,
              team.visitedPageIds,
              team.currentPageId,
              graph,
            );

            return (
              <div
                key={team.id}
                data-testid={`sandbox-${team.id}`}
                className="space-y-3"
              >
                {/* Team section heading */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: team.color }}
                    />
                    <h2 className="text-sm font-bold text-[#0F172A]">
                      {team.name} · Pantallas individuales de los 3 alumnos
                    </h2>
                    <span className="text-xs text-[#64748B]">
                      (Casilla {coord} · {getPageDisplayLabel(page)})
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    {team.shieldActive && (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#0284C7]">
                        <Shield className="w-3.5 h-3.5" /> Escudo activo
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-[#0F172A]">
                      <Heart className="w-3.5 h-3.5 text-[#DC2626]" />
                      {team.hp}/{team.maxHp} PV
                    </span>
                  </div>
                </div>

                {/* 3 Individual Student Screens */}
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
                  {team.members.map((member) => {
                    const def = CLASS_DEFINITIONS[member.roleClass];
                    const power = def.powers[0];
                    const remaining = team.powersRemaining[power.id] ?? 0;
                    const myPenalty = penaltiesByStudent[member.id] ?? null;

                    return (
                      <article
                        key={member.id}
                        data-testid={`student-screen-${member.id}`}
                        className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-sm flex flex-col"
                        style={{ borderTop: `4px solid ${team.color}` }}
                      >
                        {/* Student device header: ONLY their own character */}
                        <div className="px-3.5 py-2.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {CLASS_IMAGES[member.roleClass] && (
                              <img
                                src={CLASS_IMAGES[member.roleClass]}
                                alt={def.name}
                                className="w-9 h-9 rounded-lg object-cover border border-[#E2E8F0] shrink-0"
                              />
                            )}
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-[#0F172A] truncate">
                                {member.name}
                              </div>
                              <div className="text-[11px] font-medium" style={{ color: def.accent }}>
                                {def.name} · {team.name}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-[11px] font-mono tabular-nums font-bold text-[#0F172A]">
                              {team.hp}/{team.maxHp} PV
                            </div>
                            <div className="w-16 h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden mt-0.5">
                              <div
                                className="h-full transition-all duration-300"
                                style={{
                                  width: `${hpPct}%`,
                                  backgroundColor:
                                    hpPct > 50 ? '#059669' : hpPct > 25 ? '#D97706' : '#DC2626',
                                }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="p-3.5 space-y-3">
                          {/* Silence penalty mini-game (ONLY visible to this attacked student) */}
                          {myPenalty && (
                            <SilencePenaltyGame
                              penalty={myPenalty}
                              onComplete={(passed) =>
                                handleSilenceResult(member.id, myPenalty.id, passed)
                              }
                            />
                          )}

                          {/* Room narrative / Outcome / Active challenge */}
                          {team.status === 'defeated' ? (
                            <div className="p-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] space-y-1">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-[#991B1B]">
                                <Skull className="w-4 h-4 shrink-0" />
                                ¡Equipo derrotado (0 PV)!
                              </div>
                              <p className="text-[11px] text-[#7F1D1D] leading-snug">
                                Sin vida en «{getPageDisplayLabel(page)}». Espera a que el profesor os reanime.
                              </p>
                            </div>
                          ) : team.status === 'ended' ? (
                            <div
                              className={`p-3 rounded-xl border space-y-1 ${
                                endingType === 'good'
                                  ? 'border-[#A7F3D0] bg-[#ECFDF5]'
                                  : 'border-[#FECACA] bg-[#FEF2F2]'
                              }`}
                            >
                              <div
                                className={`flex items-center gap-1.5 text-xs font-bold ${
                                  endingType === 'good' ? 'text-[#065F46]' : 'text-[#991B1B]'
                                }`}
                              >
                                {endingType === 'good' ? (
                                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                                ) : (
                                  <AlertTriangle className="w-4 h-4 shrink-0" />
                                )}
                                {endingType === 'good'
                                  ? `Final bueno: ${getPageDisplayLabel(page)}`
                                  : `Final malo: ${getPageDisplayLabel(page)}`}
                              </div>
                              <p className="text-[11px] text-[#334155] leading-snug">
                                {page?.text}
                              </p>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5">
                                <div className="text-[11px] font-bold text-[#0F172A]">
                                  {coord} · {getPageDisplayLabel(page)}
                                </div>
                                <p className="text-[11px] text-[#334155] leading-snug">
                                  {page?.text}
                                </p>
                                {hints.length > 0 && (
                                  <div className="p-2 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-[10px] text-[#1E40AF] flex items-start gap-1.5">
                                    <Sparkles className="w-3 h-3 shrink-0 mt-0.5" />
                                    <span>{hints[hints.length - 1]}</span>
                                  </div>
                                )}
                                {team.lastFeedback && (
                                  <div
                                    className={`text-[10px] font-medium ${
                                      team.lastFeedbackTone === 'danger'
                                        ? 'text-[#B91C1C]'
                                        : team.lastFeedbackTone === 'good'
                                          ? 'text-[#047857]'
                                          : 'text-[#92400E]'
                                    }`}
                                  >
                                    {team.lastFeedback}
                                  </div>
                                )}
                              </div>

                              {activeChallenge ? (
                                <div className="p-2.5 rounded-xl bg-[#FFF7ED] border border-[#FDBA74] space-y-2">
                                  <div className="flex items-center justify-between gap-1 text-[10px]">
                                    <span className="inline-flex items-center gap-1 font-bold text-[#9A3412]">
                                      <HelpCircle className="w-3 h-3 shrink-0" />
                                      Prueba de aptitud · {activeChallenge.subject}
                                    </span>
                                    <span className="font-mono text-[#B45309]">
                                      {activeChallenge.failureHpDelta} PV
                                    </span>
                                  </div>
                                  <p className="text-[11px] font-medium text-[#0F172A] leading-snug">
                                    {activeChallenge.question}
                                  </p>
                                  <div className="flex flex-wrap gap-1.5">
                                    {activeChallenge.options.map((optText, optIdx) => {
                                      const isPicked = team.challengeVotes[member.id] === optIdx;
                                      const voteCount = Object.values(team.challengeVotes).filter(
                                        (v) => v === optIdx,
                                      ).length;
                                      return (
                                        <button
                                          key={optIdx}
                                          type="button"
                                          onClick={() =>
                                            handleChallengeVote(team.id, member.id, optIdx)
                                          }
                                          className={`min-h-[30px] px-2 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                                            isPicked
                                              ? 'border-[#EA580C] bg-[#EA580C] text-white'
                                              : 'border-[#FDBA74] bg-white hover:bg-[#FFF7ED] text-[#334155]'
                                          }`}
                                        >
                                          {optText}
                                          {voteCount > 0 ? ` (${voteCount}/2)` : ''}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              ) : (
                                moveOptions.length > 0 && (
                                  <div className="space-y-1.5">
                                    <div className="text-[10px] font-semibold text-[#475569]">
                                      Tu voto de movimiento (2/3 para avanzar):
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                      {moveOptions.map((opt) => {
                                        const isPicked = team.votes[member.id] === opt.id;
                                        const voteCount = Object.values(team.votes).filter(
                                          (v) => v === opt.id,
                                        ).length;
                                        return (
                                          <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() =>
                                              handleMoveVote(team.id, member.id, opt.id)
                                            }
                                            className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                                              isPicked
                                                ? 'border-[#0F172A] bg-[#0F172A] text-white'
                                                : 'border-[#CBD5E1] bg-white hover:bg-[#FFFBEB] hover:border-[#B45309] text-[#334155]'
                                            }`}
                                          >
                                            {opt.text}
                                            {voteCount > 0 ? ` (${voteCount}/2)` : ''}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )
                              )}
                            </div>
                          )}

                          {/* ONLY THIS STUDENT'S OWN POWER */}
                          {team.status === 'playing' && (
                            <div className="pt-2 border-t border-[#F1F5F9] flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[10px] font-semibold text-[#64748B]">
                                  Tu poder ({def.name})
                                </div>
                                <div className="text-[10px] text-[#94A3B8] truncate">
                                  Votos: {team.votesCastByMember[member.id] ?? 0} · Usos: {team.powersUsedByMember[member.id] ?? 0}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={remaining <= 0}
                                onClick={() => handleUsePower(team.id, member.id, power.id)}
                                className="min-h-[30px] px-2.5 inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#F1F5F9] disabled:opacity-40 text-[11px] font-semibold text-[#0F172A] cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                                title={power.description}
                              >
                                {power.name} ({remaining})
                              </button>
                            </div>
                          )}

                          {/* Teammates list (names & classes only — no teammate controls) */}
                          <div className="p-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1">
                            <div className="flex items-center gap-1 text-[10px] font-bold text-[#334155]">
                              <Users className="w-3 h-3 text-[#64748B]" />
                              Tu equipo
                            </div>
                            <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10px] text-[#475569]">
                              {team.members.map((m) => (
                                <span key={m.id}>
                                  <strong className="text-[#0F172A]">
                                    {m.name}
                                    {m.id === member.id ? ' (tú)' : ''}
                                  </strong>{' '}
                                  · {CLASS_DEFINITIONS[m.roleClass].name}
                                </span>
                              ))}
                            </div>
                          </div>

                          {/* Isolated Team Chat */}
                          <TeamChatPanel
                            compact
                            messages={teamChat}
                            currentStudentId={member.id}
                            onSendMessage={(text) => handleSendChat(team.id, member.id, text)}
                          />

                          {/* Personal fog-of-war mini-map */}
                          <StudentMiniMap
                            compact
                            fogMap={fogMap}
                            teamColor={team.color}
                          />

                          {/* Trail */}
                          <div className="text-[10px] text-[#94A3B8] font-mono truncate">
                            Recorrido:{' '}
                            {team.visitedPageIds
                              .map((id) => getGridCoordinateLabel(grid.positions[id]))
                              .join(' → ')}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </section>
      </main>
    </div>
  );
}
