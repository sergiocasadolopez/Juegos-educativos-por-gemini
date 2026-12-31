import { useMemo, useState } from 'react';
import { ProjectorToggleButton } from '../ProjectorMode';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Gavel,
  Lock,
  SkipForward,
  Trophy,
  XCircle,
} from 'lucide-react';
import { DEFAULT_SUBASTA_PACKS } from '../../subasta/defaultPacks';
import { toPublicSubastaRound } from '../../subasta/packFormat';
import type {
  SubastaPack,
  SubastaRoundTeamRecord,
  SubastaSubmission,
  SubastaTeamPublicDTO,
} from '../../subasta/protocol';
import {
  applyBlindBid,
  buildRoundSolutionSummary,
  checkRoundAttempt,
  computeAvgProfitability,
  computeLeaderboards,
  computeRoundProfitability,
  computeTeamReserved,
  fmtMoney,
  fmtPct,
  generateSubastaCsv,
  generateSubastaReport,
  getMinBidForLot,
  getRoundPenalty,
  getRoundReward,
  initLotBidStates,
  type LotBidState,
  lotTierLabel,
  overrideTeamRoundHistory,
  roundTypeLabel,
  SUBASTA_DEFAULT_CONFIG,
  SUBASTA_TEAM_COLORS,
  summarizeSubmission,
} from '../../subasta/subastaLogic';
import { SubastaAnswerBoard } from './SubastaAnswerBoard';
import { SubastaLeaderboards } from './SubastaLeaderboards';

interface SubastaLocalProps {
  onBack: () => void;
}

interface LocalTeam {
  id: string;
  nombre: string;
  color: string;
  cash: number;
  history: SubastaRoundTeamRecord[];
  wonLotIds: string[];
  spent: number;
  submitted: boolean;
  submission: SubastaSubmission | null;
  submissionSummary: string;
  graded: boolean;
  correct: boolean | null;
}

type LocalPhase = 'setup' | 'auction' | 'solving' | 'grading' | 'review' | 'finished';

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function SubastaLocal({ onBack }: SubastaLocalProps) {
  const [pack, setPack] = useState<SubastaPack>(DEFAULT_SUBASTA_PACKS[0]);
  const [teamNames, setTeamNames] = useState(['Equipo Alfa', 'Equipo Beta', 'Equipo Gamma']);
  const [phase, setPhase] = useState<LocalPhase>('setup');
  const [roundIdx, setRoundIdx] = useState(0);
  const [teams, setTeams] = useState<LocalTeam[]>([]);
  const [activeTeamId, setActiveTeamId] = useState('');
  const [bidStates, setBidStates] = useState<Record<string, LotBidState>>({});
  const [bidInputs, setBidInputs] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [lastOutbidByTeam, setLastOutbidByTeam] = useState<Record<string, string>>({});
  const [revealManualSolve, setRevealManualSolve] = useState(false);
  const [editRoundId, setEditRoundId] = useState('');

  const config = useMemo(
    () => ({
      ...SUBASTA_DEFAULT_CONFIG,
      startingBudget: pack.defaultStartingBudget,
      rewardDefault: pack.defaultReward,
      penaltyDefault: pack.defaultPenalty,
      bidIncrement: pack.defaultBidIncrement,
    }),
    [pack],
  );

  const round = pack.rounds[roundIdx] ?? pack.rounds[0];
  const activeTeam = teams.find((t) => t.id === activeTeamId) ?? teams[0];
  const sym = config.currencySymbol;
  const reward = getRoundReward(round, config);
  const penalty = getRoundPenalty(round, config);

  const publicTeams: SubastaTeamPublicDTO[] = useMemo(
    () =>
      teams.map((t) => {
        const reserved = phase === 'auction' ? computeTeamReserved(bidStates, t.id) : 0;
        return {
          id: t.id,
          nombre: t.nombre,
          color: t.color,
          connected: true,
          cash: t.cash,
          reserved,
          availableCash: Math.max(0, t.cash - reserved),
          correctCount: t.history.filter((h) => h.graded && h.correct).length,
          answeredCount: t.history.filter((h) => h.graded && h.submitted).length,
          totalSpent: t.history.reduce((s, h) => s + h.spent, 0),
          totalNetProfit: t.history.reduce((s, h) => s + h.netProfit, 0),
          avgProfitabilityPct: computeAvgProfitability(t.history),
          currentRoundSubmitted: t.submitted,
          currentRoundWonLotCount: t.wonLotIds.length,
          currentRoundSpent: t.spent,
          currentRoundCorrect: t.correct,
          currentRoundGraded: t.graded,
          currentRoundSubmissionSummary: t.submissionSummary,
          history: t.history,
        };
      }),
    [teams, phase, bidStates],
  );

  const leaderboards = useMemo(() => computeLeaderboards(publicTeams), [publicTeams]);

  const startLocalGame = () => {
    const clean = teamNames.map((n) => n.trim()).filter((n) => n.length >= 2);
    if (clean.length < 2) {
      setNotice('Añade al menos 2 equipos para probar la subasta.');
      return;
    }
    const created: LocalTeam[] = clean.map((nombre, i) => ({
      id: `local-${i + 1}`,
      nombre,
      color: SUBASTA_TEAM_COLORS[i % SUBASTA_TEAM_COLORS.length],
      cash: config.startingBudget,
      history: [],
      wonLotIds: [],
      spent: 0,
      submitted: false,
      submission: null,
      submissionSummary: '',
      graded: false,
      correct: null,
    }));
    setTeams(created);
    setActiveTeamId(created[0].id);
    setRoundIdx(0);
    setBidStates(initLotBidStates(pack.rounds[0].lots));
    setBidInputs({});
    setLastOutbidByTeam({});
    setNotice(null);
    setPhase('auction');
  };

  const handleBid = (lotId: string, explicitAmount?: number) => {
    if (!activeTeam) return;
    const raw = explicitAmount !== undefined ? String(explicitAmount) : (bidInputs[lotId] ?? '');
    if (!raw.trim()) {
      setNotice('Introduce una puja válida.');
      return;
    }
    const amount = Math.round(Number(raw.replace(',', '.')));
    if (!Number.isFinite(amount)) {
      setNotice('Introduce una puja válida.');
      return;
    }
    const cloned: Record<string, LotBidState> = {};
    for (const [k, v] of Object.entries(bidStates)) {
      cloned[k] = { ...v, lastBidByTeam: { ...v.lastBidByTeam } };
    }
    const res = applyBlindBid({
      bidStates: cloned,
      lotId,
      teamId: activeTeam.id,
      teamCash: activeTeam.cash,
      amount,
      bidIncrement: config.bidIncrement,
      blindMode: config.blindMode,
    });
    if (!res.ok) {
      setNotice(res.error ?? 'Puja rechazada.');
      return;
    }
    setBidStates(cloned);
    if (res.outbidTeamId) {
      const lot = round.lots.find((l) => l.id === lotId);
      setLastOutbidByTeam((prev) => ({
        ...prev,
        [res.outbidTeamId!]: lot?.title ?? 'un lote',
      }));
    }
    setLastOutbidByTeam((prev) => {
      const next = { ...prev };
      delete next[activeTeam.id];
      return next;
    });
    setNotice(`Puja de ${fmtMoney(amount, sym)} registrada para ${activeTeam.nombre}.`);
  };

  const closeAuction = () => {
    setTeams((prev) =>
      prev.map((t) => {
        const wonIds: string[] = [];
        let spent = 0;
        for (const lot of round.lots) {
          const st = bidStates[lot.id];
          if (st?.leaderTeamId === t.id) {
            wonIds.push(lot.id);
            spent += Math.min(t.cash - spent, st.leaderBid);
          }
        }
        return {
          ...t,
          cash: Math.max(0, t.cash - spent),
          wonLotIds: wonIds,
          spent,
          submitted: false,
          submission: null,
          submissionSummary: '',
          graded: false,
          correct: null,
        };
      }),
    );
    setRevealManualSolve(false);
    setNotice(null);
    setPhase('solving');
  };

  const handleSubmit = (submission: SubastaSubmission) => {
    if (!activeTeam) return;
    const summary = summarizeSubmission(round, submission);
    setTeams((prev) =>
      prev.map((t) =>
        t.id === activeTeam.id
          ? { ...t, submitted: true, submission, submissionSummary: summary }
          : t,
      ),
    );
    setNotice(`Respuesta guardada para ${activeTeam.nombre}.`);
  };

  const gradeSingleTeam = (team: LocalTeam, correct: boolean): LocalTeam => {
    const res = computeRoundProfitability({
      spent: team.spent,
      correct,
      reward,
      penalty,
    });
    const newCash = team.cash + res.rewardApplied - res.penaltyApplied;
    const rec: SubastaRoundTeamRecord = {
      roundId: round.id,
      roundIndex: roundIdx,
      roundTitle: round.title,
      wonLotIds: [...team.wonLotIds],
      wonLotTitles: team.wonLotIds.map((id) => round.lots.find((l) => l.id === id)?.title ?? id),
      spent: team.spent,
      submitted: team.submitted,
      submissionSummary: team.submissionSummary || 'Sin entregar',
      graded: true,
      correct,
      rewardApplied: res.rewardApplied,
      penaltyApplied: res.penaltyApplied,
      netProfit: res.netProfit,
      profitabilityPct: res.profitabilityPct,
      cashAfter: newCash,
    };
    return {
      ...team,
      cash: newCash,
      graded: true,
      correct,
      history: [...team.history.filter((h) => h.roundId !== round.id), rec],
    };
  };

  const closeSolving = () => {
    if (round.type === 'manual') {
      setPhase('grading');
      setNotice(null);
      return;
    }
    setTeams((prev) =>
      prev.map((t) => {
        const ok =
          t.submitted && t.submission ? checkRoundAttempt(round, t.submission).ok : false;
        return gradeSingleTeam(t, ok);
      }),
    );
    setEditRoundId(round.id);
    setPhase('review');
    setNotice(null);
  };

  const toggleManualGrade = (teamId: string, correct: boolean) => {
    setTeams((prev) =>
      prev.map((t) => {
        if (t.id !== teamId) return t;
        const oldRec = t.history.find((h) => h.roundId === round.id);
        const restoredCash = oldRec
          ? t.cash - oldRec.rewardApplied + oldRec.penaltyApplied
          : t.cash;
        const baseTeam: LocalTeam = { ...t, cash: restoredCash };
        return gradeSingleTeam(baseTeam, correct);
      }),
    );
  };

  const overrideRoundResult = (targetRoundId: string, teamId: string, correct: boolean) => {
    const targetRound = pack.rounds.find((r) => r.id === targetRoundId);
    if (!targetRound) return;
    const rReward = getRoundReward(targetRound, config);
    const rPenalty = getRoundPenalty(targetRound, config);
    setTeams((prev) =>
      prev.map((t) => {
        if (t.id !== teamId) return t;
        const res = overrideTeamRoundHistory({
          history: t.history,
          roundId: targetRoundId,
          currentCash: t.cash,
          correct,
          roundReward: rReward,
          roundPenalty: rPenalty,
        });
        if (!res.updatedRecord) return t;
        return {
          ...t,
          cash: res.cash,
          history: res.history,
          ...(targetRoundId === round.id
            ? { graded: true, correct: res.updatedRecord.correct }
            : {}),
        };
      }),
    );
    setNotice(
      `Resultado actualizado a «${correct ? 'Correcta' : 'Incorrecta'}». Clasificaciones recalculadas.`,
    );
  };

  const finalizeManual = () => {
    setTeams((prev) =>
      prev.map((t) => (t.graded ? t : gradeSingleTeam(t, false))),
    );
    setEditRoundId(round.id);
    setPhase('review');
  };

  const goNextRound = () => {
    if (roundIdx + 1 >= pack.rounds.length) {
      setPhase('finished');
      return;
    }
    const nextIdx = roundIdx + 1;
    setRoundIdx(nextIdx);
    setBidStates(initLotBidStates(pack.rounds[nextIdx].lots));
    setBidInputs({});
    setLastOutbidByTeam({});
    setTeams((prev) =>
      prev.map((t) => ({
        ...t,
        wonLotIds: [],
        spent: 0,
        submitted: false,
        submission: null,
        submissionSummary: '',
        graded: false,
        correct: null,
      })),
    );
    setPhase('auction');
    setNotice(null);
  };

  const pubRound = toPublicSubastaRound(round, roundIdx, `local-${roundIdx}`, config);

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="bg-white border-b border-[#E2E8F0] px-4 md:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#334155] hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            Volver al menú
          </button>
          <span className="text-sm font-bold text-[#0F172A]">
            Subasta del Conocimiento · Práctica local (1 pantalla)
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {phase !== 'setup' && (
            <span className="hidden sm:inline text-xs font-mono text-[#475569] tabular-nums">
              Ronda {roundIdx + 1} / {pack.rounds.length}
            </span>
          )}
          <ProjectorToggleButton compactLabel />
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 md:px-6 py-6 flex flex-col gap-5">
        {notice && (
          <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] px-4 py-2.5 text-sm flex items-center justify-between gap-2">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="text-xs underline cursor-pointer">
              Cerrar
            </button>
          </div>
        )}

        {phase === 'setup' && (
          <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 max-w-2xl mx-auto w-full flex flex-col gap-5">
            <div>
              <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">
                Probar Subasta del Conocimiento en 1 pantalla
              </h1>
              <p className="text-sm text-[#475569] mt-1">
                Simula pujas simultáneas a ciegas entre varios equipos, desbloqueo exclusivo
                de lotes ganados y las cuatro clasificaciones finales sin necesitar red.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="local-pack" className="text-xs font-semibold text-[#334155]">
                Paquete de prueba
              </label>
              <select
                id="local-pack"
                value={pack.id}
                onChange={(e) => {
                  const found = DEFAULT_SUBASTA_PACKS.find((p) => p.id === e.target.value);
                  if (found) setPack(found);
                }}
                className="min-h-[42px] px-3 rounded-xl border border-[#CBD5E1] text-sm"
              >
                {DEFAULT_SUBASTA_PACKS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.rounds.length} rondas)
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-[#334155]">
                Equipos simulados
              </span>
              {teamNames.map((name, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    type="text"
                    value={name}
                    aria-label={`Nombre equipo ${idx + 1}`}
                    onChange={(e) =>
                      setTeamNames((prev) =>
                        prev.map((x, i) => (i === idx ? e.target.value : x)),
                      )
                    }
                    className="min-h-[40px] flex-1 px-3 rounded-lg border border-[#CBD5E1] text-sm"
                  />
                  {teamNames.length > 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        setTeamNames((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="px-3 rounded-lg border border-[#E2E8F0] text-xs text-[#BE123C] cursor-pointer"
                    >
                      Quitar
                    </button>
                  )}
                </div>
              ))}
              {teamNames.length < 4 && (
                <button
                  type="button"
                  onClick={() => setTeamNames((prev) => [...prev, `Equipo ${prev.length + 1}`])}
                  className="self-start text-xs font-semibold text-[#9F1239] underline cursor-pointer"
                >
                  + Añadir cuarto equipo
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={startLocalGame}
              className="min-h-[48px] w-full bg-[#9F1239] hover:bg-[#881337] text-white font-semibold rounded-xl cursor-pointer"
            >
              Comenzar práctica
            </button>
          </section>
        )}

        {phase === 'auction' && activeTeam && (
          <div className="flex flex-col gap-5">
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-[#64748B]">
                    Subasta a ciegas · {round.subject} · {roundTypeLabel(round.type)} · Premio +{fmtMoney(reward, sym)} · Fallo −{fmtMoney(penalty, sym)}
                  </p>
                  <h1 className="text-2xl font-bold text-[#0F172A] mt-1">{round.title}</h1>
                  <p className="text-sm text-[#475569] mt-1">
                    {round.showPromptInAuction ? round.prompt : round.auctionSummary}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeAuction}
                  className="min-h-[44px] px-4 rounded-xl bg-[#9F1239] hover:bg-[#881337] text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Gavel className="w-4 h-4" />
                  Cerrar subasta y pasar a resolver
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#E2E8F0]">
                <span className="text-xs font-medium text-[#64748B] mr-1">
                  Turno de puja (vista ciega):
                </span>
                {teams.map((t) => {
                  const reserved = computeTeamReserved(bidStates, t.id);
                  const active = t.id === activeTeam.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setActiveTeamId(t.id);
                        setNotice(null);
                      }}
                      className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 ${
                        active
                          ? 'bg-[#9F1239] border-[#9F1239] text-white'
                          : 'bg-white border-[#CBD5E1] text-[#334155]'
                      }`}
                    >
                      <span>{t.nombre}</span>
                      <span className="font-mono tabular-nums opacity-90">
                        · {fmtMoney(t.cash - reserved, sym)} disp.
                      </span>
                    </button>
                  );
                })}
              </div>

              {lastOutbidByTeam[activeTeam.id] && (
                <div className="rounded-xl bg-[#FFFBEB] border border-[#FCD34D] text-[#92400E] px-3.5 py-2 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Tu puja en «{lastOutbidByTeam[activeTeam.id]}» ha sido superada por otro equipo.
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {round.lots.map((lot) => {
                const st = bidStates[lot.id];
                const isWinning = st?.leaderTeamId === activeTeam.id;
                const myBid = st?.lastBidByTeam[activeTeam.id] ?? null;
                const status = isWinning ? 'winning' : myBid !== null ? 'outbid' : 'none';
                const minNext = st ? getMinBidForLot(st, config.bidIncrement) : lot.startingBid;
                return (
                  <article
                    key={lot.id}
                    className={`bg-white rounded-2xl border p-5 flex flex-col justify-between gap-4 ${
                      status === 'winning'
                        ? 'border-[#059669]'
                        : status === 'outbid'
                          ? 'border-[#BE123C]'
                          : 'border-[#E2E8F0]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span
                          className={`font-semibold inline-flex items-center gap-1 ${
                            status === 'winning'
                              ? 'text-[#059669]'
                              : status === 'outbid'
                                ? 'text-[#BE123C]'
                                : 'text-[#64748B]'
                          }`}
                        >
                          {status === 'winning' && <CheckCircle2 className="w-3.5 h-3.5" />}
                          {status === 'outbid' && <AlertTriangle className="w-3.5 h-3.5" />}
                          {status === 'winning'
                            ? 'Ganando'
                            : status === 'outbid'
                              ? 'Superada'
                              : 'Sin puja tuya'}
                        </span>
                        <span className="text-[#475569]">{lotTierLabel(lot.tier)}</span>
                      </div>
                      <h2 className="text-base font-bold text-[#0F172A]">{lot.title}</h2>
                      <p className="text-sm text-[#475569] mt-1">{lot.teaser}</p>
                      <p className="text-xs font-mono tabular-nums text-[#334155] mt-2">
                        Mínimo: {fmtMoney(minNext, sym)} · Pujas: {st?.bidCount ?? 0}
                        {myBid !== null ? ` · Tu última: ${fmtMoney(myBid, sym)}` : ''}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        aria-label={`Puja para ${lot.title}`}
                        value={bidInputs[lot.id] ?? ''}
                        onChange={(e) =>
                          setBidInputs((prev) => ({ ...prev, [lot.id]: e.target.value }))
                        }
                        placeholder={String(minNext)}
                        className="min-h-[42px] flex-1 px-3 rounded-xl border border-[#CBD5E1] font-mono text-sm tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => handleBid(lot.id)}
                        className="min-h-[42px] px-4 rounded-xl bg-[#9F1239] text-white text-sm font-semibold cursor-pointer"
                      >
                        Pujar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBid(lot.id, minNext)}
                        className="min-h-[42px] px-3 rounded-xl border border-[#CBD5E1] text-xs font-mono font-semibold cursor-pointer"
                      >
                        {fmtMoney(minNext, sym)}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {phase === 'solving' && activeTeam && (
          <div className="flex flex-col gap-5">
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-[#64748B]">
                    Resolución exclusiva · {roundTypeLabel(round.type)}
                  </p>
                  <h1 className="text-2xl font-bold text-[#0F172A] mt-1">{round.title}</h1>
                  <p className="text-base text-[#0F172A] mt-1.5">{round.prompt}</p>
                </div>
                <button
                  type="button"
                  onClick={closeSolving}
                  className="min-h-[44px] px-4 rounded-xl bg-[#9F1239] text-white text-sm font-semibold cursor-pointer"
                >
                  {round.type === 'manual' ? 'Evaluar equipos' : 'Corregir ronda'}
                </button>
              </div>
              <div className="flex flex-wrap gap-2 pt-3 border-t border-[#E2E8F0]">
                {teams.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setActiveTeamId(t.id);
                      setRevealManualSolve(false);
                      setNotice(null);
                    }}
                    className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                      t.id === activeTeam.id
                        ? 'bg-[#9F1239] border-[#9F1239] text-white'
                        : t.submitted
                          ? 'bg-[#ECFDF5] border-[#059669] text-[#065F46]'
                          : 'bg-white border-[#CBD5E1] text-[#334155]'
                    }`}
                  >
                    {t.nombre} {t.submitted ? '✓' : `(${t.wonLotIds.length} lotes)`}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#0F172A]">
                  Lotes exclusivos de {activeTeam.nombre}
                </h2>
                <button
                  type="button"
                  onClick={() => setRevealManualSolve((v) => !v)}
                  className="text-xs font-semibold text-[#9F1239] underline cursor-pointer"
                >
                  {revealManualSolve ? 'Ocultar pistas' : 'Mostrar pistas compradas'}
                </button>
              </div>
              {!revealManualSolve ? (
                <p className="text-sm text-[#64748B] flex items-center gap-2">
                  <Lock className="w-4 h-4" />
                  Pulsa «Mostrar pistas compradas» cuando solo esté mirando {activeTeam.nombre}.
                </p>
              ) : activeTeam.wonLotIds.length === 0 ? (
                <p className="text-sm text-[#475569]">
                  Este equipo no compró ningún lote; puede responder con su propio conocimiento.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2.5">
                  {activeTeam.wonLotIds.map((lid) => {
                    const lot = round.lots.find((l) => l.id === lid);
                    if (!lot) return null;
                    return (
                      <div key={lid} className="rounded-xl bg-[#FFF1F2] border border-[#FECDD3] p-4">
                        <p className="text-xs font-bold text-[#881337]">{lot.title}</p>
                        <p className="text-sm text-[#0F172A] mt-1">{lot.content}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5">
              {activeTeam.submitted ? (
                <p className="text-sm text-[#065F46] font-medium flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  Respuesta registrada: {activeTeam.submissionSummary}
                </p>
              ) : (
                <SubastaAnswerBoard round={pubRound} onSubmit={handleSubmit} />
              )}
            </div>
          </div>
        )}

        {phase === 'grading' && (
          <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-[#0F172A]">
                  Evaluación presencial · {round.title}
                </h1>
                {round.type === 'manual' && round.rubric && (
                  <p className="text-sm text-[#475569] mt-1">{round.rubric}</p>
                )}
              </div>
              <button
                type="button"
                onClick={finalizeManual}
                className="min-h-[44px] px-5 rounded-xl bg-[#9F1239] text-white text-sm font-semibold cursor-pointer"
              >
                Publicar resultados de la ronda
              </button>
            </div>
            <div className="flex flex-col gap-3">
              {teams.map((t) => (
                <div key={t.id} className="p-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-[#0F172A]">{t.nombre}</p>
                    <p className="text-xs font-mono text-[#64748B] tabular-nums">
                      Gasto: {fmtMoney(t.spent, sym)} · {t.wonLotIds.length} lotes
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => toggleManualGrade(t.id, true)}
                      className={`min-h-[40px] px-3.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                        t.graded && t.correct
                          ? 'bg-[#059669] border-[#059669] text-white'
                          : 'bg-white border-[#CBD5E1] text-[#065F46]'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Correcta
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleManualGrade(t.id, false)}
                      className={`min-h-[40px] px-3.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                        t.graded && t.correct === false
                          ? 'bg-[#BE123C] border-[#BE123C] text-white'
                          : 'bg-white border-[#CBD5E1] text-[#881337]'
                      }`}
                    >
                      <XCircle className="w-4 h-4" />
                      Incorrecta
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {phase === 'review' && (
          <div className="flex flex-col gap-5">
            <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs text-[#64748B]">Resultados de la ronda {roundIdx + 1}</p>
                <h1 className="text-xl font-bold text-[#0F172A] mt-1">
                  Solución: {buildRoundSolutionSummary(round)}
                </h1>
                {round.explanation && (
                  <p className="text-sm text-[#475569] mt-1">{round.explanation}</p>
                )}
              </div>
              <button
                type="button"
                onClick={goNextRound}
                className="min-h-[44px] px-5 rounded-xl bg-[#9F1239] text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {roundIdx + 1 < pack.rounds.length
                  ? 'Siguiente ronda'
                  : 'Ver clasificaciones finales'}
                <SkipForward className="w-4 h-4" />
              </button>
            </section>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 flex flex-col gap-2.5">
              <h2 className="text-sm font-bold text-[#0F172A]">Lotes desvelados</h2>
              {round.lots.map((lot) => {
                const st = bidStates[lot.id];
                const winner = st?.leaderTeamId
                  ? teams.find((t) => t.id === st.leaderTeamId)?.nombre
                  : null;
                return (
                  <div key={lot.id} className="p-3.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]">
                    <div className="flex justify-between text-xs font-semibold">
                      <span>{lot.title} · {lotTierLabel(lot.tier)}</span>
                      <span className="font-mono tabular-nums text-[#9F1239]">
                        {winner ? `${winner} (${fmtMoney(st.leaderBid, sym)})` : 'Sin adjudicar'}
                      </span>
                    </div>
                    <p className="text-sm text-[#334155] mt-1">{lot.content}</p>
                  </div>
                );
              })}
            </div>

            {(() => {
              const playedRounds = pack.rounds.slice(0, roundIdx + 1);
              const targetRound =
                playedRounds.find((r) => r.id === editRoundId) ?? round;
              return (
                <section className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-[#0F172A]">
                        Balance y corrección por equipo
                      </h2>
                      <p className="text-xs text-[#64748B]">
                        Puedes cambiar cualquier respuesta si debe darse por válida manualmente.
                      </p>
                    </div>
                    {playedRounds.length > 1 && (
                      <select
                        aria-label="Seleccionar ronda para revisar o modificar"
                        value={targetRound.id}
                        onChange={(e) => setEditRoundId(e.target.value)}
                        className="min-h-[36px] px-3 rounded-lg border border-[#CBD5E1] text-xs font-medium"
                      >
                        {playedRounds.map((r, i) => (
                          <option key={r.id} value={r.id}>
                            Ronda {i + 1} · {r.title}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] text-xs text-[#64748B]">
                          <th className="py-3 px-4">Equipo</th>
                          <th className="py-3 px-4">Respuesta</th>
                          <th className="py-3 px-4 text-right">Gasto</th>
                          <th className="py-3 px-4 text-right">Beneficio</th>
                          <th className="py-3 px-4 text-right">Rent.</th>
                          <th className="py-3 px-4 text-right">Estado / Modificar</th>
                        </tr>
                      </thead>
                      <tbody>
                        {teams.map((t) => {
                          const rec = t.history.find((h) => h.roundId === targetRound.id);
                          const isCorrect = Boolean(rec?.correct);
                          return (
                            <tr key={t.id} className="border-b last:border-b-0 border-[#E2E8F0]">
                              <td className="py-3 px-4 font-semibold whitespace-nowrap">{t.nombre}</td>
                              <td className="py-3 px-4 text-[#475569] min-w-[160px]">
                                <span>{rec?.submissionSummary ?? '—'}</span>
                                {rec?.manualOverride && (
                                  <span className="block text-[11px] font-semibold text-[#9F1239] mt-0.5">
                                    Ajustado por el profesor
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                {fmtMoney(rec?.spent ?? 0, sym)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                                {fmtMoney(rec?.netProfit ?? 0, sym)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                {fmtPct(rec?.profitabilityPct ?? 0)}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  <span
                                    className={`text-xs font-semibold inline-flex items-center gap-1 ${
                                      isCorrect ? 'text-[#065F46]' : 'text-[#881337]'
                                    }`}
                                  >
                                    {isCorrect ? (
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                    ) : (
                                      <XCircle className="w-3.5 h-3.5" />
                                    )}
                                    {isCorrect ? 'Correcta' : 'Incorrecta'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      overrideRoundResult(targetRound.id, t.id, !isCorrect)
                                    }
                                    className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer"
                                  >
                                    {isCorrect ? 'Marcar incorrecta' : 'Marcar correcta'}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              );
            })()}

            <SubastaLeaderboards
              leaderboards={leaderboards}
              teams={publicTeams}
              currencySymbol={sym}
            />
          </div>
        )}

        {phase === 'finished' && (
          <div className="flex flex-col gap-5">
            <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Trophy className="w-8 h-8 text-[#9F1239]" />
                <div>
                  <h1 className="text-2xl font-bold text-[#0F172A]">
                    Clasificaciones finales
                  </h1>
                  <p className="text-sm text-[#475569]">
                    {pack.title} · Compara dinero, aciertos, rentabilidad y posición global.
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadText(
                      `resultados_subasta_local.csv`,
                      `\uFEFF${generateSubastaCsv(pack, publicTeams, sym)}`,
                      'text/csv;charset=utf-8',
                    )
                  }
                  className="min-h-[42px] px-4 rounded-xl bg-[#9F1239] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Resultados .csv
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadText(
                      `informe_subasta_local.txt`,
                      generateSubastaReport(pack, publicTeams, config),
                      'text/plain;charset=utf-8',
                    )
                  }
                  className="min-h-[42px] px-4 rounded-xl border border-[#CBD5E1] bg-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Informe .txt
                </button>
              </div>
            </section>

            <SubastaLeaderboards
              leaderboards={leaderboards}
              teams={publicTeams}
              currencySymbol={sym}
              showChart
            />

            {(() => {
              const targetRound =
                pack.rounds.find((r) => r.id === editRoundId) ?? pack.rounds[0];
              return (
                <section className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-[#0F172A]">
                        Revisar o modificar resultados por ronda
                      </h2>
                      <p className="text-xs text-[#64748B]">
                        Solución esperada: {buildRoundSolutionSummary(targetRound)}. Cualquier cambio recalcula al instante las cuatro clasificaciones.
                      </p>
                    </div>
                    <select
                      aria-label="Seleccionar ronda para modificar resultado final"
                      value={targetRound.id}
                      onChange={(e) => setEditRoundId(e.target.value)}
                      className="min-h-[38px] px-3 rounded-lg border border-[#CBD5E1] text-xs font-medium"
                    >
                      {pack.rounds.map((r, i) => (
                        <option key={r.id} value={r.id}>
                          Ronda {i + 1} · {r.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] text-xs text-[#64748B]">
                          <th className="py-3 px-4">Equipo</th>
                          <th className="py-3 px-4">Respuesta</th>
                          <th className="py-3 px-4 text-right">Gasto</th>
                          <th className="py-3 px-4 text-right">Beneficio</th>
                          <th className="py-3 px-4 text-right">Rent.</th>
                          <th className="py-3 px-4 text-right">Estado / Modificar</th>
                        </tr>
                      </thead>
                      <tbody>
                        {teams.map((t) => {
                          const rec = t.history.find((h) => h.roundId === targetRound.id);
                          const isCorrect = Boolean(rec?.correct);
                          return (
                            <tr key={t.id} className="border-b last:border-b-0 border-[#E2E8F0]">
                              <td className="py-3 px-4 font-semibold whitespace-nowrap">{t.nombre}</td>
                              <td className="py-3 px-4 text-[#475569] min-w-[160px]">
                                <span>{rec?.submissionSummary ?? '—'}</span>
                                {rec?.manualOverride && (
                                  <span className="block text-[11px] font-semibold text-[#9F1239] mt-0.5">
                                    Ajustado por el profesor
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                {fmtMoney(rec?.spent ?? 0, sym)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                                {fmtMoney(rec?.netProfit ?? 0, sym)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                {fmtPct(rec?.profitabilityPct ?? 0)}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  <span
                                    className={`text-xs font-semibold inline-flex items-center gap-1 ${
                                      isCorrect ? 'text-[#065F46]' : 'text-[#881337]'
                                    }`}
                                  >
                                    {isCorrect ? (
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                    ) : (
                                      <XCircle className="w-3.5 h-3.5" />
                                    )}
                                    {isCorrect ? 'Correcta' : 'Incorrecta'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      overrideRoundResult(targetRound.id, t.id, !isCorrect)
                                    }
                                    className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer"
                                  >
                                    {isCorrect ? 'Marcar incorrecta' : 'Marcar correcta'}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              );
            })()}
          </div>
        )}
      </main>
    </div>
  );
}
