import { useEffect, useMemo, useRef, useState } from 'react';
import { Timer, VolumeX, Zap } from 'lucide-react';
import type { ActiveSilencePenalty } from '../../rol/silenceGames';
import { playRpgSound } from '../../rol/soundEngine';

interface SilencePenaltyGameProps {
  penalty: ActiveSilencePenalty;
  onComplete: (passed: boolean) => void;
  overlay?: boolean;
}

const COLOR_OPTIONS = [
  { id: 'rojo', label: 'ROJO', hex: '#DC2626' },
  { id: 'azul', label: 'AZUL', hex: '#2563EB' },
  { id: 'verde', label: 'VERDE', hex: '#059669' },
  { id: 'morado', label: 'MORADO', hex: '#7C3AED' },
] as const;

const ODD_PAIRS: Array<[string, string]> = [
  ['●', '◉'],
  ['▲', '△'],
  ['★', '☆'],
  ['◆', '◇'],
  ['■', '□'],
];

function shuffle<T>(arr: readonly T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function makeDotPos() {
  return {
    leftPct: 12 + Math.floor(Math.random() * 72),
    topPct: 16 + Math.floor(Math.random() * 64),
  };
}

function makeColorRound() {
  const target = COLOR_OPTIONS[Math.floor(Math.random() * COLOR_OPTIONS.length)];
  const inks = shuffle(COLOR_OPTIONS);
  const words = shuffle(COLOR_OPTIONS);
  return {
    target,
    cards: words.map((w, i) => ({
      word: w.label,
      ink: inks[i],
      isCorrect: inks[i].id === target.id,
    })),
  };
}

function makeOddRound() {
  const [normal, odd] = ODD_PAIRS[Math.floor(Math.random() * ODD_PAIRS.length)];
  const oddIndex = Math.floor(Math.random() * 9);
  return { normal, odd, oddIndex };
}

export function SilencePenaltyGame({
  penalty,
  onComplete,
  overlay = false,
}: SilencePenaltyGameProps) {
  const completedRef = useRef(false);
  const [remainingMs, setRemainingMs] = useState(() =>
    Math.max(0, penalty.expiresAt - Date.now()),
  );

  // Game-specific states
  const [dotHits, setDotHits] = useState(0);
  const [dotPos, setDotPos] = useState(makeDotPos);

  const shuffledNumbers = useMemo(() => shuffle([1, 2, 3, 4, 5, 6]), [penalty.id]);
  const [nextNum, setNextNum] = useState(1);
  const [wrongFlash, setWrongFlash] = useState(false);

  const [colorRoundIdx, setColorRoundIdx] = useState(0);
  const [colorRound, setColorRound] = useState(makeColorRound);

  const [oddRoundIdx, setOddRoundIdx] = useState(0);
  const [oddRound, setOddRound] = useState(makeOddRound);

  const [taps, setTaps] = useState(0);

  const finish = (passed: boolean) => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete(passed);
  };

  useEffect(() => {
    completedRef.current = false;
    setRemainingMs(Math.max(0, penalty.expiresAt - Date.now()));
    const interval = window.setInterval(() => {
      const left = Math.max(0, penalty.expiresAt - Date.now());
      setRemainingMs(left);
      if (left <= 0 && !completedRef.current) {
        completedRef.current = true;
        onComplete(false);
      }
    }, 100);
    return () => window.clearInterval(interval);
  }, [penalty.id, penalty.expiresAt, onComplete]);

  const flashError = () => {
    playRpgSound('challenge_fail');
    setWrongFlash(true);
    window.setTimeout(() => setWrongFlash(false), 220);
  };

  const remainingSec = (remainingMs / 1000).toFixed(1);
  const pct = Math.max(
    0,
    Math.min(100, (remainingMs / Math.max(1, penalty.durationSec * 1000)) * 100),
  );

  const inner = (
    <div
      data-testid={`silence-game-${penalty.studentId}`}
      data-game-kind={penalty.kind}
      className={`rounded-xl border-2 border-[#DC2626] bg-white overflow-hidden shadow-md ${
        wrongFlash ? 'ring-2 ring-[#EF4444]' : ''
      } ${overlay ? 'w-full max-w-md shadow-2xl' : 'w-full'}`}
    >
      {/* Header */}
      <div className="bg-[#FEF2F2] border-b border-[#FECACA] px-3 py-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#991B1B]">
            <VolumeX className="w-3.5 h-3.5 shrink-0" />
            ¡Sanción por hablar! · {penalty.title}
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-mono font-bold tabular-nums text-[#DC2626]">
            <Timer className="w-3.5 h-3.5" />
            {remainingSec} s
          </span>
        </div>
        <div className="h-1.5 w-full bg-[#FECACA] rounded-full overflow-hidden">
          <div
            className="h-full bg-[#DC2626] transition-all duration-100"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px] text-[#7F1D1D]">
          <span>{penalty.instruction}</span>
          <span className="font-mono font-bold shrink-0">-{penalty.hpPenalty} PV si fallas</span>
        </div>
      </div>

      {/* Play area */}
      <div className="p-3 bg-[#FFFDFD]">
        {penalty.kind === 'reflex_dots' && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-mono text-[#475569] text-center">
              Puntos atrapados: <strong>{dotHits}/5</strong>
            </div>
            <div className="relative h-32 rounded-xl bg-[#F1F5F9] border border-[#CBD5E1] overflow-hidden">
              <button
                type="button"
                aria-label={`Atrapar punto ${dotHits + 1}`}
                onClick={() => {
                  const next = dotHits + 1;
                  if (next >= 5) {
                    setDotHits(5);
                    finish(true);
                  } else {
                    playRpgSound('silence_hit');
                    setDotHits(next);
                    setDotPos(makeDotPos());
                  }
                }}
                style={{ left: `${dotPos.leftPct}%`, top: `${dotPos.topPct}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-[#EA580C] hover:bg-[#C2410C] border-2 border-white shadow-md flex items-center justify-center text-white text-xs font-bold cursor-pointer active:scale-90 transition-transform"
              >
                {dotHits + 1}
              </button>
            </div>
          </div>
        )}

        {penalty.kind === 'number_order' && (
          <div className="space-y-2">
            <div className="text-[11px] font-mono text-[#475569] text-center">
              Siguiente número: <strong className="text-[#0F172A]">{nextNum}</strong> de 6
            </div>
            <div className="grid grid-cols-3 gap-2">
              {shuffledNumbers.map((num) => {
                const done = num < nextNum;
                return (
                  <button
                    key={num}
                    type="button"
                    disabled={done}
                    onClick={() => {
                      if (num === nextNum) {
                        if (num === 6) finish(true);
                        else {
                          playRpgSound('silence_hit');
                          setNextNum(num + 1);
                        }
                      } else {
                        flashError();
                        setNextNum(1);
                      }
                    }}
                    className={`h-11 rounded-xl font-mono text-base font-bold border transition-colors ${
                      done
                        ? 'bg-[#ECFDF5] border-[#6EE7B7] text-[#059669] cursor-default'
                        : 'bg-white border-[#CBD5E1] hover:border-[#0284C7] hover:bg-[#EFF6FF] text-[#0F172A] cursor-pointer'
                    }`}
                  >
                    {num}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {penalty.kind === 'color_match' && (
          <div className="space-y-2.5">
            <div className="text-center text-xs text-[#334155]">
              Ronda {colorRoundIdx + 1}/3 · Pulsa la palabra pintada de{' '}
              <strong style={{ color: colorRound.target.hex }}>
                {colorRound.target.label}
              </strong>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {colorRound.cards.map((card, i) => (
                <button
                  key={`${colorRoundIdx}-${i}`}
                  type="button"
                  onClick={() => {
                    if (card.isCorrect) {
                      if (colorRoundIdx + 1 >= 3) {
                        finish(true);
                      } else {
                        playRpgSound('silence_hit');
                        setColorRoundIdx((r) => r + 1);
                        setColorRound(makeColorRound());
                      }
                    } else {
                      flashError();
                      setColorRound(makeColorRound());
                    }
                  }}
                  style={{ color: card.ink.hex }}
                  className="h-11 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] font-extrabold text-sm tracking-wide cursor-pointer"
                >
                  {card.word}
                </button>
              ))}
            </div>
          </div>
        )}

        {penalty.kind === 'odd_one_out' && (
          <div className="space-y-2">
            <div className="text-center text-[11px] font-mono text-[#475569]">
              Ronda {oddRoundIdx + 1}/2 · Encuentra el símbolo distinto
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {Array.from({ length: 9 }, (_, i) => {
                const isOdd = i === oddRound.oddIndex;
                return (
                  <button
                    key={`${oddRoundIdx}-${i}`}
                    type="button"
                    aria-label={isOdd ? 'Símbolo intruso' : `Símbolo ${i + 1}`}
                    onClick={() => {
                      if (isOdd) {
                        if (oddRoundIdx + 1 >= 2) {
                          finish(true);
                        } else {
                          playRpgSound('silence_hit');
                          setOddRoundIdx((r) => r + 1);
                          setOddRound(makeOddRound());
                        }
                      } else {
                        flashError();
                      }
                    }}
                    className="h-10 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#FEF3C7] text-xl text-[#0F172A] cursor-pointer"
                  >
                    {isOdd ? oddRound.odd : oddRound.normal}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {penalty.kind === 'rapid_tap' && (
          <div className="space-y-2.5 text-center">
            <div className="text-xs font-mono text-[#475569]">
              Toques: <strong>{taps}/12</strong>
            </div>
            <div className="h-2.5 w-full bg-[#E2E8F0] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#059669] transition-all duration-75"
                style={{ width: `${Math.min(100, (taps / 12) * 100)}%` }}
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const next = taps + 1;
                setTaps(next);
                if (next >= 12) finish(true);
                else playRpgSound('silence_hit');
              }}
              className="w-full min-h-[52px] rounded-xl bg-[#B45309] hover:bg-[#92400E] active:scale-[0.98] text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            >
              <Zap className="w-4 h-4" />
              ¡PULSA RÁPIDO! ({12 - taps} restantes)
            </button>
          </div>
        )}
      </div>
    </div>
  );

  if (overlay) {
    return (
      <div className="fixed inset-0 z-50 bg-[#0F172A]/60 backdrop-blur-xs flex items-center justify-center p-4">
        {inner}
      </div>
    );
  }
  return inner;
}
