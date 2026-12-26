import { AlertTriangle, CheckCircle2, MessageSquare } from 'lucide-react';
import { roundTypeLabel } from '../../orden/ordenLogic';
import type { OrdenRoundHistoryRecord } from '../../orden/protocol';
import { TimelineOverlayChart } from './OrdenTimelineBoard';

interface OrdenOverlayViewProps {
  record: OrdenRoundHistoryRecord;
  projector?: boolean;
}

export function OrdenOverlayView({ record, projector = false }: OrdenOverlayViewProps) {
  const { overlay } = record;

  return (
    <div className="flex flex-col gap-5">
      {/* Summary Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 pb-4 border-b border-current/10">
        <div>
          <p className={`text-xs font-medium ${projector ? 'text-indigo-300' : 'text-indigo-700'}`}>
            Reto {record.roundIdx + 1} · {roundTypeLabel(record.type)} · {record.subject}
          </p>
          <h3 className={`font-bold tracking-tight mt-1 ${projector ? 'text-2xl text-white' : 'text-xl text-slate-900'}`}>
            {record.title}
          </h3>
          <p className={`text-sm mt-1 ${projector ? 'text-slate-300' : 'text-slate-600'}`}>
            {record.prompt}
          </p>
        </div>

        <div className="flex items-center gap-6 shrink-0 tabular-nums">
          <div>
            <p className={`text-xs ${projector ? 'text-slate-400' : 'text-slate-500'}`}>Respuestas</p>
            <p className={`text-2xl font-bold ${projector ? 'text-white' : 'text-slate-900'}`}>
              {overlay.totalResponses}
            </p>
          </div>
          <div>
            <p className={`text-xs ${projector ? 'text-slate-400' : 'text-slate-500'}`}>Media clase</p>
            <p
              className={`text-2xl font-bold ${
                overlay.avgScore >= 75
                  ? projector
                    ? 'text-emerald-300'
                    : 'text-emerald-700'
                  : overlay.avgScore >= 45
                    ? projector
                      ? 'text-amber-300'
                      : 'text-amber-700'
                    : projector
                      ? 'text-rose-300'
                      : 'text-rose-700'
              }`}
            >
              {overlay.avgScore} %
            </p>
          </div>
        </div>
      </div>

      {/* Overlay Matrix per Mechanic */}
      {overlay.type === 'order' && (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[540px]">
            <thead>
              <tr
                className={`text-xs font-semibold border-b ${
                  projector ? 'text-slate-300 border-slate-700' : 'text-slate-600 border-slate-200'
                }`}
              >
                <th className="py-2.5 pr-4">Orden correcto</th>
                {overlay.rows.map((_, slotIdx) => (
                  <th key={slotIdx} className="py-2.5 px-2 text-center tabular-nums">
                    Pos. {slotIdx + 1}
                  </th>
                ))}
                <th className="py-2.5 pl-3 text-right tabular-nums">Acierto</th>
              </tr>
            </thead>
            <tbody>
              {overlay.rows.map((row) => (
                <tr
                  key={row.itemId}
                  className={`border-b ${
                    projector ? 'border-slate-700/70 text-white' : 'border-slate-100 text-slate-900'
                  }`}
                >
                  <td className="py-3 pr-4 font-medium text-sm">
                    <span className="tabular-nums opacity-60 mr-1.5">{row.correctPosition + 1}. </span>
                    {row.label}
                  </td>
                  {row.slotPcts.map((pct, slotIdx) => {
                    const isCorrect = slotIdx === row.correctPosition;
                    const hasError = !isCorrect && pct >= 25;
                    return (
                      <td key={slotIdx} className="py-2 px-1.5 text-center">
                        <div
                          className={`rounded-lg py-1.5 px-2 text-xs font-semibold tabular-nums border ${
                            isCorrect
                              ? projector
                                ? 'bg-emerald-900/70 border-emerald-400 text-emerald-100'
                                : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                              : hasError
                                ? projector
                                  ? 'bg-rose-900/70 border-rose-400 text-rose-100'
                                  : 'bg-rose-50 border-rose-300 text-rose-800'
                                : projector
                                  ? 'bg-slate-800/50 border-slate-700 text-slate-400'
                                  : 'bg-slate-50 border-slate-100 text-slate-400'
                          }`}
                        >
                          {pct} %
                        </div>
                      </td>
                    );
                  })}
                  <td className="py-3 pl-3 text-right text-sm font-bold tabular-nums">
                    {row.correctPct} %
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {overlay.type === 'classify' && (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[540px]">
            <thead>
              <tr
                className={`text-xs font-semibold border-b ${
                  projector ? 'text-slate-300 border-slate-700' : 'text-slate-600 border-slate-200'
                }`}
              >
                <th className="py-2.5 pr-4">Tarjeta</th>
                {overlay.categories.map((cat) => (
                  <th key={cat.id} className="py-2.5 px-2 text-center">
                    {cat.label}
                  </th>
                ))}
                <th className="py-2.5 pl-3 text-right tabular-nums">Acierto</th>
              </tr>
            </thead>
            <tbody>
              {overlay.rows.map((row) => (
                <tr
                  key={row.itemId}
                  className={`border-b ${
                    projector ? 'border-slate-700/70 text-white' : 'border-slate-100 text-slate-900'
                  }`}
                >
                  <td className="py-3 pr-4 font-medium text-sm">{row.label}</td>
                  {overlay.categories.map((cat) => {
                    const isCorrect = cat.id === row.correctCategoryId;
                    const pct = row.categoryPcts[cat.id] ?? 0;
                    const hasError = !isCorrect && pct >= 25;
                    return (
                      <td key={cat.id} className="py-2 px-1.5 text-center">
                        <div
                          className={`rounded-lg py-1.5 px-2 text-xs font-semibold tabular-nums border inline-flex items-center justify-center gap-1 min-w-[68px] ${
                            isCorrect
                              ? projector
                                ? 'bg-emerald-900/70 border-emerald-400 text-emerald-100'
                                : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                              : hasError
                                ? projector
                                  ? 'bg-rose-900/70 border-rose-400 text-rose-100'
                                  : 'bg-rose-50 border-rose-300 text-rose-800'
                                : projector
                                  ? 'bg-slate-800/50 border-slate-700 text-slate-400'
                                  : 'bg-slate-50 border-slate-100 text-slate-400'
                          }`}
                        >
                          {isCorrect && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                          {pct} %
                        </div>
                      </td>
                    );
                  })}
                  <td className="py-3 pl-3 text-right text-sm font-bold tabular-nums">
                    {row.correctPct} %
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {overlay.type === 'connect' && (
        <ul className="flex flex-col gap-2.5">
          {overlay.rows.map((row) => (
            <li
              key={row.pairId}
              className={`rounded-xl border p-3.5 flex flex-col gap-2 ${
                projector
                  ? 'bg-slate-800/80 border-slate-600 text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-900'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold">
                  {row.left} <span aria-hidden="true" className="mx-1 opacity-50">→</span>{' '}
                  <span className={projector ? 'text-emerald-300' : 'text-emerald-700'}>
                    {row.correctRight}
                  </span>
                </p>
                <span className="text-xs font-bold tabular-nums">
                  {row.correctPct} % acierto
                </span>
              </div>

              <div className={`w-full h-2.5 rounded-full overflow-hidden ${projector ? 'bg-slate-700' : 'bg-slate-200'}`}>
                <div
                  className={`h-full transition-all ${
                    row.correctPct >= 75
                      ? 'bg-emerald-500'
                      : row.correctPct >= 45
                        ? 'bg-amber-500'
                        : 'bg-rose-500'
                  }`}
                  style={{ width: `${row.correctPct}%` }}
                />
              </div>

              {row.mostCommonWrongRightLabel && row.mostCommonWrongPct >= 20 && (
                <p className={`text-xs ${projector ? 'text-rose-300' : 'text-rose-700'}`}>
                  Confusión frecuente ({row.mostCommonWrongPct} %): {row.mostCommonWrongRightLabel}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {overlay.type === 'timeline' && (
        <TimelineOverlayChart overlay={overlay} projector={projector} />
      )}

      {/* Pedagogical Debrief Callouts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {overlay.topMisconception && (
          <div
            className={`rounded-xl border p-3.5 flex items-start gap-2.5 ${
              projector
                ? 'bg-amber-950/60 border-amber-500/60 text-amber-100'
                : 'bg-amber-50 border-amber-200 text-amber-950'
            }`}
          >
            <AlertTriangle className={`w-4.5 h-4.5 shrink-0 mt-0.5 ${projector ? 'text-amber-300' : 'text-amber-700'}`} />
            <div>
              <p className="text-xs font-semibold">Error más común</p>
              <p className="text-sm mt-0.5 leading-relaxed">{overlay.topMisconception}</p>
            </div>
          </div>
        )}

        <div
          className={`rounded-xl border p-3.5 flex items-start gap-2.5 ${
            overlay.topMisconception ? '' : 'md:col-span-2'
          } ${
            projector
              ? 'bg-indigo-950/60 border-indigo-400/50 text-indigo-100'
              : 'bg-indigo-50 border-indigo-200 text-indigo-950'
          }`}
        >
          <MessageSquare className={`w-4.5 h-4.5 shrink-0 mt-0.5 ${projector ? 'text-indigo-300' : 'text-indigo-700'}`} />
          <div>
            <p className="text-xs font-semibold">Pregunta para comentar en clase</p>
            <p className="text-sm mt-0.5 leading-relaxed">{overlay.discussionPrompt}</p>
          </div>
        </div>
      </div>

      {record.explanation && (
        <div
          className={`rounded-xl border p-3.5 text-sm leading-relaxed ${
            projector
              ? 'bg-slate-800/70 border-slate-600 text-slate-200'
              : 'bg-white border-slate-200 text-slate-700'
          }`}
        >
          <strong className={projector ? 'text-white' : 'text-slate-900'}>Explicación: </strong>
          {record.explanation}
        </div>
      )}
    </div>
  );
}
