import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { formatTimerLabel, type SessionTimerSnapshot } from '../../rol/sessionExtras';
import { playRpgSound } from '../../rol/soundEngine';

interface SessionTimerBadgeProps {
  timer: SessionTimerSnapshot;
  compact?: boolean;
  warnAtSeconds?: number;
}

export function SessionTimerBadge({
  timer,
  compact = false,
  warnAtSeconds = 60,
}: SessionTimerBadgeProps) {
  const [displaySec, setDisplaySec] = useState<number | null>(timer.remainingSeconds);
  const [warned, setWarned] = useState(false);

  useEffect(() => {
    setDisplaySec(timer.remainingSeconds);
    if (timer.remainingSeconds !== null && timer.remainingSeconds > warnAtSeconds) {
      setWarned(false);
    }
    if (!timer.isRunning || timer.remainingSeconds === null) return;

    const anchorAt = Date.now();
    const anchorRem = timer.remainingSeconds;
    const id = window.setInterval(() => {
      const elapsed = (Date.now() - anchorAt) / 1000;
      const next = Math.max(0, Math.ceil(anchorRem - elapsed));
      setDisplaySec(next);
    }, 250);
    return () => window.clearInterval(id);
  }, [timer.remainingSeconds, timer.isRunning, warnAtSeconds]);

  useEffect(() => {
    if (
      timer.isRunning &&
      displaySec !== null &&
      displaySec > 0 &&
      displaySec <= warnAtSeconds &&
      !warned
    ) {
      setWarned(true);
      playRpgSound('teacher_alert');
    }
  }, [displaySec, timer.isRunning, warnAtSeconds, warned]);

  if (timer.durationSeconds === null || displaySec === null) return null;

  const isLow = displaySec <= warnAtSeconds;

  return (
    <span
      data-testid="session-timer-badge"
      aria-label={`Tiempo restante ${formatTimerLabel(displaySec)}`}
      className={`inline-flex items-center gap-1 rounded-lg border font-mono font-bold tabular-nums whitespace-nowrap shrink-0 ${
        compact ? 'min-h-[30px] px-2 text-xs' : 'min-h-[36px] px-2.5 text-xs'
      } ${
        isLow
          ? 'bg-[#FEF2F2] border-[#FCA5A5] text-[#DC2626]'
          : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
      }`}
    >
      <Clock className="w-3.5 h-3.5 shrink-0" />
      <span>{formatTimerLabel(displaySec)}</span>
    </span>
  );
}
