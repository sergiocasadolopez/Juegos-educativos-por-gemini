import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Calculator,
  Check,
  CheckCircle2,
  CheckSquare,
  CircleDot,
  Eye,
  KeyRound,
  Lightbulb,
  Link2,
  ListOrdered,
  Lock,
  Sparkles,
  TextCursorInput,
  Type,
  Unlink,
} from 'lucide-react';
import {
  formatDurationLabel,
  formatPenaltyLabel,
  lockTypeLabel,
  parseDecimalNumber,
  pluralizeEs,
} from '../../escape/escapeLogic';
import type {
  EscapeLockAttemptFeedback,
  EscapeLockSubmission,
  EscapePublicLock,
} from '../../escape/protocol';

interface EscapeLockBoardProps {
  lock: EscapePublicLock;
  lockIndex: number;
  totalLocks: number;
  solved: boolean;
  attempts: number;
  wrongAttempts: number;
  penaltySec: number;
  lastFeedback: EscapeLockAttemptFeedback | null;
  unlockedExplanation?: string;
  submitting?: boolean;
  dark?: boolean;
  submissionRef?: React.MutableRefObject<(() => EscapeLockSubmission | null) | null>;
  onSubmit: (submission: EscapeLockSubmission) => void;
  onRequestHint: () => void;
  onCanSubmitChange?: (canSubmit: boolean) => void;
}

const MATCH_ACCENTS = [
  { border: 'border-teal-500', bg: 'bg-teal-50', text: 'text-teal-800', darkBg: 'bg-teal-950/60', darkText: 'text-teal-200' },
  { border: 'border-sky-500', bg: 'bg-sky-50', text: 'text-sky-800', darkBg: 'bg-sky-950/60', darkText: 'text-sky-200' },
  { border: 'border-amber-500', bg: 'bg-amber-50', text: 'text-amber-800', darkBg: 'bg-amber-950/60', darkText: 'text-amber-200' },
  { border: 'border-violet-500', bg: 'bg-violet-50', text: 'text-violet-800', darkBg: 'bg-violet-950/60', darkText: 'text-violet-200' },
  { border: 'border-rose-500', bg: 'bg-rose-50', text: 'text-rose-800', darkBg: 'bg-rose-950/60', darkText: 'text-rose-200' },
  { border: 'border-emerald-500', bg: 'bg-emerald-50', text: 'text-emerald-800', darkBg: 'bg-emerald-950/60', darkText: 'text-emerald-200' },
];

export function EscapeLockBoard({
  lock,
  lockIndex,
  totalLocks,
  solved,
  attempts,
  wrongAttempts,
  penaltySec,
  lastFeedback,
  unlockedExplanation,
  submitting = false,
  dark = false,
  submissionRef,
  onSubmit,
  onRequestHint,
  onCanSubmitChange,
}: EscapeLockBoardProps) {
  const [textValue, setTextValue] = useState('');
  const [selectedChoiceId, setSelectedChoiceId] = useState('');
  const [selectedMultiIds, setSelectedMultiIds] = useState<string[]>([]);
  const [fillValues, setFillValues] = useState<string[]>([]);
  const [orderedIds, setOrderedIds] = useState<string[]>([]);
  const [matchLinks, setMatchLinks] = useState<Record<string, string>>({});
  const [selectedLeftId, setSelectedLeftId] = useState<string | null>(null);
  const [confirmingHint, setConfirmingHint] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  // Reset input state when switching to a different lock
  useEffect(() => {
    setTextValue('');
    setSelectedChoiceId('');
    setSelectedMultiIds([]);
    setFillValues(
      lock.type === 'fill'
        ? Array.from({ length: lock.blankCount }, () => '')
        : [],
    );
    setConfirmingHint(false);
    setImgFailed(false);
    setSelectedLeftId(null);
    setMatchLinks({});
    if (lock.type === 'order') {
      setOrderedIds(lock.items.map((it) => it.id));
    } else {
      setOrderedIds([]);
    }
  }, [lock.id, lock.type]); // eslint-disable-line react-hooks/exhaustive-deps

  const buildCurrentSubmission = (): EscapeLockSubmission | null => {
    if (lock.type === 'code') {
      const cleaned = textValue.trim();
      return cleaned ? { type: 'code', value: cleaned } : null;
    }
    if (lock.type === 'word') {
      const cleaned = textValue.trim();
      return cleaned ? { type: 'word', value: cleaned } : null;
    }
    if (lock.type === 'number') {
      const cleaned = textValue.trim();
      return cleaned && parseDecimalNumber(cleaned) !== null
        ? { type: 'number', value: cleaned }
        : null;
    }
    if (lock.type === 'choice') {
      return selectedChoiceId
        ? { type: 'choice', optionId: selectedChoiceId }
        : null;
    }
    if (lock.type === 'multiselect') {
      return selectedMultiIds.length > 0
        ? { type: 'multiselect', optionIds: [...selectedMultiIds] }
        : null;
    }
    if (lock.type === 'fill') {
      const complete =
        fillValues.length === lock.blankCount &&
        fillValues.every((v) => v.trim().length > 0);
      return complete
        ? { type: 'fill', values: fillValues.map((v) => v.trim()) }
        : null;
    }
    if (lock.type === 'order') {
      return orderedIds.length === lock.items.length
        ? { type: 'order', orderedIds }
        : null;
    }
    if (lock.type === 'match') {
      const allPaired = lock.leftItems.every((it) => Boolean(matchLinks[it.id]));
      return allPaired ? { type: 'match', links: { ...matchLinks } } : null;
    }
    return null;
  };

  useEffect(() => {
    if (submissionRef) {
      submissionRef.current = buildCurrentSubmission;
    }
    const ready = buildCurrentSubmission() !== null;
    onCanSubmitChange?.(ready);
  });

  const nextHint = lock.hints.find((h) => !h.revealed) ?? null;
  const revealedHints = lock.hints.filter((h) => h.revealed);

  const surfaceCls = dark
    ? 'bg-slate-800/90 border-slate-700 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const mutedCls = dark ? 'text-slate-300' : 'text-slate-600';
  const faintCls = dark ? 'text-slate-400' : 'text-slate-500';
  const inputCls = dark
    ? 'bg-slate-900 border-slate-600 text-white placeholder-slate-400 focus:border-teal-400 focus:ring-teal-400/30'
    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:border-teal-600 focus:ring-teal-600/20';

  const LockIcon =
    lock.type === 'code'
      ? KeyRound
      : lock.type === 'word'
        ? Type
        : lock.type === 'number'
          ? Calculator
          : lock.type === 'choice'
            ? CircleDot
            : lock.type === 'multiselect'
              ? CheckSquare
              : lock.type === 'fill'
                ? TextCursorInput
                : lock.type === 'order'
                  ? ListOrdered
                  : Link2;

  const toggleMultiOption = (optionId: string) => {
    if (solved) return;
    setSelectedMultiIds((prev) =>
      prev.includes(optionId)
        ? prev.filter((id) => id !== optionId)
        : [...prev, optionId],
    );
  };

  const moveOrderItem = (index: number, delta: -1 | 1) => {
    if (solved) return;
    const target = index + delta;
    if (target < 0 || target >= orderedIds.length) return;
    setOrderedIds((prev) => {
      const copy = [...prev];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  };

  const handleRightPick = (rightId: string) => {
    if (solved || lock.type !== 'match') return;
    let activeLeft = selectedLeftId;
    if (!activeLeft) {
      activeLeft = lock.leftItems.find((l) => !matchLinks[l.id])?.id ?? lock.leftItems[0]?.id ?? null;
    }
    if (!activeLeft) return;

    setMatchLinks((prev) => {
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (k !== activeLeft && v !== rightId) next[k] = v;
      }
      next[activeLeft] = rightId;
      return next;
    });

    const nextUnpaired = lock.leftItems.find(
      (l) => l.id !== activeLeft && !matchLinks[l.id],
    );
    setSelectedLeftId(nextUnpaired?.id ?? null);
  };

  const handleClearPair = (leftId: string) => {
    if (solved) return;
    setMatchLinks((prev) => {
      const next = { ...prev };
      delete next[leftId];
      return next;
    });
    setSelectedLeftId(leftId);
  };

  const appendKeypadDigit = (digit: string) => {
    if (solved || lock.type !== 'code') return;
    if (textValue.length >= 12) return;
    setTextValue((prev) => prev + digit);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (solved || submitting) return;
    const sub = buildCurrentSubmission();
    if (sub) onSubmit(sub);
  };

  return (
    <div className={`rounded-2xl border p-4 sm:p-6 shadow-sm ${surfaceCls}`}>
      {/* Header metadata (zero-pill static labels) */}
      <div className={`flex flex-wrap items-center justify-between gap-2 pb-3 border-b ${dark ? 'border-slate-700/80' : 'border-slate-200/80'}`}>
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
          <span
            className={`inline-flex items-center gap-1.5 font-semibold ${dark ? 'text-teal-300' : 'text-teal-700'}`}
          >
            <LockIcon className="w-3.5 h-3.5" aria-hidden="true" />
            {lockTypeLabel(lock.type)}
          </span>
          <span className={faintCls}>·</span>
          <span className={mutedCls}>{lock.subject}</span>
          <span className={faintCls}>·</span>
          <span className={`font-mono tabular-nums ${faintCls}`}>
            Candado {lockIndex + 1}/{totalLocks}
          </span>
        </div>

        <div className={`flex items-center gap-3 text-xs font-mono tabular-nums ${faintCls}`}>
          {wrongAttempts > 0 && (
            <span className={dark ? 'text-rose-300' : 'text-rose-600'}>
              {pluralizeEs(wrongAttempts, 'fallo', 'fallos')}
            </span>
          )}
          {penaltySec > 0 && (
            <span className={dark ? 'text-rose-300' : 'text-rose-600'}>
              {formatPenaltyLabel(penaltySec)}
            </span>
          )}
        </div>
      </div>

      {/* Title & Prompt */}
      <div className="mt-4">
        <div className="flex items-start gap-2.5">
          {solved ? (
            <CheckCircle2
              className={`w-5 h-5 mt-1 shrink-0 ${dark ? 'text-emerald-400' : 'text-emerald-600'}`}
              aria-hidden="true"
            />
          ) : (
            <Lock
              className={`w-5 h-5 mt-1 shrink-0 ${dark ? 'text-teal-400' : 'text-teal-700'}`}
              aria-hidden="true"
            />
          )}
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold tracking-tight">
              {lock.title}
            </h2>
            <p className={`mt-1.5 text-sm sm:text-base leading-relaxed ${mutedCls}`}>
              {lock.prompt}
            </p>
          </div>
        </div>

        {lock.clueText && (
          <div
            className={`mt-4 rounded-xl border px-3.5 py-2.5 text-sm ${
              dark
                ? 'bg-slate-900/70 border-slate-700 text-slate-200'
                : 'bg-teal-50/70 border-teal-200 text-teal-950'
            }`}
          >
            <span className="font-semibold">Dato de campo: </span>
            {lock.clueText}
          </div>
        )}

        {lock.clueImageUrl && !imgFailed && (
          <div className={`mt-4 overflow-hidden rounded-xl border ${dark ? 'border-slate-700 bg-slate-900/40' : 'border-slate-200 bg-slate-900/5'}`}>
            <img
              src={lock.clueImageUrl}
              alt={`Pista visual del ${lock.title}`}
              className="w-full max-h-64 object-contain mx-auto"
              onError={() => setImgFailed(true)}
            />
          </div>
        )}
      </div>

      {/* Revealed Hints */}
      {revealedHints.length > 0 && (
        <div className="mt-4 space-y-2">
          {revealedHints.map((hint, idx) => (
            <div
              key={hint.id}
              className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm ${
                dark
                  ? 'bg-amber-950/40 border-amber-800/70 text-amber-100'
                  : 'bg-amber-50 border-amber-200 text-amber-950'
              }`}
            >
              <Lightbulb className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" aria-hidden="true" />
              <div>
                <span className="font-semibold">Pista {idx + 1}: </span>
                <span>{hint.text}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Interactive Lock Mechanism */}
      <form onSubmit={handleFormSubmit} className="mt-5">
        {/* Inline Feedback (above controls so mobile keypad never pushes it behind the sticky bar) */}
        {lastFeedback && (
          <div
            role="status"
            className={`mb-4 flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm ${
              lastFeedback.ok
                ? dark
                  ? 'bg-emerald-950/50 border-emerald-700 text-emerald-100'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : dark
                  ? 'bg-rose-950/50 border-rose-700 text-rose-100'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {lastFeedback.ok ? (
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-500" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-500" aria-hidden="true" />
            )}
            <div className="space-y-0.5">
              <p className="font-medium">{lastFeedback.message}</p>
              {!lastFeedback.ok && lastFeedback.penaltyAddedSec ? (
                <p className="text-xs font-semibold opacity-95">
                  Penalización inmediata: -{lastFeedback.penaltyAddedSec}s en el temporizador.
                </p>
              ) : null}
            </div>
          </div>
        )}

        {lock.type === 'code' && (
          <div className="space-y-3">
            <label htmlFor={`code-${lock.id}`} className={`block text-xs font-semibold uppercase tracking-wide ${faintCls}`}>
              Combinación ({lock.numericOnly ? 'numérica' : 'alfanumérica'} · {lock.lengthHint} {lock.lengthHint === 1 ? 'carácter' : 'caracteres'})
            </label>
            <input
              id={`code-${lock.id}`}
              type="text"
              inputMode={lock.numericOnly ? 'numeric' : 'text'}
              autoComplete="off"
              disabled={solved}
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
              placeholder={lock.placeholder}
              className={`w-full min-h-[52px] rounded-xl border px-4 text-center font-mono text-2xl font-bold tracking-[0.28em] uppercase outline-none focus:ring-2 ${inputCls}`}
            />

            {lock.numericOnly && !solved && (
              <div className="grid grid-cols-3 gap-2 max-w-xs mx-auto pt-1">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => appendKeypadDigit(d)}
                    className={`min-h-[46px] rounded-xl border font-mono text-lg font-semibold transition cursor-pointer ${
                      dark
                        ? 'bg-slate-900 border-slate-700 text-white hover:bg-slate-700 active:bg-teal-900'
                        : 'bg-slate-50 border-slate-200 text-slate-900 hover:bg-slate-100 active:bg-teal-50'
                    }`}
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setTextValue('')}
                  className={`min-h-[46px] rounded-xl border text-xs font-semibold transition cursor-pointer ${
                    dark
                      ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-700'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Borrar
                </button>
                <button
                  type="button"
                  onClick={() => appendKeypadDigit('0')}
                  className={`min-h-[46px] rounded-xl border font-mono text-lg font-semibold transition cursor-pointer ${
                    dark
                      ? 'bg-slate-900 border-slate-700 text-white hover:bg-slate-700 active:bg-teal-900'
                      : 'bg-slate-50 border-slate-200 text-slate-900 hover:bg-slate-100 active:bg-teal-50'
                  }`}
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => setTextValue((prev) => prev.slice(0, -1))}
                  className={`min-h-[46px] rounded-xl border text-xs font-semibold transition cursor-pointer ${
                    dark
                      ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-700'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  ←
                </button>
              </div>
            )}
          </div>
        )}

        {lock.type === 'word' && (
          <div className="space-y-2">
            <label htmlFor={`word-${lock.id}`} className={`block text-xs font-semibold uppercase tracking-wide ${faintCls}`}>
              Palabra o frase clave
            </label>
            <input
              id={`word-${lock.id}`}
              type="text"
              autoComplete="off"
              disabled={solved}
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
              placeholder={lock.placeholder}
              className={`w-full min-h-[48px] rounded-xl border px-4 text-base outline-none focus:ring-2 ${inputCls}`}
            />
            <p className={`text-xs ${faintCls}`}>
              No importan tildes ni mayúsculas.
            </p>
          </div>
        )}

        {lock.type === 'number' && (
          <div className="space-y-2">
            <label htmlFor={`num-${lock.id}`} className={`block text-xs font-semibold uppercase tracking-wide ${faintCls}`}>
              Valor numérico{lock.unit ? ` (en ${lock.unit})` : ''}
            </label>
            <div className="flex items-stretch gap-2">
              <input
                id={`num-${lock.id}`}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                disabled={solved}
                value={textValue}
                onChange={(e) => setTextValue(e.target.value)}
                placeholder={lock.placeholder}
                className={`flex-1 min-h-[52px] rounded-xl border px-4 font-mono text-xl font-bold tabular-nums outline-none focus:ring-2 ${inputCls}`}
              />
              {lock.unit && (
                <div
                  className={`min-w-[64px] px-3.5 rounded-xl border flex items-center justify-center font-mono text-sm font-semibold ${
                    dark
                      ? 'bg-slate-900 border-slate-600 text-teal-300'
                      : 'bg-slate-100 border-slate-300 text-teal-800'
                  }`}
                >
                  {lock.unit}
                </div>
              )}
            </div>
            <p className={`text-xs ${faintCls}`}>
              Puedes escribir coma o punto decimal y valores negativos.
            </p>
          </div>
        )}

        {lock.type === 'choice' && (
          <div className="space-y-2.5">
            <p className={`text-xs font-semibold uppercase tracking-wide ${faintCls}`}>
              Elige una única respuesta correcta
            </p>
            <div className="space-y-2" role="radiogroup" aria-label={lock.title}>
              {lock.options.map((opt, idx) => {
                const selected = selectedChoiceId === opt.id;
                const letter = String.fromCharCode(65 + idx);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={solved}
                    onClick={() => !solved && setSelectedChoiceId(opt.id)}
                    className={`w-full min-h-[52px] text-left rounded-xl border-2 px-3.5 py-2.5 flex items-center gap-3 transition cursor-pointer disabled:cursor-default ${
                      selected
                        ? dark
                          ? 'border-teal-400 bg-teal-950/60 text-teal-100'
                          : 'border-teal-600 bg-teal-50 text-teal-950'
                        : dark
                          ? 'border-slate-700 bg-slate-900/70 text-slate-100 hover:border-slate-500'
                          : 'border-slate-200 bg-slate-50 text-slate-900 hover:border-teal-400'
                    }`}
                  >
                    <span
                      className={`h-7 w-7 shrink-0 rounded-full border-2 flex items-center justify-center font-mono text-xs font-bold ${
                        selected
                          ? dark
                            ? 'border-teal-400 bg-teal-500 text-slate-950'
                            : 'border-teal-700 bg-teal-700 text-white'
                          : dark
                            ? 'border-slate-500 text-slate-300'
                            : 'border-slate-300 bg-white text-slate-600'
                      }`}
                    >
                      {letter}
                    </span>
                    <span className="text-sm sm:text-base font-medium leading-snug">
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {lock.type === 'multiselect' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className={`text-xs font-semibold uppercase tracking-wide ${faintCls}`}>
                {lock.expectedCountHint
                  ? `Marca las correctas (${lock.expectedCountHint})`
                  : 'Marca todas las correctas'}
              </p>
              <span className={`text-xs font-mono tabular-nums shrink-0 ${faintCls}`}>
                {selectedMultiIds.length} marcadas
              </span>
            </div>
            <div className="space-y-2">
              {lock.options.map((opt) => {
                const selected = selectedMultiIds.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="checkbox"
                    aria-checked={selected}
                    disabled={solved}
                    onClick={() => toggleMultiOption(opt.id)}
                    className={`w-full min-h-[52px] text-left rounded-xl border-2 px-3.5 py-2.5 flex items-center gap-3 transition cursor-pointer disabled:cursor-default ${
                      selected
                        ? dark
                          ? 'border-teal-400 bg-teal-950/60 text-teal-100'
                          : 'border-teal-600 bg-teal-50 text-teal-950'
                        : dark
                          ? 'border-slate-700 bg-slate-900/70 text-slate-100 hover:border-slate-500'
                          : 'border-slate-200 bg-slate-50 text-slate-900 hover:border-teal-400'
                    }`}
                  >
                    <span
                      className={`h-6 w-6 shrink-0 rounded-md border-2 flex items-center justify-center transition ${
                        selected
                          ? dark
                            ? 'border-teal-400 bg-teal-500 text-slate-950'
                            : 'border-teal-700 bg-teal-700 text-white'
                          : dark
                            ? 'border-slate-500 bg-slate-900'
                            : 'border-slate-300 bg-white'
                      }`}
                    >
                      {selected && <Check className="w-4 h-4 stroke-[3]" aria-hidden="true" />}
                    </span>
                    <span className="text-sm sm:text-base font-medium leading-snug">
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {lock.type === 'fill' && (
          <div className="space-y-3">
            <p className={`text-xs font-semibold uppercase tracking-wide ${faintCls}`}>
              Completa los {pluralizeEs(lock.blankCount, 'hueco', 'huecos')} de la frase
            </p>
            <div
              className={`rounded-xl border p-4 text-sm sm:text-base leading-[2.6] ${
                dark
                  ? 'bg-slate-900/70 border-slate-700 text-slate-100'
                  : 'bg-slate-50 border-slate-200 text-slate-900'
              }`}
            >
              {lock.segments.map((seg, idx) => (
                <span key={idx}>
                  <span className="whitespace-pre-wrap">{seg}</span>
                  {idx < lock.blankCount && (
                    <input
                      type="text"
                      autoComplete="off"
                      disabled={solved}
                      aria-label={`Hueco ${idx + 1}`}
                      placeholder={`Hueco ${idx + 1}`}
                      value={fillValues[idx] ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFillValues((prev) => {
                          const next = Array.from(
                            { length: lock.blankCount },
                            (_, i) => prev[i] ?? '',
                          );
                          next[idx] = val;
                          return next;
                        });
                      }}
                      className={`inline-block align-baseline mx-1 my-0.5 w-32 sm:w-40 max-w-full min-h-[38px] rounded-lg border-2 px-2.5 py-0.5 text-sm sm:text-base font-semibold outline-none focus:ring-2 ${
                        dark
                          ? 'bg-slate-800 border-teal-500/70 text-teal-100 placeholder-slate-400 focus:border-teal-400 focus:ring-teal-400/30'
                          : 'bg-white border-teal-500/70 text-teal-950 placeholder-slate-400 focus:border-teal-700 focus:ring-teal-600/20'
                      }`}
                    />
                  )}
                </span>
              ))}
            </div>
            <p className={`text-xs ${faintCls}`}>
              No importan tildes ni mayúsculas.
            </p>
          </div>
        )}

        {lock.type === 'order' && (
          <div className="space-y-2">
            <p className={`text-xs font-semibold uppercase tracking-wide ${faintCls}`}>
              Usa las flechas para ordenar de primero (1) a último ({lock.items.length})
            </p>
            <div className="space-y-2">
              {orderedIds.map((id, idx) => {
                const item = lock.items.find((it) => it.id === id);
                if (!item) return null;
                return (
                  <div
                    key={id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${
                      dark
                        ? 'bg-slate-900/70 border-slate-700'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold tabular-nums ${
                          dark
                            ? 'bg-teal-900/70 text-teal-200'
                            : 'bg-teal-100 text-teal-800'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="text-sm sm:text-base font-medium leading-snug">
                        {item.label}
                      </span>
                    </div>
                    {!solved && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveOrderItem(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Subir ${item.label}`}
                          className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                            dark
                              ? 'bg-slate-800 border-slate-600 text-slate-100 hover:bg-slate-700'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveOrderItem(idx, 1)}
                          disabled={idx === orderedIds.length - 1}
                          aria-label={`Bajar ${item.label}`}
                          className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                            dark
                              ? 'bg-slate-800 border-slate-600 text-slate-100 hover:bg-slate-700'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {lock.type === 'match' && (
          <div className="space-y-3">
            <p className={`text-xs font-semibold uppercase tracking-wide ${faintCls}`}>
              Toca un elemento de la izquierda y después su pareja de la derecha
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                {lock.leftItems.map((left, idx) => {
                  const accent = MATCH_ACCENTS[idx % MATCH_ACCENTS.length];
                  const linkedRightId = matchLinks[left.id];
                  const linkedRight = lock.rightItems.find((r) => r.id === linkedRightId);
                  const isSelected = selectedLeftId === left.id;
                  return (
                    <button
                      key={left.id}
                      type="button"
                      disabled={solved}
                      onClick={() => {
                        if (linkedRightId) {
                          handleClearPair(left.id);
                        } else {
                          setSelectedLeftId(left.id);
                        }
                      }}
                      className={`w-full min-h-[48px] text-left rounded-xl border-2 px-3 py-2.5 transition cursor-pointer ${
                        isSelected
                          ? dark
                            ? 'border-teal-400 bg-teal-950/60'
                            : 'border-teal-600 bg-teal-50'
                          : linkedRight
                            ? dark
                              ? `${accent.border} ${accent.darkBg}`
                              : `${accent.border} ${accent.bg}`
                            : dark
                              ? 'border-slate-700 bg-slate-900/70 hover:border-slate-500'
                              : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold">{left.label}</span>
                        {linkedRight ? (
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-medium ${dark ? accent.darkText : accent.text}`}
                          >
                            <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
                            #{idx + 1}
                          </span>
                        ) : (
                          <span className={`font-mono text-xs ${faintCls}`}>#{idx + 1}</span>
                        )}
                      </div>
                      {linkedRight && (
                        <div className={`mt-1 text-xs ${dark ? accent.darkText : accent.text}`}>
                          ↔ {linkedRight.label}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2">
                {lock.rightItems.map((right) => {
                  const pairedLeftIdx = lock.leftItems.findIndex(
                    (l) => matchLinks[l.id] === right.id,
                  );
                  const accent =
                    pairedLeftIdx >= 0
                      ? MATCH_ACCENTS[pairedLeftIdx % MATCH_ACCENTS.length]
                      : null;
                  return (
                    <button
                      key={right.id}
                      type="button"
                      disabled={solved}
                      onClick={() => handleRightPick(right.id)}
                      className={`w-full min-h-[48px] text-left rounded-xl border-2 px-3 py-2.5 transition cursor-pointer ${
                        accent
                          ? dark
                            ? `${accent.border} ${accent.darkBg} ${accent.darkText}`
                            : `${accent.border} ${accent.bg} ${accent.text}`
                          : dark
                            ? 'border-slate-700 bg-slate-900/70 hover:border-teal-400'
                            : 'border-slate-200 bg-white hover:border-teal-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium">{right.label}</span>
                        {pairedLeftIdx >= 0 && (
                          <span className="font-mono text-xs font-bold">
                            #{pairedLeftIdx + 1}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {solved && unlockedExplanation && (
          <div
            className={`mt-4 flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm ${
              dark
                ? 'bg-teal-950/40 border-teal-700/80 text-teal-100'
                : 'bg-teal-50 border-teal-200 text-teal-950'
            }`}
          >
            <Sparkles className="w-4 h-4 mt-0.5 shrink-0 text-teal-500" aria-hidden="true" />
            <div>
              <span className="font-semibold">Explicación: </span>
              {unlockedExplanation}
            </div>
          </div>
        )}

        {/* Secondary actions row (Hint confirmation + desktop submit fallback) */}
        {!solved && (
          <div className={`mt-5 flex flex-wrap items-center justify-between gap-3 pt-4 border-t ${dark ? 'border-slate-700/80' : 'border-slate-200/70'}`}>
            <div>
              {nextHint ? (
                confirmingHint ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`text-xs font-medium ${dark ? 'text-amber-200' : 'text-amber-800'}`}>
                      Descuenta {formatDurationLabel(nextHint.penaltySec)} del temporizador
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmingHint(false);
                        onRequestHint();
                      }}
                      className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 text-xs font-semibold text-white hover:bg-amber-700 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      Ver pista
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingHint(false)}
                      className={`min-h-[44px] rounded-xl border px-3 text-xs font-medium cursor-pointer ${
                        dark
                          ? 'border-slate-600 text-slate-200 hover:bg-slate-700'
                          : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingHint(true)}
                    className={`min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition cursor-pointer ${
                      dark
                        ? 'border-amber-700/80 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50'
                        : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                    }`}
                  >
                    <Lightbulb className="w-4 h-4 text-amber-500" aria-hidden="true" />
                    Pedir pista ({formatPenaltyLabel(nextHint.penaltySec)})
                  </button>
                )
              ) : (
                <span className={`text-xs ${faintCls}`}>
                  {lock.hints.length === 0
                    ? 'Sin pistas en este candado'
                    : 'Todas las pistas desbloqueadas'}
                </span>
              )}
            </div>

            <div className="hidden sm:flex items-center gap-3">
              {attempts > 0 && (
                <span className={`text-xs font-mono tabular-nums ${faintCls}`}>
                  {pluralizeEs(attempts, 'intento', 'intentos')}
                </span>
              )}
              <button
                type="submit"
                disabled={submitting || !buildCurrentSubmission()}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition"
              >
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                {submitting ? 'Comprobando...' : 'Abrir candado'}
              </button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
