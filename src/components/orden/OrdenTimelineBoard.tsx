import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Diamond,
  Eye,
  EyeOff,
  Minus,
  Plus,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  buildTimelineTicks,
  formatYearEs,
  isYearOnExactTick,
  scoreTimelineItem,
} from '../../orden/ordenLogic';
import type {
  OrdenPublicRound,
  OrdenRoundOverlay,
  OrdenSubmissionPayload,
  OrdenTimelineItem,
} from '../../orden/protocol';

function pctOnAxis(year: number, startYear: number, endYear: number): number {
  const range = Math.max(1, endYear - startYear);
  return Math.max(0, Math.min(100, ((year - startYear) / range) * 100));
}

function yearFromClientX(
  clientX: number,
  rect: DOMRect,
  startYear: number,
  endYear: number,
): number {
  const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
  return Math.round(startYear + ratio * (endYear - startYear));
}

function formatStepYearsEs(stepYears: number): string {
  if (Math.abs(stepYears - Math.round(stepYears)) < 0.01) {
    return `${Math.round(stepYears)} años`;
  }
  return `${stepYears.toFixed(1).replace('.', ',')} años`;
}

function formatTickEs(tick: number): string {
  if (Math.abs(tick - Math.round(tick)) < 0.01) {
    return formatYearEs(Math.round(tick));
  }
  const abs = Math.abs(tick).toFixed(1).replace('.', ',');
  return tick < 0 ? `${abs} a. C.` : abs;
}

function formatSignedDeltaEs(delta: number): string {
  if (delta === 0) return 'Exacto (0 años)';
  const abs = Math.abs(delta);
  const unit = abs === 1 ? 'año' : 'años';
  return delta > 0 ? `+${abs} ${unit} después` : `-${abs} ${unit} antes`;
}

/** Assigns compact vertical lanes (0..2) so close pins don't overlap horizontally. */
function computePinLanes(
  entries: { id: string; pct: number }[],
  minGapPct = 14,
): Record<string, number> {
  const sorted = [...entries].sort((a, b) => a.pct - b.pct);
  const laneLastPct: number[] = [-Infinity, -Infinity, -Infinity];
  const result: Record<string, number> = {};
  for (const entry of sorted) {
    let chosen = 0;
    for (let lane = 0; lane < laneLastPct.length; lane++) {
      if (entry.pct - laneLastPct[lane] >= minGapPct) {
        chosen = lane;
        break;
      }
      if (lane === laneLastPct.length - 1) {
        chosen = laneLastPct.indexOf(Math.min(...laneLastPct));
      }
    }
    laneLastPct[chosen] = entry.pct;
    result[entry.id] = chosen;
  }
  return result;
}

function shortPinLabel(label: string, max = 18): string {
  const clean = label.trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

interface TimelineBoardProps {
  round: Extract<OrdenPublicRound, { type: 'timeline' }>;
  placements: Record<string, number>;
  onChange: (next: Record<string, number>) => void;
  disabled?: boolean;
  projector?: boolean;
  /** Optional local toggle for showing/hiding dates (used in Practice mode). */
  onToggleDates?: () => void;
}

export function TimelineBoard({
  round,
  placements,
  onChange,
  disabled = false,
  projector = false,
  onToggleDates,
}: TimelineBoardProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const firstPending = round.items.find((i) => placements[i.id] === undefined);
    return firstPending?.id ?? round.items[0]?.id ?? null;
  });
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [hoverYear, setHoverYear] = useState<number | null>(null);

  const pendingItems = round.items.filter((i) => placements[i.id] === undefined);
  const placedItems = round.items.filter((i) => placements[i.id] !== undefined);
  const activeId =
    selectedId && round.items.some((i) => i.id === selectedId)
      ? selectedId
      : pendingItems[0]?.id ?? placedItems[0]?.id ?? null;
  const activeItem = round.items.find((i) => i.id === activeId) ?? null;
  const activeYear = activeId !== null ? placements[activeId] : undefined;

  const setItemYear = (itemId: string, year: number) => {
    if (disabled) return;
    const clamped = Math.max(round.startYear, Math.min(round.endYear, Math.round(year)));
    onChange({ ...placements, [itemId]: clamped });
  };

  const removeItem = (itemId: string) => {
    if (disabled) return;
    const next = { ...placements };
    delete next[itemId];
    onChange(next);
    setSelectedId(itemId);
  };

  const nudgeActive = (delta: number) => {
    if (!activeItem || disabled) return;
    const current =
      placements[activeItem.id] ?? Math.round((round.startYear + round.endYear) / 2);
    setItemYear(activeItem.id, current + delta);
  };

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (disabled || draggingId) return;
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect) return;
    const targetId = activeId ?? pendingItems[0]?.id ?? null;
    if (!targetId) return;
    const year = yearFromClientX(e.clientX, rect, round.startYear, round.endYear);
    setItemYear(targetId, year);
    setSelectedId(targetId);

    // If it was newly placed and there is still another unplaced item, hint next only on click
    if (placements[targetId] === undefined) {
      const remaining = round.items.filter(
        (i) => i.id !== targetId && placements[i.id] === undefined,
      );
      if (remaining.length > 0) {
        setSelectedId(remaining[0].id);
      }
    }
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect) return;
    const yr = yearFromClientX(e.clientX, rect, round.startYear, round.endYear);
    if (draggingId && !disabled) {
      setItemYear(draggingId, yr);
      setHoverYear(yr);
    } else if (!disabled) {
      setHoverYear(yr);
    }
  };

  const handlePinPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    itemId: string,
  ) => {
    if (disabled) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedId(itemId);
    setDraggingId(itemId);
  };

  const handlePinPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDraggingId(null);
  };

  const lanes = computePinLanes(
    placedItems.map((item) => ({
      id: item.id,
      pct: pctOnAxis(placements[item.id], round.startYear, round.endYear),
    })),
    15,
  );

  const manyTicks = round.ticks.length > 7;

  return (
    <div className="flex flex-col gap-4">
      {/* Metadata & optional dates toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className={`font-medium tabular-nums ${projector ? 'text-slate-300' : 'text-slate-600'}`}>
          Periodo: {formatYearEs(round.startYear)} – {formatYearEs(round.endYear)} · Tramos de{' '}
          {formatStepYearsEs(round.stepYears)} · Margen ±{round.toleranceYears}{' '}
          {round.toleranceYears === 1 ? 'año' : 'años'}
        </span>

        <div className="flex items-center gap-2">
          {onToggleDates && (
            <button
              type="button"
              onClick={onToggleDates}
              className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                projector
                  ? 'bg-slate-800 border-slate-600 text-white hover:bg-slate-700'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {round.showDates ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  Ocultar fechas
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  Mostrar fechas
                </>
              )}
            </button>
          )}
          {placedItems.length > 0 && !disabled && (
            <button
              type="button"
              onClick={() => {
                onChange({});
                setSelectedId(round.items[0]?.id ?? null);
              }}
              className={`inline-flex items-center gap-1 text-xs font-medium cursor-pointer whitespace-nowrap ${
                projector ? 'text-slate-300 hover:text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reiniciar
            </button>
          )}
        </div>
      </div>

      {/* Pending / selectable events tray */}
      <div
        className={`rounded-xl border p-3.5 ${
          projector ? 'bg-slate-800/70 border-slate-600' : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <p className={`text-xs font-semibold ${projector ? 'text-white' : 'text-slate-800'}`}>
            {pendingItems.length > 0
              ? `Elige un evento y toca la línea para situarlo (${pendingItems.length} ${
                  pendingItems.length === 1 ? 'pendiente' : 'pendientes'
                })`
              : 'Todos los eventos están situados. Puedes arrastrarlos o ajustar el año antes de enviar.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 sm:gap-2">
          {round.items.map((item, idx) => {
            const placedYr = placements[item.id];
            const isPlaced = placedYr !== undefined;
            const isActive = activeId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={disabled}
                onClick={() => setSelectedId(item.id)}
                className={`min-h-[38px] text-left rounded-xl border px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium cursor-pointer disabled:cursor-default transition-colors flex items-center gap-1.5 sm:gap-2 ${
                  isActive
                    ? projector
                      ? 'bg-indigo-600 border-indigo-300 text-white'
                      : 'bg-indigo-600 border-indigo-600 text-white'
                    : isPlaced
                      ? projector
                        ? 'bg-emerald-950/60 border-emerald-500/70 text-emerald-100 hover:border-emerald-300'
                        : 'bg-emerald-50 border-emerald-300 text-emerald-900 hover:bg-emerald-100'
                      : projector
                        ? 'bg-slate-900 border-slate-600 text-white hover:border-indigo-400'
                        : 'bg-white border-slate-200 text-slate-900 hover:border-indigo-300'
                }`}
              >
                <span
                  className={`font-mono text-[11px] font-bold tabular-nums shrink-0 opacity-80 sm:hidden`}
                >
                  {idx + 1}.
                </span>
                <span className="leading-snug">{item.label}</span>
                {isPlaced && (
                  <span
                    className={`font-mono text-[11px] font-bold tabular-nums shrink-0 ${
                      isActive
                        ? 'text-indigo-100'
                        : projector
                          ? 'text-emerald-300'
                          : 'text-emerald-700'
                    }`}
                  >
                    {formatYearEs(placedYr)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Real Interactive Timeline Track */}
      <div
        className={`rounded-2xl border p-4 sm:p-5 select-none ${
          projector ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex items-center justify-between gap-2 mb-2 text-xs">
          <span className={projector ? 'text-slate-300' : 'text-slate-600'}>
            {activeItem ? (
              <>
                Evento activo: <strong className={projector ? 'text-white' : 'text-slate-900'}>{activeItem.label}</strong>
                {activeItem.hint ? ` — ${activeItem.hint}` : ''}
              </>
            ) : (
              'Selecciona un evento arriba'
            )}
          </span>
          {hoverYear !== null && !disabled && (
            <span
              className={`font-mono font-semibold tabular-nums shrink-0 ${
                projector ? 'text-indigo-300' : 'text-indigo-700'
              }`}
            >
              {draggingId ? 'Moviendo: ' : 'Posición: '}
              {formatYearEs(hoverYear)}
            </span>
          )}
        </div>

        {/* Axis + draggable pin stage */}
        <div className="px-3 sm:px-5 pt-2 pb-1">
          <div
            ref={trackRef}
            role="group"
            aria-label={`Línea temporal de ${formatYearEs(round.startYear)} a ${formatYearEs(round.endYear)}`}
            onClick={handleTrackClick}
            onPointerMove={handleTrackPointerMove}
            onPointerLeave={() => {
              if (!draggingId) setHoverYear(null);
            }}
            onPointerUp={() => setDraggingId(null)}
            onPointerCancel={() => setDraggingId(null)}
            className={`relative h-[168px] sm:h-[176px] w-full ${
              disabled ? 'cursor-default' : 'cursor-crosshair'
            }`}
          >
            {/* Horizontal base axis line */}
            <div
              className={`absolute left-0 right-0 bottom-10 h-1 rounded-full ${
                projector ? 'bg-slate-600' : 'bg-slate-300'
              }`}
            />

            {/* Equal division ticks (<= 50 years per segment) */}
            {round.ticks.map((tick, idx) => {
              const leftPct = pctOnAxis(tick, round.startYear, round.endYear);
              const isEdge = idx === 0 || idx === round.ticks.length - 1;
              const hideMiddleLabelMobile = manyTicks && !isEdge && idx % 2 === 1;
              const labelAlign =
                idx === 0
                  ? 'left-0 translate-x-0 text-left'
                  : idx === round.ticks.length - 1
                    ? 'right-0 translate-x-0 text-right'
                    : 'left-1/2 -translate-x-1/2 text-center';
              return (
                <div
                  key={`${tick}-${idx}`}
                  className="absolute bottom-0 top-6 pointer-events-none"
                  style={{ left: `${leftPct}%` }}
                >
                  {/* Subtle vertical gridline */}
                  <div
                    className={`absolute top-0 bottom-10 -left-px w-px ${
                      projector ? 'bg-slate-800' : 'bg-slate-100'
                    }`}
                  />
                  {/* Tick mark intersecting axis */}
                  <div
                    className={`absolute bottom-[32px] -left-[1px] w-[2px] h-4 rounded-full ${
                      isEdge
                        ? projector
                          ? 'bg-slate-200'
                          : 'bg-slate-700'
                        : projector
                          ? 'bg-slate-400'
                          : 'bg-slate-400'
                    }`}
                  />
                  {/* Optional year label */}
                  {round.showDates && (
                    <span
                      className={`absolute bottom-1 whitespace-nowrap font-mono font-semibold tabular-nums ${labelAlign} ${
                        isEdge ? 'text-[11px] sm:text-xs' : 'text-[10px] sm:text-xs'
                      } ${hideMiddleLabelMobile ? 'hidden sm:inline' : ''} ${
                        projector ? 'text-slate-200' : 'text-slate-700'
                      }`}
                    >
                      {formatTickEs(tick)}
                    </span>
                  )}
                </div>
              );
            })}

            {/* Hidden dates hint */}
            {!round.showDates && (
              <div className="absolute bottom-1 inset-x-0 flex justify-center pointer-events-none">
                <span className={`text-[11px] font-medium ${projector ? 'text-slate-400' : 'text-slate-500'}`}>
                  Fechas ocultas · guíate por las marcas iguales ({round.ticks.length - 1} tramos)
                </span>
              </div>
            )}

            {/* Placed Event Pin Stems & Dots (lower layer so stems never cross pills) */}
            {placedItems.map((item) => {
              const yr = placements[item.id];
              const leftPct = pctOnAxis(yr, round.startYear, round.endYear);
              const isSelected = activeId === item.id;
              const lane = lanes[item.id] ?? 0;
              const bottomPx = 64 + lane * 36;
              return (
                <div
                  key={`stem-${item.id}`}
                  className="absolute bottom-0 pointer-events-none z-0"
                  style={{ left: `${leftPct}%` }}
                >
                  <div
                    className={`absolute -left-px bottom-[40px] w-[2px] ${
                      isSelected
                        ? projector
                          ? 'bg-indigo-400'
                          : 'bg-indigo-600'
                        : projector
                          ? 'bg-emerald-400/80'
                          : 'bg-emerald-600/80'
                    }`}
                    style={{ height: `${bottomPx - 40}px` }}
                  />
                  <div
                    className={`absolute -left-[5px] bottom-[35px] w-2.5 h-2.5 rounded-full border-2 ${
                      isSelected
                        ? projector
                          ? 'bg-indigo-400 border-slate-900'
                          : 'bg-indigo-600 border-white'
                        : projector
                          ? 'bg-emerald-400 border-slate-900'
                          : 'bg-emerald-600 border-white'
                    }`}
                  />
                </div>
              );
            })}

            {/* Interactive Draggable Pin Pills (upper layer) */}
            {placedItems.map((item) => {
              const yr = placements[item.id];
              const leftPct = pctOnAxis(yr, round.startYear, round.endYear);
              const isSelected = activeId === item.id;
              const lane = lanes[item.id] ?? 0;
              const bottomPx = 64 + lane * 36;
              const orderNum = round.items.findIndex((i) => i.id === item.id) + 1;
              // Clamp pill anchor slightly near edges so pills never clip outside the card
              const pillLeftPct = Math.max(8, Math.min(92, leftPct));

              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  aria-label={`${item.label}, año ${formatYearEs(yr)}. Usa flechas izquierda o derecha para ajustar.`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedId(item.id);
                  }}
                  onPointerDown={(e) => handlePinPointerDown(e, item.id)}
                  onPointerUp={handlePinPointerUp}
                  onPointerCancel={handlePinPointerUp}
                  onKeyDown={(e) => {
                    if (disabled) return;
                    const step = e.shiftKey ? 5 : 1;
                    if (e.key === 'ArrowLeft') {
                      e.preventDefault();
                      setItemYear(item.id, yr - step);
                    } else if (e.key === 'ArrowRight') {
                      e.preventDefault();
                      setItemYear(item.id, yr + step);
                    }
                  }}
                  style={{
                    left: `${pillLeftPct}%`,
                    bottom: `${bottomPx}px`,
                    zIndex: isSelected ? 30 : 10 + lane,
                  }}
                  className={`pointer-events-auto absolute -translate-x-1/2 rounded-lg border px-2 py-1 text-[11px] font-semibold whitespace-nowrap touch-none transition-shadow ${
                    disabled ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
                  } ${
                    isSelected
                      ? projector
                        ? 'bg-indigo-600 border-indigo-300 text-white shadow-md'
                        : 'bg-indigo-600 border-indigo-700 text-white shadow-md'
                      : projector
                        ? 'bg-slate-800 border-emerald-400 text-emerald-100 hover:border-white'
                        : 'bg-white border-emerald-400 text-slate-900 hover:border-indigo-500 shadow-sm'
                  }`}
                >
                  <span className="hidden sm:inline">{shortPinLabel(item.label, 20)}</span>
                  <span className="sm:hidden font-mono">{orderNum}.</span>
                  <span
                    className={`ml-1 sm:ml-1.5 font-mono tabular-nums ${
                      isSelected
                        ? 'text-indigo-100'
                        : projector
                          ? 'text-emerald-300'
                          : 'text-emerald-700'
                    }`}
                  >
                    {formatYearEs(yr)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Fine-tune controls (-5 / -1 / +1 / +5) for active event */}
        {!disabled && activeItem && (
          <div
            className={`mt-2 pt-3 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
              projector ? 'border-slate-700' : 'border-slate-100'
            }`}
          >
            <div className="min-w-0">
              <p className={`text-xs font-semibold truncate ${projector ? 'text-white' : 'text-slate-800'}`}>
                {activeItem.label}
              </p>
              <p className={`text-xs font-mono tabular-nums ${projector ? 'text-slate-300' : 'text-slate-500'}`}>
                {activeYear !== undefined
                  ? `Colocado en ${formatYearEs(activeYear)}`
                  : 'Sin colocar: toca la línea o usa los botones'}
              </p>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => nudgeActive(-5)}
                aria-label="Restar 5 años"
                className={`min-w-[44px] min-h-[44px] sm:min-h-[38px] sm:min-w-[42px] rounded-lg border px-2 text-xs font-bold font-mono tabular-nums cursor-pointer transition-colors ${
                  projector
                    ? 'bg-slate-800 border-slate-600 text-white hover:bg-slate-700'
                    : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                }`}
              >
                -5
              </button>
              <button
                type="button"
                onClick={() => nudgeActive(-1)}
                aria-label="Restar 1 año"
                className={`min-w-[44px] min-h-[44px] sm:min-h-[38px] sm:min-w-[42px] rounded-lg border px-2 text-xs font-bold font-mono tabular-nums inline-flex items-center justify-center cursor-pointer transition-colors ${
                  projector
                    ? 'bg-slate-800 border-slate-600 text-white hover:bg-slate-700'
                    : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                }`}
              >
                <Minus className="w-3.5 h-3.5" />
                1
              </button>
              <button
                type="button"
                onClick={() => nudgeActive(1)}
                aria-label="Sumar 1 año"
                className={`min-w-[44px] min-h-[44px] sm:min-h-[38px] sm:min-w-[42px] rounded-lg border px-2 text-xs font-bold font-mono tabular-nums inline-flex items-center justify-center cursor-pointer transition-colors ${
                  projector
                    ? 'bg-slate-800 border-slate-600 text-white hover:bg-slate-700'
                    : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                1
              </button>
              <button
                type="button"
                onClick={() => nudgeActive(5)}
                aria-label="Sumar 5 años"
                className={`min-w-[44px] min-h-[44px] sm:min-h-[38px] sm:min-w-[42px] rounded-lg border px-2 text-xs font-bold font-mono tabular-nums cursor-pointer transition-colors ${
                  projector
                    ? 'bg-slate-800 border-slate-600 text-white hover:bg-slate-700'
                    : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                }`}
              >
                +5
              </button>

              {activeYear !== undefined && (
                <button
                  type="button"
                  onClick={() => removeItem(activeItem.id)}
                  aria-label={`Quitar ${activeItem.label} de la línea`}
                  className={`min-w-[44px] min-h-[44px] sm:min-h-[38px] sm:min-w-[38px] rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                    projector
                      ? 'bg-slate-800 border-slate-600 text-rose-300 hover:bg-rose-950/60'
                      : 'bg-white border-slate-300 text-slate-500 hover:text-rose-600 hover:bg-rose-50'
                  }`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {round.showDates && (
        <p className={`text-[11px] leading-relaxed ${projector ? 'text-slate-400' : 'text-slate-500'}`}>
          Margen de exactitud: ±{round.toleranceYears}{' '}
          {round.toleranceYears === 1 ? 'año' : 'años'}. Si un evento coincide exactamente con una marca visible de la línea, debe situarse en ese año exacto (sin margen).
        </p>
      )}
    </div>
  );
}

interface TimelinePreviewProps {
  startYear: number;
  endYear: number;
  showDates: boolean;
  toleranceYears: number;
  items?: { id: string; label: string }[];
  /** When provided (in Editor), displays actual event pins and highlights exact ticks. */
  actualItems?: OrdenTimelineItem[];
  projector?: boolean;
}

export function TimelinePreview({
  startYear,
  endYear,
  showDates,
  toleranceYears,
  items,
  actualItems,
  projector = false,
}: TimelinePreviewProps) {
  const { ticks, stepYears, segments } = buildTimelineTicks(startYear, endYear);
  const exactTickEvents =
    actualItems && showDates
      ? actualItems.filter((ev) => isYearOnExactTick(ev.year, ticks))
      : [];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className={`font-medium tabular-nums ${projector ? 'text-slate-300' : 'text-slate-600'}`}>
          {segments} {segments === 1 ? 'tramo' : 'tramos'} iguales de{' '}
          <strong className={projector ? 'text-white' : 'text-slate-900'}>
            {formatStepYearsEs(stepYears)}
          </strong>{' '}
          · Margen ±{toleranceYears} {toleranceYears === 1 ? 'año' : 'años'}
        </span>
        <span
          className={`font-semibold ${
            showDates
              ? projector
                ? 'text-emerald-300'
                : 'text-emerald-700'
              : projector
                ? 'text-amber-300'
                : 'text-amber-700'
          }`}
        >
          {showDates ? 'Fechas visibles' : 'Fechas ocultas'}
        </span>
      </div>

      <div
        className={`rounded-xl border px-5 py-4 ${
          projector ? 'bg-slate-800/80 border-slate-600' : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className={`relative w-full ${actualItems ? 'h-20' : 'h-12'}`}>
          {/* Axis line */}
          <div
            className={`absolute left-0 right-0 bottom-7 h-1 rounded-full ${
              projector ? 'bg-slate-500' : 'bg-slate-300'
            }`}
          />

          {/* Equal ticks */}
          {ticks.map((tick, idx) => {
            const leftPct = pctOnAxis(tick, startYear, endYear);
            const isEdge = idx === 0 || idx === ticks.length - 1;
            const labelAlign =
              idx === 0
                ? 'left-0 translate-x-0'
                : idx === ticks.length - 1
                  ? 'right-0 translate-x-0'
                  : 'left-1/2 -translate-x-1/2';
            return (
              <div
                key={`${tick}-${idx}`}
                className="absolute bottom-0 top-0"
                style={{ left: `${leftPct}%` }}
              >
                <div
                  className={`absolute bottom-[20px] -left-px w-[2px] h-4 rounded-full ${
                    isEdge
                      ? projector
                        ? 'bg-white'
                        : 'bg-slate-800'
                      : projector
                        ? 'bg-slate-300'
                        : 'bg-slate-500'
                  }`}
                />
                {showDates && (
                  <span
                    className={`absolute bottom-0 whitespace-nowrap font-mono text-[11px] font-semibold tabular-nums ${labelAlign} ${
                      projector ? 'text-slate-200' : 'text-slate-700'
                    }`}
                  >
                    {formatTickEs(tick)}
                  </span>
                )}
              </div>
            );
          })}

          {/* Actual events preview (Editor only) */}
          {actualItems &&
            actualItems.map((ev) => {
              const leftPct = pctOnAxis(ev.year, startYear, endYear);
              const onExact = showDates && isYearOnExactTick(ev.year, ticks);
              return (
                <div
                  key={ev.id}
                  title={`${ev.label} (${formatYearEs(ev.year)})${onExact ? ' · Marca exacta (sin margen)' : ''}`}
                  className="absolute bottom-[36px] -translate-x-1/2 flex flex-col items-center"
                  style={{ left: `${leftPct}%` }}
                >
                  <span
                    className={`w-3 h-3 rounded-full border-2 ${
                      onExact
                        ? 'bg-amber-500 border-amber-900 rotate-45 rounded-[2px]'
                        : 'bg-indigo-600 border-white'
                    }`}
                  />
                  <span className="mt-0.5 text-[10px] font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {formatYearEs(ev.year)}
                  </span>
                </div>
              );
            })}
        </div>
      </div>

      {exactTickEvents.length > 0 && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <span>
            Coinciden con una marca visible (se evaluarán sin margen de error):{' '}
            <strong>
              {exactTickEvents.map((e) => `${e.label} (${formatYearEs(e.year)})`).join(', ')}
            </strong>
          </span>
        </p>
      )}

      {items && items.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {items.map((item) => (
            <div
              key={item.id}
              className={`rounded-xl border px-3.5 py-2.5 text-sm font-medium ${
                projector
                  ? 'bg-slate-800 border-slate-600 text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-900'
              }`}
            >
              {item.label}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface TimelineOverlayChartProps {
  overlay: Extract<OrdenRoundOverlay, { type: 'timeline' }>;
  projector?: boolean;
}

export function TimelineOverlayChart({ overlay, projector = false }: TimelineOverlayChartProps) {
  const range = Math.max(1, overlay.endYear - overlay.startYear);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className={`tabular-nums ${projector ? 'text-slate-300' : 'text-slate-600'}`}>
          Escala real: {formatYearEs(overlay.startYear)} – {formatYearEs(overlay.endYear)} (tramos de{' '}
          {formatStepYearsEs(overlay.stepYears)}) · Margen base ±{overlay.toleranceYears}{' '}
          {overlay.toleranceYears === 1 ? 'año' : 'años'} ·{' '}
          {overlay.showDates ? 'Fechas visibles' : 'Fechas ocultas'}
        </span>
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
            Año real
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 inline-block" />
            Equipos
          </span>
          <span className="inline-flex items-center gap-1">
            <Diamond className={`w-3 h-3 ${projector ? 'text-amber-300' : 'text-amber-600'}`} />
            Media clase
          </span>
        </div>
      </div>

      <ul className="flex flex-col gap-3">
        {overlay.rows.map((row) => {
          const actualPct = pctOnAxis(row.actualYear, overlay.startYear, overlay.endYear);
          const tolLeftPct = pctOnAxis(
            row.actualYear - row.effectiveTolerance,
            overlay.startYear,
            overlay.endYear,
          );
          const tolWidthPct = Math.max(
            0,
            pctOnAxis(row.actualYear + row.effectiveTolerance, overlay.startYear, overlay.endYear) -
              tolLeftPct,
          );
          const avgPct =
            row.avgSubmittedYear !== null
              ? pctOnAxis(row.avgSubmittedYear, overlay.startYear, overlay.endYear)
              : null;

          const scoreTone =
            row.avgScore >= 75
              ? projector
                ? 'text-emerald-300'
                : 'text-emerald-700'
              : row.avgScore >= 45
                ? projector
                  ? 'text-amber-300'
                  : 'text-amber-700'
                : projector
                  ? 'text-rose-300'
                  : 'text-rose-700';

          return (
            <li
              key={row.itemId}
              className={`rounded-xl border p-3.5 flex flex-col gap-2.5 ${
                projector
                  ? 'bg-slate-800/80 border-slate-600 text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-900'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="font-semibold text-sm">{row.label}</span>
                  <span
                    className={`font-mono text-xs font-bold tabular-nums ${
                      projector ? 'text-emerald-300' : 'text-emerald-700'
                    }`}
                  >
                    {formatYearEs(row.actualYear)}
                  </span>
                  {row.onExactTick && (
                    <span
                      className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                        projector ? 'text-amber-300' : 'text-amber-800'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Marca exacta · sin margen
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 text-xs tabular-nums shrink-0">
                  {row.avgSubmittedYear !== null && (
                    <span className={projector ? 'text-slate-300' : 'text-slate-600'}>
                      Media: <strong>{formatYearEs(row.avgSubmittedYear)}</strong> (desvío{' '}
                      {row.avgAbsError} {row.avgAbsError === 1 ? 'año' : 'años'})
                    </span>
                  )}
                  <span className={`font-bold text-sm ${scoreTone}`}>{row.avgScore} %</span>
                </div>
              </div>

              {/* Per-event mini axis */}
              <div className="px-2">
                <div className="relative h-8 w-full">
                  {/* Track */}
                  <div
                    className={`absolute left-0 right-0 top-1/2 -translate-y-1/2 h-1.5 rounded-full ${
                      projector ? 'bg-slate-700' : 'bg-slate-200'
                    }`}
                  />

                  {/* Tolerance band */}
                  {row.effectiveTolerance > 0 && (
                    <div
                      className={`absolute top-1/2 -translate-y-1/2 h-5 rounded ${
                        projector
                          ? 'bg-emerald-500/25 border border-emerald-400/50'
                          : 'bg-emerald-100 border border-emerald-300'
                      }`}
                      style={{ left: `${tolLeftPct}%`, width: `${Math.max(1.2, tolWidthPct)}%` }}
                      title={`Margen aceptado: ±${row.effectiveTolerance} años`}
                    />
                  )}

                  {/* Equal ticks */}
                  {overlay.ticks.map((tick, idx) => {
                    const leftPct = pctOnAxis(tick, overlay.startYear, overlay.endYear);
                    return (
                      <div
                        key={`${tick}-${idx}`}
                        className={`absolute top-1/2 -translate-y-1/2 w-px h-3.5 pointer-events-none ${
                          projector ? 'bg-slate-500' : 'bg-slate-400'
                        }`}
                        style={{ left: `${leftPct}%` }}
                      />
                    );
                  })}

                  {/* Team submitted dots */}
                  {row.submittedYears.map((sy, idx) => {
                    const leftPct = pctOnAxis(sy, overlay.startYear, overlay.endYear);
                    return (
                      <span
                        key={`${sy}-${idx}`}
                        title={`Equipo ${idx + 1}: ${formatYearEs(sy)}`}
                        className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full border ${
                          projector
                            ? 'bg-indigo-400 border-slate-900'
                            : 'bg-indigo-500 border-white'
                        }`}
                        style={{ left: `${leftPct}%` }}
                      />
                    );
                  })}

                  {/* Actual year marker */}
                  <span
                    title={`Fecha exacta: ${formatYearEs(row.actualYear)}`}
                    className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 border-2 z-10 ${
                      row.onExactTick ? 'rotate-45 rounded-[2px]' : 'rounded-full'
                    } ${
                      projector
                        ? 'bg-emerald-400 border-slate-900'
                        : 'bg-emerald-600 border-white'
                    }`}
                    style={{ left: `${actualPct}%` }}
                  />

                  {/* Class mean marker */}
                  {avgPct !== null && (
                    <span
                      title={`Media de la clase: ${formatYearEs(row.avgSubmittedYear ?? 0)}`}
                      className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rotate-45 border-2 z-20 ${
                        projector
                          ? 'bg-amber-400 border-slate-900'
                          : 'bg-amber-500 border-white'
                      }`}
                      style={{ left: `${avgPct}%` }}
                    />
                  )}
                </div>

                {/* Tick labels positioned directly under each tick */}
                <div className="relative h-4 mt-0.5 text-[10px] font-mono tabular-nums opacity-75">
                  {overlay.ticks.map((tick, idx) => {
                    const leftPct = pctOnAxis(tick, overlay.startYear, overlay.endYear);
                    const isEdge = idx === 0 || idx === overlay.ticks.length - 1;
                    if (!overlay.showDates && !isEdge) return null;
                    const align =
                      idx === 0
                        ? 'left-0 translate-x-0'
                        : idx === overlay.ticks.length - 1
                          ? 'right-0 translate-x-0'
                          : '-translate-x-1/2 hidden sm:inline';
                    return (
                      <span
                        key={`lbl-${tick}-${idx}`}
                        className={`absolute top-0 whitespace-nowrap ${align}`}
                        style={isEdge ? undefined : { left: `${leftPct}%` }}
                      >
                        {range > 0 ? formatTickEs(tick) : formatYearEs(tick)}
                      </span>
                    );
                  })}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

interface TimelineDebriefComparisonProps {
  overlay: Extract<OrdenRoundOverlay, { type: 'timeline' }>;
  submission: OrdenSubmissionPayload | null;
}

export function TimelineDebriefComparison({
  overlay,
  submission,
}: TimelineDebriefComparisonProps) {
  const placements = submission?.type === 'timeline' ? submission.placements : {};
  const pseudoRound = {
    id: 'debrief',
    type: 'timeline' as const,
    title: '',
    prompt: '',
    subject: '',
    startYear: overlay.startYear,
    endYear: overlay.endYear,
    showDates: overlay.showDates,
    toleranceYears: overlay.toleranceYears,
    items: [],
  };

  return (
    <ul className="flex flex-col gap-2">
      {overlay.rows.map((row) => {
        const subYear = placements[row.itemId];
        const hasSub = typeof subYear === 'number' && Number.isFinite(subYear);
        const detail = hasSub
          ? scoreTimelineItem(
              pseudoRound,
              row.actualYear,
              subYear,
              overlay.ticks,
              overlay.stepYears,
              overlay.showDates,
            )
          : null;

        const status =
          detail?.withinMargin
            ? 'exact'
            : detail && detail.score >= 60
              ? 'close'
              : 'miss';

        const cardTone =
          status === 'exact'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
            : status === 'close'
              ? 'bg-amber-50 border-amber-200 text-amber-950'
              : 'bg-rose-50 border-rose-200 text-rose-950';

        return (
          <li key={row.itemId} className={`rounded-xl border p-3 flex items-start justify-between gap-3 ${cardTone}`}>
            <div className="min-w-0">
              <p className="text-sm font-semibold">
                {row.label} ·{' '}
                <span className="font-mono tabular-nums">{formatYearEs(row.actualYear)}</span>
              </p>
              <p className="text-xs mt-0.5 tabular-nums">
                {detail ? (
                  <>
                    Tu fecha: <strong>{formatYearEs(detail.submittedYear)}</strong> ·{' '}
                    {formatSignedDeltaEs(detail.signedError)}
                  </>
                ) : (
                  'Sin respuesta enviada'
                )}
              </p>
              <p className="text-[11px] opacity-80 mt-0.5">
                {row.onExactTick
                  ? 'Marca exacta en la línea: sin margen de error.'
                  : `Margen aceptado: ±${row.effectiveTolerance} ${row.effectiveTolerance === 1 ? 'año' : 'años'}.`}
              </p>
            </div>

            <div className="flex flex-col items-end shrink-0 tabular-nums">
              <span className="inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap">
                {status === 'exact' ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Exacto
                  </>
                ) : status === 'close' ? (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    Cerca
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4 text-rose-600" />
                    Revisar
                  </>
                )}
              </span>
              <span className="text-xs font-bold font-mono mt-0.5">
                {detail?.score ?? 0} %
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
