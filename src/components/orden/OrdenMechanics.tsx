import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  GripVertical,
  Link2,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import type {
  OrdenPublicRound,
  OrdenRoundOverlay,
  OrdenSubmissionPayload,
} from '../../orden/protocol';
import { TimelineDebriefComparison } from './OrdenTimelineBoard';

export function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface OrderBoardProps {
  round: Extract<OrdenPublicRound, { type: 'order' }>;
  orderedIds: string[];
  onChange: (nextIds: string[]) => void;
  disabled?: boolean;
  projector?: boolean;
}

export function OrderBoard({
  round,
  orderedIds,
  onChange,
  disabled = false,
  projector = false,
}: OrderBoardProps) {
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  const itemMap = new Map(round.items.map((item) => [item.id, item]));

  const move = (from: number, to: number) => {
    if (disabled || from === to || to < 0 || to >= orderedIds.length) return;
    const next = [...orderedIds];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-3">
      {(round.axisLeft || round.axisRight) && (
        <div
          className={`flex items-center justify-between text-xs font-medium px-1 ${
            projector ? 'text-slate-300' : 'text-slate-500'
          }`}
        >
          <span>1 · {round.axisLeft || 'Inicio'}</span>
          <span aria-hidden="true" className="flex-1 mx-3 border-b border-dashed border-current opacity-30" />
          <span>{orderedIds.length} · {round.axisRight || 'Final'}</span>
        </div>
      )}

      <ol className="flex flex-col gap-2.5" aria-label="Lista de tarjetas para ordenar">
        {orderedIds.map((id, idx) => {
          const item = itemMap.get(id);
          if (!item) return null;
          const isOver = overIdx === idx && dragIdx !== null && dragIdx !== idx;
          return (
            <li
              key={id}
              draggable={!disabled}
              onDragStart={() => setDragIdx(idx)}
              onDragOver={(e) => {
                if (disabled) return;
                e.preventDefault();
                setOverIdx(idx);
              }}
              onDragLeave={() => setOverIdx(null)}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIdx !== null) move(dragIdx, idx);
                setDragIdx(null);
                setOverIdx(null);
              }}
              onDragEnd={() => {
                setDragIdx(null);
                setOverIdx(null);
              }}
              className={`flex items-center gap-3 rounded-xl border p-3 transition-colors ${
                projector
                  ? isOver
                    ? 'bg-indigo-950 border-indigo-400 text-white'
                    : 'bg-slate-800 border-slate-600 text-white'
                  : isOver
                    ? 'bg-indigo-50 border-indigo-500 text-slate-900'
                    : 'bg-white border-slate-200 text-slate-900'
              } ${disabled ? 'opacity-80' : 'cursor-grab active:cursor-grabbing'}`}
            >
              <span
                className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-semibold tabular-nums shrink-0 ${
                  projector ? 'bg-indigo-500 text-white' : 'bg-indigo-50 text-indigo-700'
                }`}
              >
                {idx + 1}
              </span>

              {!disabled && (
                <GripVertical
                  aria-hidden="true"
                  className={`w-4 h-4 shrink-0 hidden sm:block ${
                    projector ? 'text-slate-400' : 'text-slate-400'
                  }`}
                />
              )}

              <div className="flex-1 min-w-0">
                <p className={`font-medium leading-snug ${projector ? 'text-base' : 'text-sm sm:text-base'}`}>
                  {item.label}
                </p>
                {item.hint && (
                  <p className={`text-xs mt-0.5 ${projector ? 'text-slate-300' : 'text-slate-500'}`}>
                    {item.hint}
                  </p>
                )}
              </div>

              {!disabled && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => move(idx, idx - 1)}
                    disabled={idx === 0}
                    aria-label={`Subir ${item.label}`}
                    className={`min-w-[40px] min-h-[40px] sm:min-w-[36px] sm:min-h-[36px] rounded-lg border flex items-center justify-center transition-colors disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed ${
                      projector
                        ? 'border-slate-600 bg-slate-700 hover:bg-slate-600 text-white'
                        : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => move(idx, idx + 1)}
                    disabled={idx === orderedIds.length - 1}
                    aria-label={`Bajar ${item.label}`}
                    className={`min-w-[40px] min-h-[40px] sm:min-w-[36px] sm:min-h-[36px] rounded-lg border flex items-center justify-center transition-colors disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed ${
                      projector
                        ? 'border-slate-600 bg-slate-700 hover:bg-slate-600 text-white'
                        : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

interface ClassifyBoardProps {
  round: Extract<OrdenPublicRound, { type: 'classify' }>;
  assignments: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  disabled?: boolean;
  projector?: boolean;
}

export function ClassifyBoard({
  round,
  assignments,
  onChange,
  disabled = false,
  projector = false,
}: ClassifyBoardProps) {
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [dragItemId, setDragItemId] = useState<string | null>(null);

  const assign = (itemId: string, catId: string) => {
    if (disabled) return;
    onChange({ ...assignments, [itemId]: catId });
    setSelectedItemId(null);
    setDragItemId(null);
  };

  const unassign = (itemId: string) => {
    if (disabled) return;
    const next = { ...assignments };
    delete next[itemId];
    onChange(next);
  };

  const pendingItems = round.items.filter((i) => !assignments[i.id]);

  return (
    <div className="flex flex-col gap-5">
      {/* Tray of unassigned cards */}
      <div
        className={`rounded-xl border p-4 ${
          projector ? 'bg-slate-800/70 border-slate-600' : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <p className={`text-sm font-semibold ${projector ? 'text-white' : 'text-slate-800'}`}>
            Tarjetas pendientes ({pendingItems.length})
          </p>
          {Object.keys(assignments).length > 0 && !disabled && (
            <button
              type="button"
              onClick={() => onChange({})}
              className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
                projector ? 'text-slate-300 hover:text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reiniciar
            </button>
          )}
        </div>

        {pendingItems.length === 0 ? (
          <p className={`text-sm ${projector ? 'text-emerald-300' : 'text-emerald-700'}`}>
            Todas las tarjetas están clasificadas. Puedes revisar o enviar tu respuesta.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {pendingItems.map((item) => {
              const isSelected = selectedItemId === item.id;
              return (
                <div
                  key={item.id}
                  draggable={!disabled}
                  onDragStart={() => setDragItemId(item.id)}
                  onDragEnd={() => setDragItemId(null)}
                  className={`rounded-xl border p-3 flex flex-col gap-2.5 transition-colors ${
                    projector
                      ? isSelected
                        ? 'bg-indigo-950 border-indigo-400 text-white'
                        : 'bg-slate-900 border-slate-600 text-white'
                      : isSelected
                        ? 'bg-indigo-50 border-indigo-500 text-slate-900'
                        : 'bg-white border-slate-200 text-slate-900'
                  }`}
                >
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => setSelectedItemId(isSelected ? null : item.id)}
                    className="text-left w-full cursor-pointer disabled:cursor-default"
                  >
                    <p className="font-medium text-sm sm:text-base leading-snug">{item.label}</p>
                    {item.hint && (
                      <p className={`text-xs mt-0.5 ${projector ? 'text-slate-300' : 'text-slate-500'}`}>
                        {item.hint}
                      </p>
                    )}
                  </button>

                  {!disabled && (
                    <div className="flex flex-wrap gap-1.5">
                      {round.categories.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => assign(item.id, cat.id)}
                          className={`min-h-[38px] sm:min-h-[34px] px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                            projector
                              ? 'bg-slate-800 border-slate-500 hover:bg-indigo-600 hover:border-indigo-400 text-white'
                              : 'bg-slate-50 border-slate-200 hover:bg-indigo-600 hover:text-white hover:border-indigo-600 text-slate-700'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Category drop zones */}
      <div
        className={`grid gap-3 ${
          round.categories.length === 2
            ? 'grid-cols-1 sm:grid-cols-2'
            : round.categories.length === 3
              ? 'grid-cols-1 md:grid-cols-3'
              : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
        }`}
      >
        {round.categories.map((cat) => {
          const placed = round.items.filter((i) => assignments[i.id] === cat.id);
          return (
            <div
              key={cat.id}
              onDragOver={(e) => {
                if (disabled || !dragItemId) return;
                e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragItemId) assign(dragItemId, cat.id);
              }}
              onClick={() => {
                if (selectedItemId && !disabled) {
                  assign(selectedItemId, cat.id);
                }
              }}
              className={`rounded-xl border p-3.5 min-h-[120px] flex flex-col gap-2.5 transition-colors ${
                projector
                  ? selectedItemId
                    ? 'bg-slate-800 border-indigo-400 border-dashed text-white'
                    : 'bg-slate-800/80 border-slate-600 text-white'
                  : selectedItemId
                    ? 'bg-indigo-50/50 border-indigo-400 border-dashed text-slate-900'
                    : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-current/10">
                <h4 className="font-semibold text-sm leading-snug">{cat.label}</h4>
                <span className={`text-xs tabular-nums ${projector ? 'text-slate-300' : 'text-slate-500'}`}>
                  {placed.length}
                </span>
              </div>

              {placed.length === 0 ? (
                <p className={`text-xs ${projector ? 'text-slate-400' : 'text-slate-400'}`}>
                  {selectedItemId ? 'Pulsa aquí para colocar la tarjeta.' : 'Sin tarjetas todavía.'}
                </p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {placed.map((item) => (
                    <li
                      key={item.id}
                      className={`rounded-lg border px-2.5 py-2 flex items-start justify-between gap-2 text-xs sm:text-sm ${
                        projector
                          ? 'bg-slate-900 border-slate-600 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-800'
                      }`}
                    >
                      <span className="leading-snug">{item.label}</span>
                      {!disabled && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            unassign(item.id);
                          }}
                          aria-label={`Quitar ${item.label} de ${cat.label}`}
                          className={`text-xs font-medium shrink-0 cursor-pointer px-1.5 py-0.5 rounded ${
                            projector
                              ? 'text-slate-300 hover:bg-slate-700 hover:text-white'
                              : 'text-slate-500 hover:bg-slate-200 hover:text-slate-900'
                          }`}
                        >
                          Quitar
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface ConnectBoardProps {
  round: Extract<OrdenPublicRound, { type: 'connect' }>;
  links: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  disabled?: boolean;
  projector?: boolean;
}

export function ConnectBoard({
  round,
  links,
  onChange,
  disabled = false,
  projector = false,
}: ConnectBoardProps) {
  const rightOptions = round.rightItems;

  const setLink = (leftId: string, rightId: string) => {
    if (disabled) return;
    const next = { ...links };
    if (!rightId) {
      delete next[leftId];
    } else {
      next[leftId] = rightId;
    }
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className={`text-xs font-medium ${projector ? 'text-slate-300' : 'text-slate-500'}`}>
          {round.leftLabel || 'Concepto'} → {round.rightLabel || 'Correspondencia'}
        </p>
        {Object.keys(links).length > 0 && !disabled && (
          <button
            type="button"
            onClick={() => onChange({})}
            className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
              projector ? 'text-slate-300 hover:text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reiniciar
          </button>
        )}
      </div>

      <div className="flex flex-col gap-2.5">
        {round.leftItems.map((left) => {
          const selectedRightId = links[left.id] ?? '';
          return (
            <div
              key={left.id}
              className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center gap-3 ${
                projector
                  ? selectedRightId
                    ? 'bg-slate-800 border-indigo-400 text-white'
                    : 'bg-slate-800 border-slate-600 text-white'
                  : selectedRightId
                    ? 'bg-white border-indigo-300 text-slate-900'
                    : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm sm:text-base leading-snug">{left.label}</p>
                {left.hint && (
                  <p className={`text-xs mt-0.5 ${projector ? 'text-slate-300' : 'text-slate-500'}`}>
                    {left.hint}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 sm:w-[48%] shrink-0">
                <Link2
                  aria-hidden="true"
                  className={`w-4 h-4 shrink-0 ${
                    selectedRightId
                      ? projector
                        ? 'text-indigo-300'
                        : 'text-indigo-600'
                      : 'text-slate-400'
                  }`}
                />
                <label className="sr-only" htmlFor={`connect-${left.id}`}>
                  Conectar {left.label}
                </label>
                <select
                  id={`connect-${left.id}`}
                  value={selectedRightId}
                  disabled={disabled}
                  onChange={(e) => setLink(left.id, e.target.value)}
                  className={`w-full min-h-[44px] rounded-lg border px-3 py-2 text-sm font-medium transition-colors disabled:opacity-70 ${
                    projector
                      ? 'bg-slate-900 border-slate-500 text-white'
                      : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="">Selecciona una opción…</option>
                  {rightOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface StudentDebriefComparisonProps {
  overlay: OrdenRoundOverlay;
  itemResults: Record<string, boolean>;
  submission: OrdenSubmissionPayload | null;
}

export function StudentDebriefComparison({
  overlay,
  itemResults,
  submission,
}: StudentDebriefComparisonProps) {
  if (overlay.type === 'order') {
    const submittedOrder =
      submission?.type === 'order' ? submission.orderedIds : [];
    const labelMap = new Map(overlay.correctOrder.map((c) => [c.id, c.label]));
    return (
      <ol className="flex flex-col gap-2">
        {overlay.correctOrder.map((item, idx) => {
          const ok = Boolean(itemResults[item.id]);
          const yourId = submittedOrder[idx];
          const yourLabel = yourId ? labelMap.get(yourId) : null;
          return (
            <li
              key={item.id}
              className={`rounded-xl border p-3 flex items-start justify-between gap-3 ${
                ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-rose-50 border-rose-200 text-rose-950'
              }`}
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold tabular-nums">
                  {idx + 1}. {item.label}
                </p>
                {!ok && yourLabel && (
                  <p className="text-xs mt-0.5 text-rose-800">
                    Tu posición {idx + 1}: {yourLabel}
                  </p>
                )}
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold shrink-0 whitespace-nowrap">
                {ok ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Correcto
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4 text-rose-600" />
                    Revisar
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    );
  }

  if (overlay.type === 'classify') {
    const catMap = new Map(overlay.categories.map((c) => [c.id, c.label]));
    const answers = submission?.type === 'classify' ? submission.assignments : {};
    return (
      <ul className="flex flex-col gap-2">
        {overlay.rows.map((row) => {
          const ok = Boolean(itemResults[row.itemId]);
          const yours = answers[row.itemId] ? catMap.get(answers[row.itemId]) : 'Sin asignar';
          return (
            <li
              key={row.itemId}
              className={`rounded-xl border p-3 flex items-start justify-between gap-3 ${
                ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-rose-50 border-rose-200 text-rose-950'
              }`}
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold">{row.label}</p>
                <p className="text-xs mt-0.5">
                  Correcto: <strong>{row.correctCategoryLabel}</strong>
                  {!ok ? ` · Elegiste: ${yours}` : ''}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold shrink-0 whitespace-nowrap">
                {ok ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Correcto
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4 text-rose-600" />
                    Revisar
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    );
  }

  if (overlay.type === 'timeline') {
    return <TimelineDebriefComparison overlay={overlay} submission={submission} />;
  }

  const rightMap = new Map(overlay.rightItems.map((r) => [r.id, r.label]));
  const links = submission?.type === 'connect' ? submission.links : {};
  return (
    <ul className="flex flex-col gap-2">
      {overlay.rows.map((row) => {
        const ok = Boolean(itemResults[row.pairId]);
        const yours = links[row.pairId] ? rightMap.get(links[row.pairId]) : 'Sin conectar';
        return (
          <li
            key={row.pairId}
            className={`rounded-xl border p-3 flex items-start justify-between gap-3 ${
              ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-rose-50 border-rose-200 text-rose-950'
            }`}
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold">
                {row.left} → {row.correctRight}
              </p>
              {!ok && (
                <p className="text-xs mt-0.5 text-rose-800">
                  Tu conexión: {yours}
                </p>
              )}
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold shrink-0 whitespace-nowrap">
              {ok ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Correcto
                </>
              ) : (
                <>
                  <XCircle className="w-4 h-4 text-rose-600" />
                  Revisar
                </>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
