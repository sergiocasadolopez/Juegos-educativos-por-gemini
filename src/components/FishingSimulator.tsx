import { useEffect, useRef, useState } from 'react';
import {
  Anchor,
  ArrowLeft,
  Fish,
  RefreshCw,
} from 'lucide-react';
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
import * as config from '../pesca/config';
import { SimuladorPesca } from '../pesca/simulador';
import { ProjectorToggleButton } from './ProjectorMode';

function formatearK(valor: number): string {
  if (valor >= 1000) {
    const k = valor / 1000;
    return `${Number.isInteger(k) ? k : Number(k.toFixed(1))}k`;
  }
  return String(Math.trunc(valor));
}

function fmtEur(val: number): string {
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtInt(val: number): string {
  return Math.trunc(val).toLocaleString('en-US');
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

export function FishingSimulator({ onBack }: { onBack: () => void }) {
  const [nombresInput, setNombresInput] = useState(
    'Equipo 1, Equipo 2, Equipo 3, Equipo 4',
  );
  const [perfil, setPerfil] = useState(config.PERFIL_POR_DEFECTO);
  const [simulador, setSimulador] = useState<SimuladorPesca | null>(null);
  const [, setVersion] = useState(0);
  const [barcosInput, setBarcosInput] = useState<Record<string, string>>({});
  const [logText, setLogText] = useState('');
  const [aviso, setAviso] = useState<{
    tipo: 'error' | 'info' | 'success';
    texto: string;
  } | null>(null);
  const logRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [logText]);

  const iniciarJuego = () => {
    const nombres = nombresInput
      .split(',')
      .map((n) => n.trim())
      .filter(Boolean);
    if (!nombres.length) {
      setAviso({ tipo: 'error', texto: 'Debes introducir al menos un nombre.' });
      return;
    }

    const vistos = new Set<string>();
    const duplicados: string[] = [];
    for (const nombre of nombres) {
      const clave = nombre.toLowerCase();
      if (vistos.has(clave)) duplicados.push(nombre);
      vistos.add(clave);
    }
    if (duplicados.length) {
      setAviso({
        tipo: 'error',
        texto: `Cada empresa debe tener un nombre único. Repetidos: ${duplicados.join(', ')}`,
      });
      return;
    }

    const sim = new SimuladorPesca(nombres, perfil);
    const initBarcos: Record<string, string> = {};
    for (const emp of sim.empresas) initBarcos[emp.nombre] = '0';
    setBarcosInput(initBarcos);
    setLogText('');
    setAviso(null);
    setSimulador(sim);
  };

  const procesarTurno = () => {
    if (!simulador) return;
    setAviso(null);
    const precioBarco = simulador.calcularPrecioBarco();
    const decisiones: Record<string, number> = {};

    for (const emp of simulador.empresas) {
      const raw = (barcosInput[emp.nombre] ?? '0').trim();
      if (!/^\d+$/.test(raw)) {
        setAviso({
          tipo: 'error',
          texto: `Valor inválido en ${emp.nombre}. Usa números enteros positivos o 0.`,
        });
        return;
      }
      const b = Number.parseInt(raw, 10);
      const [maxBarcos, esRescate] = simulador.obtenerMaxBarcos(emp, precioBarco);
      if (b > maxBarcos) {
        if (esRescate) {
          setAviso({
            tipo: 'error',
            texto: `${emp.nombre} ha agotado su crédito y solo puede elegir 0 o 1 barco artesanal subvencionado (cede el ${(config.COMISION_BARCO_RESCATE * 100).toFixed(0)}% de ingresos).`,
          });
        } else {
          const [alquiler, sobrecoste] = simulador.calcularCosteFlota(b, precioBarco);
          const poderAdq = emp.dinero + config.LIMITE_CREDITO;
          setAviso({
            tipo: 'error',
            texto: `¡${emp.nombre} no puede financiar ${b} barcos! Disponible con crédito: ${fmtEur(poderAdq)} € | Coste flota: ${fmtEur(alquiler + sobrecoste)} € | Máximo permitido este mes: ${maxBarcos} barcos.`,
          });
        }
        return;
      }
      decisiones[emp.nombre] = b;
    }

    const logResultado = simulador.resolverMes(decisiones);
    const ranking = simulador.obtenerRanking();
    let logRanking = 'RANKING ACTUAL\n';
    ranking.forEach((emp, i) => {
      logRanking += `${i + 1}. ${emp.nombre}: ${fmtEur(emp.dinero)} €\n`;
    });

    setLogText((prev) => `${prev}${logResultado}\n${logRanking}\n`);

    const resetBarcos: Record<string, string> = {};
    for (const emp of simulador.empresas) resetBarcos[emp.nombre] = '0';
    setBarcosInput(resetBarcos);
    setVersion((v) => v + 1);

    if (simulador.mes_idx >= simulador.meses.length) {
      const pobFinal = simulador.poblacion_peces;
      const mensajeEco =
        pobFinal < simulador.umbral_peligro
          ? 'El ecosistema ha COLAPSADO por la sobrepesca.'
          : pobFinal >= simulador.umbral_sostenible
            ? 'ÉXITO: Habéis mantenido el ecosistema sostenible.'
            : 'El ecosistema está muy débil, pero ha sobrevivido.';
      setAviso({
        tipo: pobFinal >= simulador.umbral_sostenible ? 'success' : 'info',
        texto: `¡El año ha terminado! ${mensajeEco}`,
      });
    }
  };

  const noticeClass =
    aviso?.tipo === 'error'
      ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
      : aviso?.tipo === 'success'
        ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
        : 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]';

  if (!simulador) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-6 relative">
        <div className="fixed top-4 right-4 z-30">
          <ProjectorToggleButton compactLabel />
        </div>
        <div className="w-full max-w-xl bg-white border border-[#E2E8F0] rounded-2xl shadow-sm p-8 flex flex-col gap-5">
          <div className="text-center flex flex-col items-center gap-2">
            <div className="w-11 h-11 rounded-xl bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center">
              <Fish className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-bold text-[#0F172A]">
              Simulador de Ecosistema Pesquero
            </h1>
            <p className="text-sm text-[#64748B]">
              Introduce los nombres de las empresas separados por comas:
              <br />
              <span className="text-[#94A3B8]">
                (Ejemplo: Equipo 1, Equipo 2, Equipo 3, Equipo 4)
              </span>
            </p>
          </div>

          <input
            type="text"
            value={nombresInput}
            onChange={(e) => setNombresInput(e.target.value)}
            className="w-full border border-[#CBD5E1] rounded-xl px-3.5 py-2.5 text-base text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
          />

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-4 py-3">
            <label
              htmlFor="escenario-pesca"
              className="text-sm font-semibold text-[#334155]"
            >
              Escenario biológico y económico:
            </label>
            <select
              id="escenario-pesca"
              value={perfil}
              onChange={(e) => setPerfil(e.target.value)}
              className="border border-[#CBD5E1] rounded-lg px-3 py-2 text-sm bg-white text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
            >
              {Object.keys(config.PERFILES_DIFICULTAD).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          {aviso && (
            <div className={`p-3 rounded-lg text-sm border ${noticeClass}`}>
              {aviso.texto}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={iniciarJuego}
              className="min-h-[44px] inline-flex items-center gap-2 bg-[#0284C7] hover:bg-[#0369A1] text-white font-semibold px-6 py-2.5 rounded-xl cursor-pointer transition-colors text-sm"
            >
              <Anchor className="w-4 h-4" />
              Zarpar (Comenzar)
            </button>
            <button
              onClick={onBack}
              className="min-h-[44px] inline-flex items-center gap-2 bg-white hover:bg-[#F8FAFC] text-[#334155] font-medium px-5 py-2.5 rounded-xl border border-[#E2E8F0] cursor-pointer transition-colors text-sm"
            >
              <ArrowLeft className="w-4 h-4" />
              Volver al menú
            </button>
          </div>
        </div>
      </div>
    );
  }

  const juegoTerminado = simulador.mes_idx >= simulador.meses.length;
  const precioBarco = juegoTerminado ? 0 : simulador.calcularPrecioBarco();
  const precioPescadoEst = juegoTerminado ? 0 : simulador.calcularPrecioPescado();
  const mesActual = juegoTerminado ? '' : simulador.meses[simulador.mes_idx];
  const demandaIdx = juegoTerminado ? 1 : simulador.demanda_pescado[simulador.mes_idx];

  const { meses, historial } = simulador.obtenerHistorialVisible();
  const chartData = historial.map((val, i) => ({
    mes: meses[i],
    poblacion: Math.round(val),
  }));

  const pobFinal = simulador.poblacion_peces;
  const estadoEco =
    pobFinal < simulador.umbral_peligro
      ? 'COLAPSADO por sobrepesca'
      : pobFinal >= simulador.umbral_sostenible
        ? 'SOSTENIBLE'
        : 'DÉBIL (en riesgo)';

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-[#E2E8F0] px-4 md:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-base md:text-lg font-bold text-[#0F172A] truncate">
            {config.TITULO_APP}
          </h1>
          <span className="hidden sm:inline text-xs text-[#64748B] whitespace-nowrap">
            · {simulador.perfil_nombre}
            {!juegoTerminado &&
              ` · ${mesActual} (${simulador.mes_idx + 1}/${simulador.meses.length})`}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <ProjectorToggleButton />
          <button
            onClick={() => {
              setSimulador(null);
              setAviso(null);
            }}
            className="inline-flex items-center gap-1.5 bg-white hover:bg-[#F8FAFC] text-[#0F172A] border border-[#E2E8F0] text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Nueva partida
          </button>
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 bg-white hover:bg-[#F8FAFC] text-[#0F172A] border border-[#E2E8F0] text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Menú principal
          </button>
        </div>
      </header>

      <main className="w-full max-w-[1440px] mx-auto p-4 md:p-5 flex flex-col gap-4 flex-1">
        {aviso && (
          <div className={`px-4 py-2.5 rounded-xl border text-sm font-medium ${noticeClass}`}>
            {aviso.texto}
          </div>
        )}

        {/* Top Panel: Market Info + Ecosystem Chart */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <section className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4">
            {juegoTerminado ? (
              <>
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    Temporada finalizada (12 meses)
                  </div>
                  <div className="text-xl font-bold text-[#0F172A] mt-1">
                    {simulador.perfil_nombre}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4 pt-3 border-t border-[#E2E8F0]">
                  <div>
                    <div className="text-xs text-[#64748B]">Población final</div>
                    <div className="text-2xl font-mono font-bold text-[#0F172A] mt-0.5 tabular-nums">
                      {fmtInt(pobFinal)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#64748B]">Ecosistema</div>
                    <div
                      className={`text-sm font-bold mt-1.5 ${
                        pobFinal < simulador.umbral_peligro
                          ? 'text-[#DC2626]'
                          : pobFinal >= simulador.umbral_sostenible
                            ? 'text-[#059669]'
                            : 'text-[#D97706]'
                      }`}
                    >
                      {estadoEco}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-baseline justify-between border-b border-[#E2E8F0] pb-3">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                      Mes actual
                    </div>
                    <div className="text-2xl font-bold text-[#0F172A] mt-0.5">
                      {mesActual}
                    </div>
                  </div>
                  <span className="font-mono text-sm font-semibold text-[#0284C7] tabular-nums">
                    {simulador.mes_idx + 1}/{simulador.meses.length}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-xs text-[#64748B]">Alquiler barco</div>
                    <div className="text-lg font-mono font-bold text-[#0F172A] mt-0.5 tabular-nums">
                      {fmtEur(precioBarco)} €
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#64748B]">Pescado (est.)</div>
                    <div className="text-lg font-mono font-bold text-[#0284C7] mt-0.5 tabular-nums">
                      {fmtEur(precioPescadoEst)} €/ud
                    </div>
                    <div className="text-[11px] font-mono text-[#64748B]">
                      dem. x{demandaIdx.toFixed(1)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#64748B]">Coste fijo</div>
                    <div className="text-sm font-mono font-semibold text-[#0F172A] mt-0.5 tabular-nums">
                      {config.COSTE_FIJO_OPERATIVO} €
                    </div>
                    <div className="text-[11px] text-[#64748B]">
                      amarre: {config.COSTE_FIJO_AMARRE} €
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#64748B]">Línea crédito</div>
                    <div className="text-sm font-mono font-semibold text-[#0F172A] mt-0.5 tabular-nums">
                      {config.LIMITE_CREDITO.toLocaleString('en-US')} €
                    </div>
                    <div className="text-[11px] text-[#64748B]">
                      {(config.TASA_INTERES_CREDITO * 100).toFixed(0)}% interés
                    </div>
                  </div>
                </div>

                <p className="text-xs text-[#64748B] pt-2 border-t border-[#E2E8F0]">
                  El precio final del pescado varía según la captura total de
                  este mes.
                </p>
              </>
            )}
          </section>

          <section className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-sm h-72 flex flex-col">
            <div className="flex items-baseline justify-between mb-2">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                {juegoTerminado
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
                      domain={[0, Math.round(simulador.capacidad_carga * 1.1)]}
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
                        `${fmtInt(Number(val))} peces`,
                        'Población',
                      ]}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <ReferenceLine
                      y={simulador.capacidad_carga}
                      stroke="#059669"
                      strokeDasharray="5 5"
                      label={{
                        value: `Cap. (${formatearK(simulador.capacidad_carga)})`,
                        position: 'insideTopRight',
                        fill: '#047857',
                        fontSize: 10,
                      }}
                    />
                    <ReferenceLine
                      y={simulador.umbral_sostenible}
                      stroke="#D97706"
                      strokeDasharray="3 4"
                      label={{
                        value: `Sost. (${formatearK(simulador.umbral_sostenible)})`,
                        position: 'insideTopRight',
                        fill: '#B45309',
                        fontSize: 10,
                      }}
                    />
                    <ReferenceLine
                      y={simulador.umbral_peligro}
                      stroke="#DC2626"
                      strokeDasharray="5 5"
                      label={{
                        value: `Peligro (${formatearK(simulador.umbral_peligro)})`,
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
                      dot={{ r: 3.5, fill: '#0284C7', stroke: '#FFFFFF', strokeWidth: 1.5 }}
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
        </div>

        {/* Fleet Decisions Table */}
        <section className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Flota pesquera · {simulador.perfil_nombre}
            </h2>
            <span className="text-xs font-mono text-[#64748B]">
              +{(simulador.recargo_barco_extra * 100).toFixed(0)}% coste extra por barco &gt;{' '}
              {config.BARCOS_REF_POR_EQUIPO}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569] text-xs uppercase tracking-wider">
                  <th className="py-2.5 px-4 text-left">Empresa</th>
                  <th className="py-2.5 px-4 text-right">Capital</th>
                  <th className="py-2.5 px-4 text-center">Capacidad flota</th>
                  <th className="py-2.5 px-4 text-center">Barcos a alquilar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {simulador.empresas.map((emp) => {
                  const [maxBarcos, esRescate] = juegoTerminado
                    ? [0, false]
                    : simulador.obtenerMaxBarcos(emp, precioBarco);
                  return (
                    <tr key={emp.nombre} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4 font-semibold text-[#0F172A]">
                        {emp.nombre}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                          emp.dinero >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                        }`}
                      >
                        {fmtEur(emp.dinero)} €
                      </td>
                      <td
                        className={`py-3 px-4 text-center font-mono text-xs tabular-nums ${
                          esRescate
                            ? 'text-[#D97706] font-semibold'
                            : 'text-[#64748B]'
                        }`}
                      >
                        {juegoTerminado
                          ? 'Fin'
                          : esRescate
                            ? 'Rescate: 0 o 1'
                            : `Máx: ${maxBarcos}`}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <input
                          type="number"
                          min={0}
                          disabled={juegoTerminado}
                          value={barcosInput[emp.nombre] ?? '0'}
                          onChange={(e) =>
                            setBarcosInput((prev) => ({
                              ...prev,
                              [emp.nombre]: e.target.value,
                            }))
                          }
                          className="w-24 border border-[#CBD5E1] rounded-lg px-2 py-1.5 text-center font-mono text-sm text-[#0F172A] tabular-nums disabled:bg-[#F1F5F9] disabled:text-[#94A3B8] focus:outline-none focus:border-[#0284C7]"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E2E8F0] flex justify-center">
            <button
              disabled={juegoTerminado}
              onClick={procesarTurno}
              className="min-h-[44px] inline-flex items-center gap-2 bg-[#0284C7] hover:bg-[#0369A1] disabled:bg-[#CBD5E1] disabled:text-[#64748B] text-white font-semibold px-6 py-2.5 rounded-xl text-sm cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              <Anchor className="w-4 h-4" />
              Pescar y avanzar mes
            </button>
          </div>
        </section>

        {/* Bottom Panel: Console Log */}
        <section className="flex-1 min-h-[200px] bg-[#0F172A] rounded-2xl border border-[#1E293B] overflow-hidden shadow-sm flex flex-col">
          <div className="px-4 py-2 border-b border-[#1E293B] text-[11px] font-mono text-[#94A3B8]">
            Registro de capturas y ranking
          </div>
          <pre
            ref={logRef}
            className="flex-1 text-[#E2E8F0] font-mono text-xs leading-relaxed p-4 overflow-y-auto whitespace-pre-wrap max-h-80"
          >
            {logText ||
              'Consola lista. Asigna el número de barcos y pulsa «Pescar y avanzar mes».'}
          </pre>
        </section>
      </main>
    </div>
  );
}
