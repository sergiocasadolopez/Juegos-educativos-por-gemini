import { useEffect, useMemo, useRef, useState } from 'react';
import { ProjectorToggleButton } from '../ProjectorMode';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  RotateCcw,
  Trophy,
  Upload,
} from 'lucide-react';
import { DEFAULT_ESCAPE_PACKS } from '../../escape/defaultPacks';
import {
  checkLockAttempt,
  computeTeamEffectiveTimeSec,
  computeTeamScore,
  formatClockEscape,
  formatPenaltyLabel,
  lockTypeLabel,
  pluralizeEs,
} from '../../escape/escapeLogic';
import { parseEscapePackJson, toPublicEscapeLock } from '../../escape/packFormat';
import type {
  EscapeLockAttemptFeedback,
  EscapeLockSubmission,
  EscapePack,
} from '../../escape/protocol';
import { EscapeLockBoard } from './EscapeLockBoard';

interface EscapeLocalProps {
  onBack: () => void;
}

interface LocalLockProgress {
  solved: boolean;
  attempts: number;
  wrongAttempts: number;
  revealedHintIds: string[];
  penaltySec: number;
  lastFeedback: EscapeLockAttemptFeedback | null;
}

export function EscapeLocal({ onBack }: EscapeLocalProps) {
  const [activePack, setActivePack] = useState<EscapePack | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [progress, setProgress] = useState<Record<string, LocalLockProgress>>({});
  const [viewingIdx, setViewingIdx] = useState(0);
  const [remainingSec, setRemainingSec] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [penaltyFlash, setPenaltyFlash] = useState<{ amount: number; id: number } | null>(
    null,
  );
  const [seed, setSeed] = useState('local-1');
  const [canSubmit, setCanSubmit] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const submissionRef = useRef<(() => EscapeLockSubmission | null) | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  const triggerPenaltyFlash = (amount: number) => {
    if (amount <= 0) return;
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    setPenaltyFlash({ amount, id: Date.now() });
    flashTimerRef.current = window.setTimeout(() => {
      setPenaltyFlash(null);
      flashTimerRef.current = null;
    }, 2600);
  };

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  const startPack = (pack: EscapePack) => {
    const initial: Record<string, LocalLockProgress> = {};
    for (const lk of pack.locks) {
      initial[lk.id] = {
        solved: false,
        attempts: 0,
        wrongAttempts: 0,
        revealedHintIds: [],
        penaltySec: 0,
        lastFeedback: null,
      };
    }
    setActivePack(pack);
    setProgress(initial);
    setViewingIdx(0);
    setRemainingSec(pack.defaultDurationSec);
    setElapsedSec(0);
    setPenaltyFlash(null);
    setSeed(`local-${Date.now()}`);
    setImportError(null);
  };

  const solvedCount = activePack
    ? activePack.locks.filter((l) => progress[l.id]?.solved).length
    : 0;
  const escaped = Boolean(activePack && solvedCount === activePack.locks.length);
  const timedOut = Boolean(activePack && !escaped && remainingSec <= 0);
  const finished = escaped || timedOut;

  useEffect(() => {
    if (!activePack || finished) return;
    const id = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
      setRemainingSec((r) => Math.max(0, r - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [activePack, finished]);

  const totalPenaltySec = useMemo(
    () => Object.values(progress).reduce((sum, p) => sum + p.penaltySec, 0),
    [progress],
  );
  const totalWrong = useMemo(
    () => Object.values(progress).reduce((sum, p) => sum + p.wrongAttempts, 0),
    [progress],
  );
  const totalHints = useMemo(
    () => Object.values(progress).reduce((sum, p) => sum + p.revealedHintIds.length, 0),
    [progress],
  );

  const effectiveTimeSec = computeTeamEffectiveTimeSec(elapsedSec, totalPenaltySec);
  const score = activePack
    ? computeTeamScore({
        solvedCount,
        totalLocks: activePack.locks.length,
        escaped,
        effectiveTimeSec,
        durationSec: activePack.defaultDurationSec,
        failedAttempts: totalWrong,
        hintsUsed: totalHints,
      })
    : 0;

  const currentUnsolvedIdx = activePack
    ? activePack.locks.findIndex((l) => !progress[l.id]?.solved)
    : 0;

  const currentLock = activePack?.locks[viewingIdx] ?? null;
  const currentProg = currentLock ? progress[currentLock.id] : null;
  const publicLock = useMemo(() => {
    if (!activePack || !currentLock || !currentProg) return null;
    return toPublicEscapeLock(
      currentLock,
      seed,
      currentProg.revealedHintIds,
      activePack.defaultWrongPenaltySec,
    );
  }, [activePack, currentLock, currentProg, seed]);

  const handleSubmit = (sub: EscapeLockSubmission) => {
    if (!activePack || !currentLock || !currentProg || currentProg.solved || timedOut) return;
    const check = checkLockAttempt(currentLock, sub);
    const penaltyAddedSec = check.ok
      ? 0
      : currentLock.wrongPenaltySec ?? activePack.defaultWrongPenaltySec;

    const feedback: EscapeLockAttemptFeedback = {
      ok: check.ok,
      message: check.message,
      matchedCount: check.matchedCount,
      totalCount: check.totalCount,
      penaltyAddedSec: penaltyAddedSec || undefined,
      explanation: check.ok ? currentLock.explanation : undefined,
      at: Date.now(),
    };

    if (penaltyAddedSec > 0) {
      setRemainingSec((r) => Math.max(0, r - penaltyAddedSec));
      triggerPenaltyFlash(penaltyAddedSec);
    }

    setProgress((prev) => {
      const old = prev[currentLock.id];
      return {
        ...prev,
        [currentLock.id]: {
          ...old,
          solved: check.ok,
          attempts: old.attempts + 1,
          wrongAttempts: old.wrongAttempts + (check.ok ? 0 : 1),
          penaltySec: old.penaltySec + penaltyAddedSec,
          lastFeedback: feedback,
        },
      };
    });

    if (check.ok && viewingIdx < activePack.locks.length - 1) {
      window.setTimeout(() => {
        setViewingIdx((prev) => Math.min(activePack.locks.length - 1, prev + 1));
      }, 900);
    }
  };

  const handleRequestHint = () => {
    if (!currentLock || !currentProg || timedOut) return;
    const nextHint = currentLock.hints.find(
      (h) => !currentProg.revealedHintIds.includes(h.id),
    );
    if (!nextHint) return;
    if (nextHint.penaltySec > 0) {
      setRemainingSec((r) => Math.max(0, r - nextHint.penaltySec));
      triggerPenaltyFlash(nextHint.penaltySec);
    }
    setProgress((prev) => {
      const old = prev[currentLock.id];
      return {
        ...prev,
        [currentLock.id]: {
          ...old,
          revealedHintIds: [...old.revealedHintIds, nextHint.id],
          penaltySec: old.penaltySec + nextHint.penaltySec,
        },
      };
    });
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = parseEscapePackJson(String(reader.result ?? ''));
      if (!res.valid || !res.pack) {
        setImportError(res.errors[0] ?? 'Archivo JSON no válido.');
      } else {
        startPack(res.pack);
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const isLowTime = remainingSec <= 120 || penaltyFlash !== null;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={activePack ? () => setActivePack(null) : onBack}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            {activePack ? 'Cambiar sala' : 'Inicio'}
          </button>

          {activePack && (
            <div className="flex items-center gap-2.5">
              {penaltyFlash && (
                <span
                  key={penaltyFlash.id}
                  role="status"
                  aria-live="polite"
                  className="font-mono text-sm font-extrabold tabular-nums text-rose-600 animate-pulse"
                >
                  -{penaltyFlash.amount}s
                </span>
              )}
              <span
                data-testid="escape-local-timer"
                aria-label="Tiempo restante"
                className={`inline-flex items-center gap-1.5 font-mono text-base font-bold tabular-nums transition-colors ${
                  isLowTime ? 'text-rose-600' : 'text-teal-700'
                }`}
              >
                <Clock className="w-4 h-4" aria-hidden="true" />
                {formatClockEscape(remainingSec)}
              </span>
              {totalPenaltySec > 0 && !penaltyFlash && (
                <span
                  title="Tiempo total descontado por penalizaciones"
                  className="font-mono text-xs font-semibold text-rose-600 tabular-nums"
                >
                  {formatPenaltyLabel(totalPenaltySec)}
                </span>
              )}
            </div>
          )}
          <ProjectorToggleButton />
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-6 pb-28 sm:pb-8 space-y-5">
        {!activePack && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight">
                  Practicar Sala de Escape
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  Prueba cualquier sala en solitario o desde la pizarra sin conectar dispositivos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                Importar JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleImport}
              />
            </div>

            {importError && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm text-rose-900">
                {importError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {DEFAULT_ESCAPE_PACKS.map((pack) => (
                <button
                  key={pack.id}
                  type="button"
                  onClick={() => startPack(pack)}
                  className="text-left bg-white rounded-2xl border border-slate-200 p-5 hover:border-teal-500 transition cursor-pointer shadow-sm"
                >
                  <h2 className="font-bold text-base">{pack.title}</h2>
                  <p className="text-xs text-slate-500 mt-1">
                    {pack.subject} · {pluralizeEs(pack.locks.length, 'candado', 'candados')} ·{' '}
                    {formatClockEscape(pack.defaultDurationSec)}
                  </p>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    {pack.description}
                  </p>
                  <div className="mt-3 text-xs font-mono text-slate-500">
                    {[...new Set(pack.locks.map((l) => lockTypeLabel(l.type)))].join(' · ')}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {activePack && !finished && (
          <>
            <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm">
              <div className="flex items-center justify-between text-xs text-slate-600 mb-2 px-1">
                <span className="font-semibold">{activePack.title}</span>
                <span className="font-mono tabular-nums">
                  {solvedCount}/{activePack.locks.length} candados
                </span>
              </div>
              <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                {activePack.locks.map((lk, idx) => {
                  const solved = Boolean(progress[lk.id]?.solved);
                  const unlocked = solved || idx === currentUnsolvedIdx;
                  const active = idx === viewingIdx;
                  return (
                    <button
                      key={lk.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => unlocked && setViewingIdx(idx)}
                      className={`min-h-[44px] rounded-xl border text-xs font-mono font-bold flex items-center justify-center gap-1 ${
                        active
                          ? 'border-teal-600 bg-teal-700 text-white'
                          : solved
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 cursor-pointer'
                            : unlocked
                              ? 'border-teal-300 bg-teal-50 text-teal-900 cursor-pointer'
                              : 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {solved ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : unlocked ? (
                        <KeyRound className="w-3.5 h-3.5" />
                      ) : (
                        <Lock className="w-3 h-3" />
                      )}
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>

            {publicLock && currentProg && (
              <EscapeLockBoard
                lock={publicLock}
                lockIndex={viewingIdx}
                totalLocks={activePack.locks.length}
                solved={currentProg.solved}
                attempts={currentProg.attempts}
                wrongAttempts={currentProg.wrongAttempts}
                penaltySec={currentProg.penaltySec}
                lastFeedback={currentProg.lastFeedback}
                unlockedExplanation={
                  currentProg.solved ? currentLock?.explanation : undefined
                }
                submissionRef={submissionRef}
                onCanSubmitChange={setCanSubmit}
                onSubmit={handleSubmit}
                onRequestHint={handleRequestHint}
              />
            )}
          </>
        )}

        {activePack && finished && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
            <div className="text-center space-y-2">
              {escaped ? (
                <Trophy className="w-12 h-12 text-teal-600 mx-auto" aria-hidden="true" />
              ) : (
                <Clock className="w-12 h-12 text-rose-500 mx-auto" aria-hidden="true" />
              )}
              <h1 className="text-2xl font-extrabold tracking-tight">
                {escaped ? '¡Has completado la sala!' : 'Tiempo agotado'}
              </h1>
              <p className="text-sm text-slate-600">
                {escaped
                  ? activePack.title
                  : `Has resuelto ${solvedCount} de ${activePack.locks.length} candados antes de llegar a 00:00.`}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Tiempo restante</div>
                <div className="font-mono text-lg font-bold tabular-nums mt-0.5">
                  {formatClockEscape(remainingSec)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Penalización</div>
                <div
                  className={`font-mono text-lg font-bold tabular-nums mt-0.5 ${
                    totalPenaltySec > 0 ? 'text-rose-600' : ''
                  }`}
                >
                  {formatPenaltyLabel(totalPenaltySec)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Pistas / Fallos</div>
                <div className="font-mono text-lg font-bold tabular-nums mt-0.5">
                  {totalHints} / {totalWrong}
                </div>
              </div>
              <div className="rounded-xl bg-teal-50 border border-teal-200 p-3">
                <div className="text-xs text-teal-800">Puntuación</div>
                <div className="font-mono text-lg font-bold tabular-nums text-teal-900 mt-0.5">
                  {score}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => startPack(activePack)}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 text-sm font-bold text-white hover:bg-teal-800 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Volver a jugar
              </button>
              <button
                type="button"
                onClick={() => setActivePack(null)}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Elegir otra sala
              </button>
            </div>
          </div>
        )}
      </main>

      {activePack && !finished && currentProg && !currentProg.solved && (
        <div className="sm:hidden fixed bottom-0 inset-x-0 z-20 bg-white/95 backdrop-blur-sm border-t border-slate-200 px-4 py-3">
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => {
              const sub = submissionRef.current?.();
              if (sub) handleSubmit(sub);
            }}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 text-base font-bold text-white hover:bg-teal-800 disabled:opacity-45 cursor-pointer"
          >
            <KeyRound className="w-4 h-4" aria-hidden="true" />
            Abrir candado
          </button>
        </div>
      )}
    </div>
  );
}
