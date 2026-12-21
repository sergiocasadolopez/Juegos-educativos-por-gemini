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
import * as config from '../inmobiliario/config';
import { fmtEur, SimuladorInmobiliario } from '../inmobiliario/simulador';

export interface SimuladorChartSource {
  ano_actual: number;
  historial_anios: number[];
  historial_ipc: number[];
  cohortes: number[];
  empresas: Array<{
    nombre: string;
    color: string;
    quebrada: boolean;
    historial_rentabilidad: number[];
    historial_dinero: number[];
  }>;
  estimarDemandaYCostes: () => [number, number];
}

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

export function IpcChart({ simulador }: { simulador: SimuladorChartSource }) {
  const data = simulador.historial_ipc.map((val, i) => ({
    anio:
      i < simulador.historial_anios.length
        ? simulador.historial_anios[i]
        : config.ANIO_INICIAL + i * config.PASO_ANIOS,
    ipc: Number(val.toFixed(1)),
  }));

  const minIpc = Math.min(90, Math.min(...simulador.historial_ipc) - 5);
  const maxIpc = Math.max(110, Math.max(...simulador.historial_ipc) + 5);

  return (
    <div className="w-full h-68 bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-sm">
      <div className="flex items-baseline justify-between mb-2">
        <h3 className="text-sm font-semibold text-[#0F172A]">
          Evolución del IPC
        </h3>
        <span className="text-[11px] font-mono text-[#64748B]">Base 100</span>
      </div>
      <div className="w-full h-[calc(100%-28px)]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
            <CartesianGrid stroke="#E2E8F0" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="anio"
              tick={TICK_STYLE}
              stroke="#CBD5E1"
              tickLine={false}
            />
            <YAxis
              domain={[Math.floor(minIpc), Math.ceil(maxIpc)]}
              tick={TICK_STYLE}
              stroke="#CBD5E1"
              tickLine={false}
              axisLine={false}
              width={44}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              formatter={(value) => [`${Number(value).toFixed(1)} pts`, 'IPC']}
              labelFormatter={(label) => `Año ${label}`}
            />
            <ReferenceLine y={100} stroke="#94A3B8" strokeDasharray="4 4" />
            <Line
              type="monotone"
              dataKey="ipc"
              name="IPC (base 100)"
              stroke="#0284C7"
              strokeWidth={2.5}
              dot={{ r: 3.5, fill: '#0284C7', stroke: '#FFFFFF', strokeWidth: 1.5 }}
              activeDot={{ r: 5, fill: '#0284C7' }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function RentabilidadChart({
  simulador,
}: {
  simulador: SimuladorChartSource;
}) {
  const numPuntos = Math.max(
    1,
    simulador.historial_anios.length,
    ...simulador.empresas.map((e) => e.historial_rentabilidad.length),
  );

  const data = Array.from({ length: numPuntos }, (_, i) => {
    const row: Record<string, number | string> = {
      anio:
        i < simulador.historial_anios.length
          ? simulador.historial_anios[i]
          : config.ANIO_INICIAL + i * config.PASO_ANIOS,
    };
    for (const emp of simulador.empresas) {
      if (i < emp.historial_rentabilidad.length) {
        row[emp.nombre] = Number(emp.historial_rentabilidad[i].toFixed(1));
      }
    }
    return row;
  });

  const allVals = simulador.empresas.flatMap((e) => e.historial_rentabilidad);
  const minR = Math.min(-20, ...(allVals.length ? allVals : [0]));
  const maxR = Math.max(20, ...(allVals.length ? allVals : [0]));

  return (
    <div className="w-full h-68 bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-sm">
      <div className="flex items-baseline justify-between mb-2">
        <h3 className="text-sm font-semibold text-[#0F172A]">
          Rentabilidad neta por empresa
        </h3>
        <span className="text-[11px] font-mono text-[#64748B]">%</span>
      </div>
      <div className="w-full h-[calc(100%-28px)]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
            <CartesianGrid stroke="#E2E8F0" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="anio"
              tick={TICK_STYLE}
              stroke="#CBD5E1"
              tickLine={false}
            />
            <YAxis
              domain={[Math.floor(minR), Math.ceil(maxR)]}
              tickFormatter={(v) => `${v}%`}
              tick={TICK_STYLE}
              stroke="#CBD5E1"
              tickLine={false}
              axisLine={false}
              width={48}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              formatter={(value) => [`${Number(value).toFixed(1)}%`]}
              labelFormatter={(label) => `Año ${label}`}
            />
            <Legend wrapperStyle={{ fontSize: 11, paddingTop: 4 }} />
            <ReferenceLine y={0} stroke="#475569" strokeDasharray="4 4" strokeWidth={1.2} />
            {simulador.empresas.map((emp) => (
              <Line
                key={emp.nombre}
                type="monotone"
                dataKey={emp.nombre}
                name={emp.quebrada ? `${emp.nombre} (Q)` : emp.nombre}
                stroke={emp.color}
                strokeWidth={2.2}
                dot={{ r: 3, fill: emp.color, stroke: '#FFFFFF', strokeWidth: 1.5 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function CapitalChart({
  simulador,
  svgId,
}: {
  simulador: SimuladorChartSource;
  svgId?: string;
}) {
  const numPuntos = Math.max(
    1,
    ...simulador.empresas.map((e) => e.historial_dinero.length),
  );

  const data = Array.from({ length: numPuntos }, (_, i) => {
    const row: Record<string, number | string> = {
      anio:
        i < simulador.historial_anios.length
          ? simulador.historial_anios[i]
          : config.ANIO_INICIAL + i * config.PASO_ANIOS,
    };
    for (const emp of simulador.empresas) {
      if (i < emp.historial_dinero.length) {
        row[emp.nombre] = Math.round(emp.historial_dinero[i]);
      }
    }
    return row;
  });

  return (
    <div
      id={svgId}
      className="w-full h-80 bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-sm"
    >
      <div className="flex items-baseline justify-between mb-2">
        <h3 className="text-sm font-semibold text-[#0F172A]">
          Evolución del capital disponible
        </h3>
        <span className="text-[11px] font-mono text-[#64748B]">EUR</span>
      </div>
      <div className="w-full h-[calc(100%-28px)]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 10, right: 16, left: 10, bottom: 6 }}>
            <CartesianGrid stroke="#E2E8F0" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="anio"
              tick={TICK_STYLE}
              stroke="#CBD5E1"
              tickLine={false}
            />
            <YAxis
              width={92}
              tickFormatter={(v) => `${fmtEur(Number(v))} €`}
              tick={TICK_STYLE}
              stroke="#CBD5E1"
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              formatter={(value) => [`${fmtEur(Number(value))} €`]}
              labelFormatter={(label) => `Año ${label}`}
            />
            <Legend wrapperStyle={{ fontSize: 11, paddingTop: 4 }} />
            <ReferenceLine
              y={0}
              stroke="#DC2626"
              strokeDasharray="4 4"
              label={{
                value: 'Límite bancarrota',
                position: 'insideTopRight',
                fill: '#DC2626',
                fontSize: 10,
                fontFamily: '"Plus Jakarta Sans", sans-serif',
              }}
            />
            {simulador.empresas.map((emp) => (
              <Line
                key={emp.nombre}
                type="monotone"
                dataKey={emp.nombre}
                name={emp.quebrada ? `${emp.nombre} (Quebrada)` : emp.nombre}
                stroke={emp.color}
                strokeWidth={2.4}
                dot={{ r: 3.5, fill: emp.color, stroke: '#FFFFFF', strokeWidth: 1.5 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function PiramideChart({
  simulador,
  svgId,
}: {
  simulador: SimuladorChartSource;
  svgId?: string;
}) {
  const cohortes = simulador.cohortes;
  const etiquetas = SimuladorInmobiliario.etiquetasCohortes();
  const total = Math.trunc(cohortes.reduce((a, b) => a + b, 0));
  const [demandaNeta, casasLiberadas] = simulador.estimarDemandaYCostes();

  const maxLado = Math.max(500, Math.max(...cohortes) / 2);
  const escalaMax = (Math.floor((maxLado * 1.15) / 500) + 1) * 500;

  const width = 660;
  const height = 430;
  const marginLeft = 74;
  const marginRight = 24;
  const marginTop = 64;
  const marginBottom = 42;
  const plotW = width - marginLeft - marginRight;
  const plotH = height - marginTop - marginBottom;
  const centerX = marginLeft + plotW / 2;
  const halfW = plotW / 2;
  const rowH = plotH / cohortes.length;
  const yInf = height - marginBottom;

  const ticks = [-escalaMax, -escalaMax / 2, 0, escalaMax / 2, escalaMax];

  return (
    <div className="w-full bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-sm">
      <svg
        id={svgId}
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto max-h-[460px] mx-auto block bg-white"
        role="img"
        aria-label="Pirámide Demográfica"
      >
        <text
          x={width / 2}
          y={20}
          textAnchor="middle"
          fontSize="14"
          fontWeight="600"
          fill="#0F172A"
          fontFamily='"Plus Jakarta Sans", sans-serif'
        >
          Pirámide Demográfica · Año {simulador.ano_actual}
        </text>
        <text
          x={width / 2}
          y={36}
          textAnchor="middle"
          fontSize="11"
          fill="#64748B"
          fontFamily='"IBM Plex Mono", monospace'
        >
          Población: {fmtEur(total)} hab. · Demanda neta: {fmtEur(demandaNeta)} · Liberadas: {fmtEur(casasLiberadas)}
        </text>

        {/* Legend */}
        <g fontSize="10" fontFamily='"Plus Jakarta Sans", sans-serif'>
          <rect x={76} y={45} width={10} height={10} rx={2} fill="#0284C7" />
          <text x={90} y={54} fill="#334155">Hombres (50%)</text>
          <rect x={180} y={45} width={10} height={10} rx={2} fill="#059669" />
          <text x={194} y={54} fill="#334155">Mujeres (50%)</text>
          <rect x={282} y={45} width={10} height={10} rx={2} fill="#ECFDF5" stroke="#059669" strokeWidth="0.7" />
          <text x={296} y={54} fill="#047857" fontWeight="600">25-29: Emancipación</text>
          <rect x={428} y={45} width={10} height={10} rx={2} fill="#FEF2F2" stroke="#DC2626" strokeWidth="0.7" />
          <text x={442} y={54} fill="#B91C1C" fontWeight="600">70-85+: Liberadas</text>
        </g>

        {/* Highlight bands */}
        <rect
          x={marginLeft}
          y={yInf - 6 * rowH}
          width={plotW}
          height={rowH}
          fill="#ECFDF5"
        />
        <rect
          x={marginLeft}
          y={yInf - 18 * rowH}
          width={plotW}
          height={4 * rowH}
          fill="#FEF2F2"
        />

        {/* Grid ticks */}
        {ticks.map((marca) => {
          const x = centerX + (marca / escalaMax) * halfW;
          return (
            <g key={marca}>
              <line
                x1={x}
                y1={marginTop}
                x2={x}
                y2={yInf}
                stroke="#E2E8F0"
                strokeDasharray="3 3"
              />
              <text
                x={x}
                y={yInf + 16}
                textAnchor="middle"
                fontSize="10"
                fill="#64748B"
                fontFamily='"IBM Plex Mono", monospace'
              >
                {fmtEur(Math.abs(marca))}
              </text>
            </g>
          );
        })}

        {/* Axis title */}
        <text
          x={centerX}
          y={height - 8}
          textAnchor="middle"
          fontSize="10"
          fill="#64748B"
          fontFamily='"Plus Jakarta Sans", sans-serif'
        >
          Población por sexo (habitantes)
        </text>

        {/* Bars */}
        {cohortes.map((pob, idx) => {
          const yCenter = yInf - (idx + 0.5) * rowH;
          const barH = rowH * 0.74;
          const barW = (pob / 2 / escalaMax) * halfW;
          const color =
            idx === 5 ? '#047857' : idx >= 14 ? '#B91C1C' : '#334155';
          const weight = idx === 5 || idx >= 14 ? '600' : '400';
          return (
            <g key={etiquetas[idx]}>
              <rect
                x={centerX - barW}
                y={yCenter - barH / 2}
                width={barW}
                height={barH}
                rx={1.5}
                fill="#0284C7"
              >
                <title>{`${etiquetas[idx]} años (H): ${fmtEur(Math.round(pob / 2))}`}</title>
              </rect>
              <rect
                x={centerX}
                y={yCenter - barH / 2}
                width={barW}
                height={barH}
                rx={1.5}
                fill="#059669"
              >
                <title>{`${etiquetas[idx]} años (M): ${fmtEur(Math.round(pob / 2))}`}</title>
              </rect>
              <text
                x={marginLeft - 8}
                y={yCenter + 3.5}
                textAnchor="end"
                fontSize="10"
                fill={color}
                fontWeight={weight}
                fontFamily='"IBM Plex Mono", monospace'
              >
                {etiquetas[idx]}
              </text>
            </g>
          );
        })}

        {/* Center line */}
        <line
          x1={centerX}
          y1={marginTop}
          x2={centerX}
          y2={yInf}
          stroke="#0F172A"
          strokeWidth="1.2"
        />
      </svg>
    </div>
  );
}

export function exportContainerSvgToPng(
  containerOrSvgId: string,
  filename: string,
): boolean {
  const el = document.getElementById(containerOrSvgId);
  if (!el) return false;
  const svg =
    el.tagName.toLowerCase() === 'svg'
      ? (el as unknown as SVGSVGElement)
      : el.querySelector('svg');
  if (!svg) return false;

  const serializer = new XMLSerializer();
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const rect = svg.getBoundingClientRect();
  const w = Math.max(800, Math.round(rect.width * 2));
  const h = Math.max(500, Math.round(rect.height * 2));
  clone.setAttribute('width', String(w));
  clone.setAttribute('height', String(h));

  const source = serializer.serializeToString(clone);
  const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const a = document.createElement('a');
      a.download = filename;
      a.href = canvas.toDataURL('image/png');
      a.click();
    }
    URL.revokeObjectURL(url);
  };
  img.src = url;
  return true;
}
