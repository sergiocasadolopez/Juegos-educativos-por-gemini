import { useEffect, useRef, useState } from 'react';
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

  if (!simulador) {
    return (
      <div className="min-h-screen bg-[#f4f6f9] flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-xl bg-white border border-[#dfe6e9] rounded shadow-sm p-8 text-center">
          <h1 className="text-2xl font-bold text-[#2980b9] mb-4">
            SIMULADOR DE ECOSISTEMA PESQUERO
          </h1>
          <p className="text-sm text-[#2c3e50] mb-4">
            Introduce los nombres de las empresas separados por comas:
            <br />
            <span className="text-[#7f8c8d]">
              (Ejemplo: Equipo 1, Equipo 2, Equipo 3, Equipo 4)
            </span>
          </p>

          <input
            type="text"
            value={nombresInput}
            onChange={(e) => setNombresInput(e.target.value)}
            className="w-full border border-[#bdc3c7] rounded px-3 py-2 text-base mb-5 focus:outline-none focus:border-[#2980b9]"
          />

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mb-6">
            <label className="text-sm font-bold text-[#2c3e50]">
              Escenario biológico y económico:
            </label>
            <select
              value={perfil}
              onChange={(e) => setPerfil(e.target.value)}
              className="border border-[#bdc3c7] rounded px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#2980b9]"
            >
              {Object.keys(config.PERFILES_DIFICULTAD).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          {aviso && (
            <div className="mb-4 p-3 rounded text-sm bg-[#fadbd8] text-[#c0392b] border border-[#e6b0aa]">
              {aviso.texto}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={iniciarJuego}
              className="bg-[#27ae60] hover:bg-[#219150] text-white font-bold px-6 py-2.5 rounded cursor-pointer"
            >
              Zarpar (Comenzar)
            </button>
            <button
              onClick={onBack}
              className="bg-[#ecf0f1] hover:bg-[#dce2e6] text-[#2c3e50] font-semibold px-5 py-2.5 rounded border border-[#bdc3c7] cursor-pointer"
            >
              ← Volver al Menú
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
    <div className="min-h-screen bg-[#f4f6f9] p-3 md:p-4 flex flex-col gap-3">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-bold text-[#2c3e50]">
          {config.TITULO_APP}
        </h1>
        <div className="flex gap-2">
          <button
            onClick={() => {
              setSimulador(null);
              setAviso(null);
            }}
            className="bg-[#27ae60] hover:bg-[#219150] text-white text-xs font-bold px-3 py-1.5 rounded cursor-pointer"
          >
            🔄 Nueva Partida
          </button>
          <button
            onClick={onBack}
            className="bg-[#34495e] hover:bg-[#2c3e50] text-white text-xs font-bold px-3 py-1.5 rounded cursor-pointer"
          >
            ← Menú Principal
          </button>
        </div>
      </div>

      {aviso && (
        <div
          className={`px-4 py-2.5 rounded border text-sm font-medium ${
            aviso.tipo === 'error'
              ? 'bg-[#fadbd8] text-[#c0392b] border-[#e6b0aa]'
              : aviso.tipo === 'success'
                ? 'bg-[#d4efdf] text-[#1e8449] border-[#a9dfbf]'
                : 'bg-[#fcf3cf] text-[#9a7d0a] border-[#f9e79f]'
          }`}
        >
          {aviso.texto}
        </div>
      )}

      {/* Top Panel: Market Info + Ecosystem Chart */}
      <div className="bg-[#ecf0f1] border-2 border-[#d5dbdb] rounded p-3 flex flex-col lg:flex-row gap-4 items-stretch">
        <div className="lg:w-[40%] flex items-center">
          <pre className="font-mono text-xs md:text-sm font-bold text-[#2c3e50] whitespace-pre-wrap leading-relaxed">
            {juegoTerminado
              ? `TEMPORADA FINALIZADA (12 MESES)\n------------------------------------\nEscenario:         ${simulador.perfil_nombre}\nPoblación final:   ${fmtInt(pobFinal)} peces\nEstado ecosistema: ${estadoEco}`
              : `MES ACTUAL: ${mesActual.toUpperCase()} (${simulador.mes_idx + 1}/${simulador.meses.length})\n---------------------------------------\nAlquiler Barco:   ${fmtEur(precioBarco)} €\nPescado (est.):   ${fmtEur(precioPescadoEst)} €/ud (dem. x${demandaIdx.toFixed(1)})\nCoste Fijo:       ${config.COSTE_FIJO_OPERATIVO} € (amarre: ${config.COSTE_FIJO_AMARRE} €)\nLínea Crédito:    ${config.LIMITE_CREDITO.toLocaleString('en-US')} € (${(config.TASA_INTERES_CREDITO * 100).toFixed(0)}% int.)\n\n* El precio final del pescado varía\n  según la captura total de este mes.`}
          </pre>
        </div>

        <div className="lg:w-[60%] bg-white border border-[#dfe6e9] rounded p-2 h-64 relative">
          <div className="text-center text-xs font-bold text-[#2c3e50] mb-1">
            {juegoTerminado
              ? 'Histórico Final: Población de Peces'
              : 'Población Confirmada (hasta el turno anterior)'}
          </div>
          {chartData.length > 0 ? (
            <div className="w-full h-[calc(100%-22px)]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 8, right: 16, left: 10, bottom: 10 }}>
                  <CartesianGrid stroke="#e5e7eb" />
                  <XAxis dataKey="mes" tick={{ fontSize: 10 }} />
                  <YAxis
                    domain={[0, Math.round(simulador.capacidad_carga * 1.1)]}
                    tickFormatter={(v) => formatearK(Number(v))}
                    tick={{ fontSize: 10 }}
                    width={46}
                  />
                  <Tooltip
                    formatter={(val) => [`${fmtInt(Number(val))} peces`, 'Población']}
                  />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <ReferenceLine
                    y={simulador.capacidad_carga}
                    stroke="#2ecc71"
                    strokeDasharray="5 5"
                    label={{
                      value: `Cap. (${formatearK(simulador.capacidad_carga)})`,
                      position: 'insideTopRight',
                      fill: '#27ae60',
                      fontSize: 10,
                    }}
                  />
                  <ReferenceLine
                    y={simulador.umbral_sostenible}
                    stroke="#f39c12"
                    strokeDasharray="2 4"
                    label={{
                      value: `Sost. (${formatearK(simulador.umbral_sostenible)})`,
                      position: 'insideTopRight',
                      fill: '#d68910',
                      fontSize: 10,
                    }}
                  />
                  <ReferenceLine
                    y={simulador.umbral_peligro}
                    stroke="#e74c3c"
                    strokeDasharray="5 5"
                    label={{
                      value: `Peligro (${formatearK(simulador.umbral_peligro)})`,
                      position: 'insideBottomRight',
                      fill: '#c0392b',
                      fontSize: 10,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="poblacion"
                    name="Población"
                    stroke="#3498db"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#3498db' }}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="w-full h-[calc(100%-22px)] flex items-center justify-center text-center text-sm text-[#7f8c8d]">
              Sin datos confirmados aún
              <br />
              (Se revelarán al cerrar el primer mes)
            </div>
          )}
        </div>
      </div>

      {/* Central Panel: Fleet Decisions */}
      <fieldset className="bg-white border border-[#bdc3c7] rounded p-3">
        <legend className="px-2 text-sm font-bold text-[#2c3e50]">
          Flota Pesquera — Escenario: {simulador.perfil_nombre} (+
          {(simulador.recargo_barco_extra * 100).toFixed(0)}% coste extra por barco &gt;{' '}
          {config.BARCOS_REF_POR_EQUIPO})
        </legend>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#dfe6e9] text-[#2c3e50]">
                <th className="py-2 px-3 text-center">Empresa</th>
                <th className="py-2 px-3 text-center">Capital</th>
                <th className="py-2 px-3 text-center">Capacidad Flota</th>
                <th className="py-2 px-3 text-center">¿Cuántos alquilas?</th>
              </tr>
            </thead>
            <tbody>
              {simulador.empresas.map((emp) => {
                const [maxBarcos, esRescate] = juegoTerminado
                  ? [0, false]
                  : simulador.obtenerMaxBarcos(emp, precioBarco);
                return (
                  <tr key={emp.nombre} className="border-b border-[#f0f3f5]">
                    <td className="py-2 px-3 text-center font-bold text-[#2980b9]">
                      {emp.nombre}
                    </td>
                    <td
                      className={`py-2 px-3 text-center font-bold ${
                        emp.dinero >= 0 ? 'text-[#27ae60]' : 'text-[#e74c3c]'
                      }`}
                    >
                      {fmtEur(emp.dinero)} €
                    </td>
                    <td
                      className={`py-2 px-3 text-center ${
                        esRescate ? 'text-[#d35400] font-semibold' : 'text-[#7f8c8d]'
                      }`}
                    >
                      {juegoTerminado
                        ? 'Fin'
                        : esRescate
                          ? 'Rescate: 0 o 1'
                          : `Máx: ${maxBarcos}`}
                    </td>
                    <td className="py-2 px-3 text-center">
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
                        className="w-24 border border-[#bdc3c7] rounded px-2 py-1 text-center text-sm disabled:bg-[#ecf0f1]"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex justify-center">
          <button
            disabled={juegoTerminado}
            onClick={procesarTurno}
            className="bg-[#3498db] hover:bg-[#2980b9] disabled:bg-[#95a5a6] text-white font-bold px-6 py-2 rounded cursor-pointer disabled:cursor-not-allowed"
          >
            PESCAR Y AVANZAR MES
          </button>
        </div>
      </fieldset>

      {/* Bottom Panel: Console Log */}
      <div className="flex-1 min-h-[220px] flex flex-col">
        <pre
          ref={logRef}
          className="flex-1 bg-[#2c3e50] text-[#ecf0f1] font-mono text-xs md:text-sm p-3 rounded overflow-y-auto whitespace-pre-wrap max-h-80"
        >
          {logText || 'Consola lista. Asigna el número de barcos y pulsa "PESCAR Y AVANZAR MES".'}
        </pre>
      </div>
    </div>
  );
}
