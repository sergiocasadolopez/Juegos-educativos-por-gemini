import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Award, Coins, Percent, Target } from 'lucide-react';
import type {
  SubastaLeaderboardEntryDTO,
  SubastaLeaderboardsDTO,
  SubastaTeamPublicDTO,
} from '../../subasta/protocol';
import { fmtMoney, fmtPct } from '../../subasta/subastaLogic';

type LeaderboardTab = 'global' | 'cash' | 'correct' | 'profitability';

interface SubastaLeaderboardsProps {
  leaderboards: SubastaLeaderboardsDTO;
  teams?: SubastaTeamPublicDTO[];
  currencySymbol?: string;
  highlightTeamId?: string | null;
  highContrast?: boolean;
  showChart?: boolean;
  initialTab?: LeaderboardTab;
}

const TAB_ITEMS: { id: LeaderboardTab; label: string; shortLabel: string; icon: typeof Award }[] = [
  { id: 'global', label: 'Clasificación global', shortLabel: 'Global', icon: Award },
  { id: 'cash', label: 'Dinero en posesión', shortLabel: 'Dinero', icon: Coins },
  { id: 'correct', label: 'Respuestas correctas', shortLabel: 'Aciertos', icon: Target },
  { id: 'profitability', label: 'Rentabilidad media', shortLabel: 'Rentabilidad', icon: Percent },
];

export function SubastaLeaderboards({
  leaderboards,
  teams = [],
  currencySymbol = '€',
  highlightTeamId = null,
  highContrast = false,
  showChart = false,
  initialTab = 'global',
}: SubastaLeaderboardsProps) {
  const [tab, setTab] = useState<LeaderboardTab>(initialTab);

  const entries: SubastaLeaderboardEntryDTO[] =
    tab === 'cash'
      ? leaderboards.byCash
      : tab === 'correct'
        ? leaderboards.byCorrect
        : tab === 'profitability'
          ? leaderboards.byProfitability
          : leaderboards.global;

  const surface = highContrast
    ? 'bg-[#1E293B] border-[#475569] text-white'
    : 'bg-white border-[#E2E8F0] text-[#0F172A]';
  const muted = highContrast ? 'text-[#CBD5E1]' : 'text-[#475569]';
  const rowBorder = highContrast ? 'border-[#334155]' : 'border-[#E2E8F0]';

  const chartData =
    tab === 'profitability'
      ? leaderboards.byProfitability.map((e) => ({
          equipo: e.nombre.length > 14 ? `${e.nombre.slice(0, 12)}…` : e.nombre,
          valor: e.avgProfitabilityPct,
        }))
      : tab === 'correct'
        ? leaderboards.byCorrect.map((e) => ({
            equipo: e.nombre.length > 14 ? `${e.nombre.slice(0, 12)}…` : e.nombre,
            valor: e.correctCount,
          }))
        : leaderboards.byCash.map((e) => ({
            equipo: e.nombre.length > 14 ? `${e.nombre.slice(0, 12)}…` : e.nombre,
            valor: e.cash,
          }));

  const hasData = teams.length > 0 || entries.length > 0;

  return (
    <div className="flex flex-col gap-5">
      <div
        role="tablist"
        aria-label="Listas clasificatorias"
        className={`grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl ${
          highContrast ? 'bg-[#0F172A] border border-[#334155]' : 'bg-[#F1F5F9]'
        }`}
      >
        {TAB_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`min-h-[42px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#9F1239] text-white shadow-sm'
                  : highContrast
                    ? 'text-[#CBD5E1] hover:text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="sm:hidden">{item.shortLabel}</span>
              <span className="hidden sm:inline">{item.shortLabel}</span>
            </button>
          );
        })}
      </div>

      <div className={`rounded-2xl border overflow-hidden ${surface}`}>
        <div className={`px-5 py-3.5 border-b ${rowBorder} flex flex-wrap items-baseline justify-between gap-2`}>
          <h3 className="text-base font-bold tracking-tight">
            {TAB_ITEMS.find((t) => t.id === tab)?.label}
          </h3>
          <span className={`text-xs ${muted}`}>
            {tab === 'global'
              ? 'Menor suma de puestos (#Dinero + #Aciertos + #Rentabilidad)'
              : tab === 'cash'
                ? `Saldo final en ${currencySymbol}`
                : tab === 'correct'
                  ? 'Total de retos acertados'
                  : 'Media de (beneficio neto / inversión) por ronda'}
          </span>
        </div>

        {entries.length === 0 ? (
          <div className={`p-8 text-center text-sm ${muted}`}>
            Aún no hay equipos clasificados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className={`border-b text-xs font-semibold ${rowBorder} ${muted}`}>
                  <th className="py-3 px-4 w-16">#</th>
                  <th className="py-3 px-4">Equipo</th>
                  {tab === 'global' && (
                    <>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Suma</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Puestos</th>
                    </>
                  )}
                  <th className="py-3 px-4 text-right whitespace-nowrap">Dinero</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Aciertos</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Rent. media</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => {
                  const isSelf = highlightTeamId === e.teamId;
                  const rank =
                    tab === 'cash'
                      ? e.rankCash
                      : tab === 'correct'
                        ? e.rankCorrect
                        : tab === 'profitability'
                          ? e.rankProfitability
                          : e.rankGlobal;
                  return (
                    <tr
                      key={e.teamId}
                      className={`border-b last:border-b-0 text-sm transition-colors ${rowBorder} ${
                        isSelf
                          ? highContrast
                            ? 'bg-[#881337]/40'
                            : 'bg-[#FFF1F2]'
                          : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 font-mono font-bold tabular-nums">
                        {rank}.º
                      </td>
                      <td className="py-3.5 px-4 font-semibold">
                        <span>{e.nombre}</span>
                        {isSelf && (
                          <span className={`ml-2 text-xs font-normal ${highContrast ? 'text-[#FECDD3]' : 'text-[#9F1239]'}`}>
                            (tu equipo)
                          </span>
                        )}
                      </td>
                      {tab === 'global' && (
                        <>
                          <td className="py-3.5 px-4 text-right font-mono font-bold tabular-nums text-[#9F1239]">
                            <span className={highContrast ? 'text-[#FDA4AF]' : 'text-[#9F1239]'}>
                              {e.rankSum}
                            </span>
                          </td>
                          <td className={`py-3.5 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap ${muted}`}>
                            #{e.rankCash} · #{e.rankCorrect} · #{e.rankProfitability}
                          </td>
                        </>
                      )}
                      <td
                        className={`py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                          tab === 'cash' ? 'font-bold' : ''
                        }`}
                      >
                        {fmtMoney(e.cash, currencySymbol)}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                          tab === 'correct' ? 'font-bold' : ''
                        }`}
                      >
                        {e.correctCount}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                          tab === 'profitability' ? 'font-bold' : ''
                        } ${
                          e.avgProfitabilityPct > 0
                            ? highContrast
                              ? 'text-[#6EE7B7]'
                              : 'text-[#059669]'
                            : e.avgProfitabilityPct < 0
                              ? highContrast
                                ? 'text-[#FDA4AF]'
                                : 'text-[#BE123C]'
                              : ''
                        }`}
                      >
                        {fmtPct(e.avgProfitabilityPct)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showChart && hasData && chartData.length > 0 && (
        <div className={`rounded-2xl border p-5 ${surface}`}>
          <h4 className="text-sm font-bold mb-4">
            {tab === 'profitability'
              ? 'Comparativa de rentabilidad media (%)'
              : tab === 'correct'
                ? 'Comparativa de respuestas correctas'
                : `Comparativa de dinero en posesión (${currencySymbol})`}
          </h4>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={highContrast ? '#334155' : '#E2E8F0'}
                />
                <XAxis
                  dataKey="equipo"
                  tick={{ fill: highContrast ? '#CBD5E1' : '#475569', fontSize: 12 }}
                />
                <YAxis
                  tick={{ fill: highContrast ? '#CBD5E1' : '#475569', fontSize: 12 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: highContrast ? '#0F172A' : '#FFFFFF',
                    borderColor: highContrast ? '#475569' : '#E2E8F0',
                    color: highContrast ? '#FFFFFF' : '#0F172A',
                    borderRadius: 12,
                  }}
                />
                <Bar dataKey="valor" fill="#9F1239" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
