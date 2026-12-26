import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import {
  fmtEurPesca,
  fmtIntPesca,
  fmtSignedEurPesca,
  formatearK,
} from '../../pesca/pescaLogic';
import type {
  PescaEcosystemDTO,
  PescaMonthHistoryRecord,
  PescaTeamPublicDTO,
} from '../../pesca/protocol';

function getChartTheme(projectorMode: boolean) {
  return {
    card: projectorMode
      ? 'bg-[#0F172A] border-[#334155]'
      : 'bg-white border-[#E2E8F0]',
    title: projectorMode ? 'text-[#F8FAFC]' : 'text-[#0F172A]',
    muted: projectorMode ? 'text-[#94A3B8]' : 'text-[#64748B]',
    gridStroke: projectorMode ? '#334155' : '#E2E8F0',
    axisStroke: projectorMode ? '#475569' : '#CBD5E1',
    tickStyle: {
      fontSize: projectorMode ? 12 : 11,
      fill: projectorMode ? '#CBD5E1' : '#64748B',
      fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
    },
    tooltipStyle: {
      backgroundColor: projectorMode ? '#020617' : '#FFFFFF',
      border: `1px solid ${projectorMode ? '#475569' : '#E2E8F0'}`,
      borderRadius: '8px',
      boxShadow: '0 4px 14px rgba(15, 23, 42, 0.25)',
      fontSize: '12px',
      fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
      color: projectorMode ? '#F8FAFC' : '#0F172A',
    },
    legendColor: projectorMode ? '#E2E8F0' : '#334155',
  };
}

export function PopulationChart({
  ecosystem,
  finished,
  projectorMode = false,
  className = 'h-72',
}: {
  ecosystem: PescaEcosystemDTO;
  finished: boolean;
  projectorMode?: boolean;
  className?: string;
}) {
  const th = getChartTheme(projectorMode);
  const chartData = ecosystem.historial_poblacion.map((val, i) => ({
    mes: ecosystem.historial_meses[i] ?? '',
    poblacion: Math.round(val),
  }));

  return (
    <section
      className={`border rounded-2xl p-4 shadow-sm flex flex-col ${th.card} ${className}`}
    >
      <div className="flex items-baseline justify-between mb-2">
        <h2 className={`text-sm font-semibold ${th.title}`}>
          {finished
            ? 'Histórico final: población de peces'
            : 'Población confirmada (hasta el mes anterior)'}
        </h2>
        <span className={`text-[11px] font-mono ${th.muted}`}>peces</span>
      </div>
      {chartData.length > 0 ? (
        <div className="w-full flex-1 min-h-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={chartData}
              margin={{ top: 8, right: 16, left: 6, bottom: 4 }}
            >
              <CartesianGrid
                stroke={th.gridStroke}
                strokeDasharray="3 3"
                vertical={false}
              />
              <XAxis
                dataKey="mes"
                tick={th.tickStyle}
                stroke={th.axisStroke}
                tickLine={false}
              />
              <YAxis
                domain={[0, Math.round(ecosystem.capacidad_carga * 1.1)]}
                tickFormatter={(v) => formatearK(Number(v))}
                tick={th.tickStyle}
                stroke={th.axisStroke}
                tickLine={false}
                axisLine={false}
                width={50}
              />
              <Tooltip
                contentStyle={th.tooltipStyle}
                formatter={(val) => [
                  `${fmtIntPesca(Number(val))} peces`,
                  'Población',
                ]}
              />
              <Legend wrapperStyle={{ fontSize: 11, color: th.legendColor }} />
              <ReferenceLine
                y={ecosystem.capacidad_carga}
                stroke={projectorMode ? '#34D399' : '#059669'}
                strokeDasharray="5 5"
                label={{
                  value: `Cap. (${formatearK(ecosystem.capacidad_carga)})`,
                  position: 'insideTopRight',
                  fill: projectorMode ? '#6EE7B7' : '#047857',
                  fontSize: 10,
                }}
              />
              <ReferenceLine
                y={ecosystem.umbral_sostenible}
                stroke={projectorMode ? '#FBBF24' : '#D97706'}
                strokeDasharray="3 4"
                label={{
                  value: `Sost. (${formatearK(ecosystem.umbral_sostenible)})`,
                  position: 'insideTopRight',
                  fill: projectorMode ? '#FCD34D' : '#B45309',
                  fontSize: 10,
                }}
              />
              <ReferenceLine
                y={ecosystem.umbral_peligro}
                stroke={projectorMode ? '#F87171' : '#DC2626'}
                strokeDasharray="5 5"
                label={{
                  value: `Peligro (${formatearK(ecosystem.umbral_peligro)})`,
                  position: 'insideBottomRight',
                  fill: projectorMode ? '#FCA5A5' : '#B91C1C',
                  fontSize: 10,
                }}
              />
              <Line
                type="monotone"
                dataKey="poblacion"
                name="Población"
                stroke={projectorMode ? '#38BDF8' : '#0284C7'}
                strokeWidth={projectorMode ? 3 : 2.5}
                dot={{
                  r: projectorMode ? 4.5 : 3.5,
                  fill: projectorMode ? '#38BDF8' : '#0284C7',
                  stroke: projectorMode ? '#0F172A' : '#FFFFFF',
                  strokeWidth: 1.5,
                }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div
          className={`w-full flex-1 flex items-center justify-center text-center text-sm ${th.muted}`}
        >
          Sin datos confirmados aún (se revelarán al cerrar el primer mes)
        </div>
      )}
    </section>
  );
}

export function CatchVsGrowthChart({
  monthHistory,
  projectorMode = false,
  className = 'h-72',
}: {
  monthHistory: PescaMonthHistoryRecord[];
  projectorMode?: boolean;
  className?: string;
}) {
  const th = getChartTheme(projectorMode);
  const data = monthHistory.map((m) => ({
    mes: m.mes_nombre.slice(0, 3),
    captura: Math.round(m.captura_total),
    crecimiento: Math.round(m.crecimiento_natural),
  }));

  return (
    <section
      className={`border rounded-2xl p-4 shadow-sm flex flex-col ${th.card} ${className}`}
    >
      <div className="flex items-baseline justify-between mb-2">
        <h2 className={`text-sm font-semibold ${th.title}`}>
          Captura total vs regeneración natural
        </h2>
        <span className={`text-[11px] font-mono ${th.muted}`}>
          peces / mes
        </span>
      </div>
      {data.length > 0 ? (
        <div className="w-full flex-1 min-h-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              margin={{ top: 8, right: 16, left: 6, bottom: 4 }}
            >
              <CartesianGrid
                stroke={th.gridStroke}
                strokeDasharray="3 3"
                vertical={false}
              />
              <XAxis
                dataKey="mes"
                tick={th.tickStyle}
                stroke={th.axisStroke}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v) => formatearK(Number(v))}
                tick={th.tickStyle}
                stroke={th.axisStroke}
                tickLine={false}
                axisLine={false}
                width={50}
              />
              <Tooltip
                contentStyle={th.tooltipStyle}
                formatter={(val, name) => [
                  `${fmtIntPesca(Number(val))} peces`,
                  name === 'captura' ? 'Captura clase' : 'Crecimiento natural',
                ]}
              />
              <Legend wrapperStyle={{ fontSize: 11, color: th.legendColor }} />
              <ReferenceLine y={0} stroke={th.axisStroke} />
              <Bar
                dataKey="crecimiento"
                name="Crecimiento natural"
                fill={projectorMode ? '#34D399' : '#059669'}
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
              <Bar
                dataKey="captura"
                name="Captura total"
                fill={projectorMode ? '#FBBF24' : '#D97706'}
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div
          className={`w-full flex-1 flex items-center justify-center text-center text-sm ${th.muted}`}
        >
          Disponible al cerrar el primer mes
        </div>
      )}
    </section>
  );
}

export function ProfitVsSustainabilityChart({
  teams,
  projectorMode = false,
  className = 'h-80',
}: {
  teams: PescaTeamPublicDTO[];
  projectorMode?: boolean;
  className?: string;
}) {
  const th = getChartTheme(projectorMode);
  const data = teams.map((t) => ({
    nombre: t.nombre,
    color: t.color,
    sostenibilidad: t.sostenibilidad.indice_sostenibilidad,
    beneficio: t.sostenibilidad.beneficio_total,
    captura: Math.max(100, t.total_captura),
    perfil: t.sostenibilidad.perfil_estrategia,
  }));

  return (
    <section
      className={`border rounded-2xl p-4 shadow-sm flex flex-col ${th.card} ${className}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
        <h2 className={`text-sm font-semibold ${th.title}`}>
          Beneficio acumulado vs Sostenibilidad
        </h2>
        <span className={`text-[11px] font-mono ${th.muted}`}>
          X: índice (0–100) · Y: €
        </span>
      </div>
      {data.length > 0 ? (
        <div className="w-full flex-1 min-h-0">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 14, right: 20, left: 8, bottom: 8 }}>
              <CartesianGrid stroke={th.gridStroke} strokeDasharray="3 3" />
              <XAxis
                type="number"
                dataKey="sostenibilidad"
                name="Sostenibilidad"
                domain={[0, 100]}
                tick={th.tickStyle}
                stroke={th.axisStroke}
                tickFormatter={(v) => `${v}`}
              />
              <YAxis
                type="number"
                dataKey="beneficio"
                name="Beneficio"
                tick={th.tickStyle}
                stroke={th.axisStroke}
                tickFormatter={(v) => `${formatearK(Number(v))}`}
                width={52}
              />
              <ZAxis type="number" dataKey="captura" range={[110, 320]} />
              <ReferenceLine
                x={60}
                stroke={projectorMode ? '#38BDF8' : '#0284C7'}
                strokeDasharray="4 4"
                label={{
                  value: 'Sost. ≥60',
                  position: 'top',
                  fill: projectorMode ? '#7DD3FC' : '#0369A1',
                  fontSize: 10,
                }}
              />
              <ReferenceLine
                y={0}
                stroke={projectorMode ? '#94A3B8' : '#64748B'}
                strokeDasharray="4 4"
              />
              <Tooltip
                cursor={{ strokeDasharray: '3 3' }}
                contentStyle={th.tooltipStyle}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload as (typeof data)[number];
                  return (
                    <div
                      className="rounded-lg p-2.5 border text-xs font-mono"
                      style={th.tooltipStyle}
                    >
                      <div className="font-sans font-bold mb-1 flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full inline-block"
                          style={{ backgroundColor: p.color }}
                        />
                        {p.nombre}
                      </div>
                      <div>Beneficio: {fmtSignedEurPesca(p.beneficio)}</div>
                      <div>Sostenibilidad: {p.sostenibilidad}/100</div>
                      <div>Perfil: {p.perfil}</div>
                    </div>
                  );
                }}
              />
              <Scatter name="Equipos" data={data} isAnimationActive={false}>
                {data.map((entry) => (
                  <Cell key={entry.nombre} fill={entry.color} />
                ))}
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div
          className={`w-full flex-1 flex items-center justify-center text-center text-sm ${th.muted}`}
        >
          Sin equipos todavía
        </div>
      )}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px] ${th.muted}`}
      >
        <span>Arriba-derecha: rentable y sostenible</span>
        <span>Arriba-izquierda: rentable con alta presión</span>
      </div>
    </section>
  );
}

export function FishingCapitalChart({
  teams,
  mesesLabels,
  projectorMode = false,
  className = 'h-72',
}: {
  teams: PescaTeamPublicDTO[];
  mesesLabels: string[];
  projectorMode?: boolean;
  className?: string;
}) {
  const th = getChartTheme(projectorMode);
  const maxLen = teams.reduce(
    (acc, t) => Math.max(acc, t.historial_dinero.length),
    0,
  );
  const data = Array.from({ length: maxLen }, (_, idx) => {
    const row: Record<string, string | number> = {
      mes: idx === 0 ? 'Inicio' : mesesLabels[idx] ?? `M${idx}`,
    };
    for (const t of teams) {
      if (idx < t.historial_dinero.length) {
        row[t.nombre] = Math.round(t.historial_dinero[idx] * 100) / 100;
      }
    }
    return row;
  });

  return (
    <section
      className={`border rounded-2xl p-4 shadow-sm flex flex-col ${th.card} ${className}`}
    >
      <div className="flex items-baseline justify-between mb-2">
        <h2 className={`text-sm font-semibold ${th.title}`}>
          Evolución de capital por equipo
        </h2>
        <span className={`text-[11px] font-mono ${th.muted}`}>€</span>
      </div>
      {data.length > 1 ? (
        <div className="w-full flex-1 min-h-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={data}
              margin={{ top: 8, right: 16, left: 8, bottom: 4 }}
            >
              <CartesianGrid
                stroke={th.gridStroke}
                strokeDasharray="3 3"
                vertical={false}
              />
              <XAxis
                dataKey="mes"
                tick={th.tickStyle}
                stroke={th.axisStroke}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v) => `${formatearK(Number(v))}`}
                tick={th.tickStyle}
                stroke={th.axisStroke}
                tickLine={false}
                axisLine={false}
                width={52}
              />
              <Tooltip
                contentStyle={th.tooltipStyle}
                formatter={(val) => [`${fmtEurPesca(Number(val))} €`, 'Capital']}
              />
              <Legend wrapperStyle={{ fontSize: 11, color: th.legendColor }} />
              {teams.map((t) => (
                <Line
                  key={t.id}
                  type="monotone"
                  dataKey={t.nombre}
                  stroke={t.color}
                  strokeWidth={projectorMode ? 2.5 : 2}
                  dot={{ r: projectorMode ? 3.5 : 2.5 }}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div
          className={`w-full flex-1 flex items-center justify-center text-center text-sm ${th.muted}`}
        >
          Disponible al cerrar el primer mes
        </div>
      )}
    </section>
  );
}
