import { useMemo, useState } from 'react';
import { ProjectorToggleButton } from '../ProjectorMode';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { DEFAULT_ORDEN_PACKS } from '../../orden/defaultPacks';
import {
  computeFeedbackLine,
  roundTypeLabel,
  scoreRoundSubmission,
  validateSubmission,
} from '../../orden/ordenLogic';
import {
  importPackFromCsv,
  parsePackJson,
  toPublicRound,
} from '../../orden/packFormat';
import type {
  OrdenPack,
  OrdenRound,
  OrdenSubmissionPayload,
} from '../../orden/protocol';
import {
  ClassifyBoard,
  ConnectBoard,
  OrderBoard,
  StudentDebriefComparison,
} from './OrdenMechanics';
import { TimelineBoard } from './OrdenTimelineBoard';
import { aggregateRoundOverlay } from '../../orden/ordenLogic';

interface OrdenLocalProps {
  onBack: () => void;
}

function buildInitialDraft(round: ReturnType<typeof toPublicRound>): OrdenSubmissionPayload {
  if (round.type === 'order') {
    return { type: 'order', orderedIds: round.items.map((i) => i.id) };
  }
  if (round.type === 'classify') {
    return { type: 'classify', assignments: {} };
  }
  if (round.type === 'timeline') {
    return { type: 'timeline', placements: {} };
  }
  return { type: 'connect', links: {} };
}

export function OrdenLocal({ onBack }: OrdenLocalProps) {
  const [pack, setPack] = useState<OrdenPack>(DEFAULT_ORDEN_PACKS[0]);
  const [roundIdx, setRoundIdx] = useState(0);
  const [started, setStarted] = useState(false);
  const [checked, setChecked] = useState(false);
  const [scores, setScores] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sessionSeed, setSessionSeed] = useState(() => `local-${Date.now()}`);
  const [showDatesOverride, setShowDatesOverride] = useState<boolean | undefined>(undefined);

  const round: OrdenRound = pack.rounds[roundIdx];
  const publicRound = useMemo(
    () => toPublicRound(round, `${sessionSeed}:${roundIdx}`, showDatesOverride),
    [round, roundIdx, sessionSeed, showDatesOverride],
  );
  const [draft, setDraft] = useState<OrdenSubmissionPayload>(() =>
    buildInitialDraft(publicRound),
  );

  const resetForRound = (nextPack: OrdenPack, idx: number, seed: string) => {
    const pub = toPublicRound(nextPack.rounds[idx], `${seed}:${idx}`);
    setRoundIdx(idx);
    setShowDatesOverride(undefined);
    setDraft(buildInitialDraft(pub));
    setChecked(false);
    setError(null);
  };

  const handleStart = (selectedPack: OrdenPack) => {
    const seed = `local-${Date.now()}`;
    setPack(selectedPack);
    setSessionSeed(seed);
    setScores([]);
    setStarted(true);
    resetForRound(selectedPack, 0, seed);
  };

  const handleFileUpload = async (file: File) => {
    setError(null);
    const text = await file.text();
    const res = file.name.toLowerCase().endsWith('.csv')
      ? importPackFromCsv(text, { title: file.name.replace(/\.csv$/i, '') })
      : parsePackJson(text);
    if (!res.valid || !res.pack) {
      setError(res.errors[0] ?? 'El archivo no tiene un formato válido.');
      return;
    }
    handleStart(res.pack);
  };

  const handleCheck = () => {
    const valid = validateSubmission(round, draft);
    if (!valid.valid) {
      setError(valid.error ?? 'Completa todas las tarjetas antes de comprobar.');
      return;
    }
    setError(null);
    const res = scoreRoundSubmission(round, draft, showDatesOverride);
    setScores((prev) => {
      const next = [...prev];
      next[roundIdx] = res.score;
      return next;
    });
    setChecked(true);
  };

  const currentScore = checked ? scoreRoundSubmission(round, draft, showDatesOverride) : null;
  const overlay = checked
    ? aggregateRoundOverlay(
        round,
        [{ submission: draft, score: currentScore?.score ?? 0 }],
        showDatesOverride,
      )
    : null;
  const isLastRound = roundIdx >= pack.rounds.length - 1;
  const avgScore =
    scores.length > 0
      ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
      : 0;

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="bg-white border-b border-[#E2E8F0] px-4 md:px-8 h-16 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 hover:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver al menú
        </button>
        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden sm:inline text-sm font-bold text-slate-900 whitespace-nowrap truncate">
            Línea de Orden · Modo Local
          </span>
          <ProjectorToggleButton compactLabel />
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 md:px-6 py-8">
        {!started ? (
          <div className="flex flex-col gap-6">
            <div>
              <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight">
                Practicar en una sola pantalla
              </h1>
              <p className="text-sm text-slate-600 mt-1.5">
                Elige un paquete incluido o importa un archivo JSON o CSV para probar todos los retos sin necesidad de alumnos conectados.
              </p>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {DEFAULT_ORDEN_PACKS.map((p) => (
                <article
                  key={p.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <p className="text-xs text-indigo-700 font-medium">
                      {p.subject} · {p.rounds.length} retos{p.level ? ` · ${p.level}` : ''}
                    </p>
                    <h2 className="text-lg font-bold text-slate-900 mt-1">{p.title}</h2>
                    <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                      {p.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleStart(p)}
                    className="min-h-[44px] w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm cursor-pointer transition-colors"
                  >
                    Empezar este paquete
                  </button>
                </article>
              ))}
            </div>

            <label className="rounded-xl border border-dashed border-slate-300 bg-white hover:bg-slate-50 px-4 py-4 flex items-center justify-center gap-2 text-sm font-medium text-slate-700 cursor-pointer transition-colors">
              <Upload className="w-4 h-4" />
              Importar paquete propio (.json o .csv)
              <input
                type="file"
                accept=".json,.csv"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFileUpload(file);
                }}
              />
            </label>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <p className="text-xs font-medium text-indigo-700">
                  Reto {roundIdx + 1} de {pack.rounds.length} · {roundTypeLabel(round.type)} · {round.subject}
                </p>
                <button
                  type="button"
                  onClick={() => setStarted(false)}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Cambiar paquete
                </button>
              </div>

              <div>
                <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight">
                  {round.title}
                </h1>
                <p className="text-sm text-slate-600 mt-1">{round.prompt}</p>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
                  {error}
                </div>
              )}

              {!checked ? (
                <>
                  {publicRound.type === 'order' && draft.type === 'order' && (
                    <OrderBoard
                      round={publicRound}
                      orderedIds={draft.orderedIds}
                      onChange={(orderedIds) => setDraft({ type: 'order', orderedIds })}
                    />
                  )}
                  {publicRound.type === 'classify' && draft.type === 'classify' && (
                    <ClassifyBoard
                      round={publicRound}
                      assignments={draft.assignments}
                      onChange={(assignments) =>
                        setDraft({ type: 'classify', assignments })
                      }
                    />
                  )}
                  {publicRound.type === 'connect' && draft.type === 'connect' && (
                    <ConnectBoard
                      round={publicRound}
                      links={draft.links}
                      onChange={(links) => setDraft({ type: 'connect', links })}
                    />
                  )}

                  {publicRound.type === 'timeline' && draft.type === 'timeline' && (
                    <TimelineBoard
                      round={publicRound}
                      placements={draft.placements}
                      onChange={(placements) => setDraft({ type: 'timeline', placements })}
                      onToggleDates={() =>
                        setShowDatesOverride((prev) => !(prev ?? publicRound.showDates))
                      }
                    />
                  )}

                  <div className="pt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={handleCheck}
                      className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-6 text-sm cursor-pointer transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Comprobar respuesta
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex flex-col gap-4">
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500">Tu resultado en este reto</p>
                      <p className="text-2xl font-bold text-slate-900 tabular-nums">
                        {currentScore?.score ?? 0} % ({currentScore?.exactMatches ?? 0}/{currentScore?.totalItems ?? 0})
                      </p>
                      <p className="text-sm text-slate-600 mt-1">
                        {computeFeedbackLine(currentScore?.score ?? 0, round.type, true)}
                      </p>
                    </div>
                  </div>

                  {overlay && currentScore && (
                    <StudentDebriefComparison
                      overlay={overlay}
                      itemResults={currentScore.itemResults}
                      submission={draft}
                    />
                  )}

                  {round.explanation && (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3.5 text-sm text-indigo-950 leading-relaxed">
                      <strong>Explicación: </strong>
                      {round.explanation}
                    </div>
                  )}

                  <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                    {isLastRound ? (
                      <div className="text-sm font-semibold text-slate-800 tabular-nums">
                        Media final: {avgScore} % en {pack.rounds.length} retos
                      </div>
                    ) : (
                      <span />
                    )}

                    <div className="flex items-center gap-2">
                      {isLastRound ? (
                        <button
                          type="button"
                          onClick={() => handleStart(pack)}
                          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-5 text-sm cursor-pointer transition-colors"
                        >
                          <RotateCcw className="w-4 h-4" />
                          Repetir paquete
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => resetForRound(pack, roundIdx + 1, sessionSeed)}
                          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-5 text-sm cursor-pointer transition-colors"
                        >
                          Siguiente reto
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
