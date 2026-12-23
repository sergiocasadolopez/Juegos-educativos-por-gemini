import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fmtIntPesca, formatearK, fmtEurPesca } from '../../pesca/pescaLogic';
import type { PescaEcosystemDTO, PescaTeamPublicDTO } from '../../pesca/protocol';

const TOOLTIP_STYLE = {
  backgroundColor: '#FFFFFF',
  border: '1px solid #E2E8F0',
  borderRadius: '8px',
  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
  fontSize: '12px',
  fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
  color: '#0F172A',
};

const TICK_STYLE = {
  fontSize: 11,
  fill: '#64748B',
  fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
};

export function PopulationChart({
  ecosystem,
  finished,
  className = 'h-72',
}: {
  ecosystem: PescaEcosystemDTO;
  finished: boolean;
  className?: string;
}) {
  const chartData = ecosystem.historial_poblacion.map((val, i) => ({
    mes: ecosystem.historial_meses[i] ?? '',
    poblacion: Math.round(val),
  }));

  return (
    <section
      className={`bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-sm flex flex-col ${className}`}
    >
      <div className="flex items-baseline justify-between mb-2">
        <h2 className="text-sm font-semibold text-[#0F172A]">
          {finished
            ? 'Histórico final: población de peces'
            : 'Población confirmada (hasta el turno anterior)'}
        </h2>
        <span className="text-[11px] font-mono text-[#64748B]">peces</span>
      </div>
      {chartData.length > 0 ? (
        <div className="w-full flex-1 min-h-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={chartData}
              margin={{ top: 8, right: 16, left: 6, bottom: 4 }}
            >
              <CartesianGrid
                stroke="#E2E8F0"
                strokeDasharray="3 3"
                vertical={false}
              />
              <XAxis
                dataKey="mes"
                tick={TICK_STYLE}
                stroke="#CBD5E1"
                tickLine={false}
              />
              <YAxis
                domain={[0, Math.round(ecosystem.capacidad_carga * 1.1)]}
                tickFormatter={(v) => formatearK(Number(v))}
                tick={TICK_STYLE}
                stroke="#CBD5E1"
                tickLine={false}
                axisLine={false}
                width={48}
              />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                formatter={(val) => [
                  `${fmtIntPesca(Number(val))} peces`,
                  'Población',
                ]}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <ReferenceLine
                y={ecosystem.capacidad_carga}
                stroke="#059669"
                strokeDasharray="5 5"
                label={{
                  value: `Cap. (${formatearK(ecosystem.capacidad_carga)})`,
                  position: 'insideTopRight',
                  fill: '#047857',
                  fontSize: 10,
                }}
              />
              <ReferenceLine
                y={ecosystem.umbral_sostenible}
                stroke="#D97706"
                strokeDasharray="3 4"
                label={{
                  value: `Sost. (${formatearK(ecosystem.umbral_sostenible)})`,
                  position: 'insideTopRight',
                  fill: '#B45309',
                  fontSize: 10,
                }}
              />
              <ReferenceLine
                y={ecosystem.umbral_peligro}
                stroke="#DC2626"
                strokeDasharray="5 5"
                label={{
                  value: `Peligro (${formatearK(ecosystem.umbral_peligro)})`,
                  position: 'insideBottomRight',
                  fill: '#B91C1C',
                  fontSize: 10,
                }}
              />
              <Line
                type="monotone"
                dataKey="poblacion"
                name="Población"
                stroke="#0284C7"
                strokeWidth={2.5}
                dot={{
                  r: 3.5,
                  fill: '#0284C7',
                  stroke: '#FFFFFF',
                  strokeWidth: 1.5,
                }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="w-full flex-1 flex items-center justify-center text-center text-sm text-[#64748B]">
          Sin datos confirmados aún (se revelarán al cerrar el primer mes)
        </div>
      )}
    </section>
  );
}

export function FishingCapitalChart({
  teams,
  mesesLabels,
  className = 'h-72',
}: {
  teams: PescaTeamPublicDTO[];
  mesesLabels: string[];
  className?: string;
}) {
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
      className={`bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-sm flex flex-col ${className}`}
    >
      <div className="flex items-baseline justify-between mb-2">
        <h2 className="text-sm font-semibold text-[#0F172A]">
          Evolución de capital por equipo
        </h2>
        <span className="text-[11px] font-mono text-[#64748B]">€</span>
      </div>
      {data.length > 1 ? (
        <div className="w-full flex-1 min-h-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={data}
              margin={{ top: 8, right: 16, left: 8, bottom: 4 }}
            >
              <CartesianGrid
                stroke="#E2E8F0"
                strokeDasharray="3 3"
                vertical={false}
              />
              <XAxis
                dataKey="mes"
                tick={TICK_STYLE}
                stroke="#CBD5E1"
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v) => `${formatearK(Number(v))}`}
                tick={TICK_STYLE}
                stroke="#CBD5E1"
                tickLine={false}
                axisLine={false}
                width={52}
              />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                formatter={(val) => [`${fmtEurPesca(Number(val))} €`, 'Capital']}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {teams.map((t) => (
                <Line
                  key={t.id}
                  type="monotone"
                  dataKey={t.nombre}
                  stroke={t.color}
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="w-full flex-1 flex items-center justify-center text-center text-sm text-[#64748B]">
          Disponible al cerrar el primer mes
        </div>
      )}
    </section>
  );
}
