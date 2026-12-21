import React, { useEffect, useRef, useState } from 'react';
import * as config from '../inmobiliario/config';
import {
  fmtEur,
  SimuladorInmobiliario,
} from '../inmobiliario/simulador';
import {
  CapitalChart,
  exportContainerSvgToPng,
  IpcChart,
  PiramideChart,
  RentabilidadChart,
} from './RealEstateCharts';

interface FilaInput {
  b: string;
  m: string;
  a: string;
}

export function RealEstateSimulator({ onBack }: { onBack: () => void }) {
  const [nombresInput, setNombresInput] = useState(
    'Constructora A, Constructora B, Constructora C',
  );
  const [simulador, setSimulador] = useState<SimuladorInmobiliario | null>(null);
  const [, setVersion] = useState(0);
  const [inputs, setInputs] = useState<Record<string, FilaInput>>({});
  const [logText, setLogText] = useState('');
  const [aviso, setAviso] = useState<{
    tipo: 'error' | 'info' | 'success';
    texto: string;
  } | null>(null);

  // Auxiliary "windows" (toggled panels matching Tkinter Toplevels)
  const [showIpc, setShowIpc] = useState(true);
  const [showRentabilidad, setShowRentabilidad] = useState(true);
  const [showPiramide, setShowPiramide] = useState(false);
  const [showTimer, setShowTimer] = useState(false);

  // Final screen chart modals
  const [showFinalCapital, setShowFinalCapital] = useState(false);
  const [showFinalPiramide, setShowFinalPiramide] = useState(false);

  // Timer state
  const [tiempoLimiteSeg, setTiempoLimiteSeg] = useState(
    config.TEMPORIZADOR_SEGUNDOS_INICIALES,
  );
  const [tiempoRestanteSeg, setTiempoRestanteSeg] = useState(
    config.TEMPORIZADOR_SEGUNDOS_INICIALES,
  );
  const [timerActivo, setTimerActivo] = useState(false);
  const [timerAgotado, setTimerAgotado] = useState(false);
  const [autoIniciarTurno, setAutoIniciarTurno] = useState(false);
  const [bloquearAlAcabar, setBloquearAlAcabar] = useState(false);
  const [minutosInput, setMinutosInput] = useState(
    String(Math.max(1, Math.floor(config.TEMPORIZADOR_SEGUNDOS_INICIALES / 60))),
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [logText]);

  useEffect(() => {
    if (!timerActivo) return;
    const id = window.setInterval(() => {
      setTiempoRestanteSeg((prev) => {
        if (prev <= 1) {
          setTimerActivo(false);
          setTimerAgotado(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerActivo]);

  const resetInputs = (sim: SimuladorInmobiliario) => {
    const next: Record<string, FilaInput> = {};
    for (const emp of sim.empresas) {
      next[emp.nombre] = { b: '0', m: '0', a: '0' };
    }
    setInputs(next);
  };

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
        texto: `No puede haber empresas con el mismo nombre: ${duplicados.join(', ')}.`,
      });
      return;
    }

    const sim = new SimuladorInmobiliario(nombres);
    resetInputs(sim);
    setLogText('');
    setAviso(null);
    setTiempoLimiteSeg(config.TEMPORIZADOR_SEGUNDOS_INICIALES);
    setTiempoRestanteSeg(config.TEMPORIZADOR_SEGUNDOS_INICIALES);
    setTimerActivo(false);
    setTimerAgotado(false);
    setShowIpc(true);
    setShowRentabilidad(true);
    setShowPiramide(false);
    setShowTimer(false);
    setShowFinalCapital(false);
    setShowFinalPiramide(false);
    setSimulador(sim);
  };

  const handleCargarJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const { simulador: sim, fechaGuardado } =
          SimuladorInmobiliario.fromJSON(parsed);
        resetInputs(sim);
        setLogText(
          sim.historial_log.length
            ? `${sim.historial_log.join('\n\n')}\n\n`
            : '',
        );
        setTiempoLimiteSeg(config.TEMPORIZADOR_SEGUNDOS_INICIALES);
        setTiempoRestanteSeg(config.TEMPORIZADOR_SEGUNDOS_INICIALES);
        setTimerActivo(false);
        setTimerAgotado(false);
        setShowFinalCapital(false);
        setShowFinalPiramide(false);
        setSimulador(sim);
        setAviso({
          tipo: 'success',
          texto: `Partida restaurada con éxito. Guardada el: ${fechaGuardado}`,
        });
      } catch (err) {
        setAviso({
          tipo: 'error',
          texto: `No se pudo cargar la partida: ${err instanceof Error ? err.message : String(err)}`,
        });
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const guardarPartida = () => {
    if (!simulador) return;
    try {
      const json = JSON.stringify(simulador.toJSON(), null, 4);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const filename = simulador.nombreArchivoGuardado();
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      setAviso({
        tipo: 'success',
        texto: `Partida guardada correctamente como: ${filename}`,
      });
    } catch (err) {
      setAviso({
        tipo: 'error',
        texto: `No se pudo guardar la partida: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  };

  const exportarInforme = () => {
    if (!simulador) return;
    const contenido = simulador.generarInformeTexto();
    const blob = new Blob([contenido], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = SimuladorInmobiliario.exportNombreInforme();
    a.click();
    URL.revokeObjectURL(url);
    setAviso({
      tipo: 'success',
      texto: 'El informe se ha descargado correctamente.',
    });
  };

  const procesarTurno = () => {
    if (!simulador) return;
    setAviso(null);
    const decisiones: Array<{
      emp: (typeof simulador.empresas)[number];
      b: number;
      m: number;
      a: number;
    }> = [];

    for (const emp of simulador.empresas) {
      if (emp.quebrada) continue;
      const row = inputs[emp.nombre] ?? { b: '0', m: '0', a: '0' };
      const isValidInt = (s: string) => /^\d+$/.test(s.trim());
      if (!isValidInt(row.b) || !isValidInt(row.m) || !isValidInt(row.a)) {
        setAviso({
          tipo: 'error',
          texto: `Valores inválidos en ${emp.nombre}. Introduce enteros no negativos.`,
        });
        return;
      }
      const b = Number.parseInt(row.b.trim(), 10);
      const m = Number.parseInt(row.m.trim(), 10);
      const a = Number.parseInt(row.a.trim(), 10);
      try {
        simulador.validarDecisionConstruccion(emp, b, m, a);
      } catch (err) {
        setAviso({
          tipo: 'error',
          texto: err instanceof Error ? err.message : String(err),
        });
        return;
      }
      decisiones.push({ emp, b, m, a });
    }

    setTimerActivo(false);
    for (const { emp, b, m, a } of decisiones) {
      simulador.aplicarDecisionConstruccion(emp, b, m, a);
    }

    const log = simulador.resolverMercado();
    setLogText((prev) => `${prev}${log}\n`);
    resetInputs(simulador);
    setVersion((v) => v + 1);

    const todasQuebradas = simulador.empresas.every((e) => e.quebrada);
    if (simulador.turno_actual < config.MAX_TURNOS && !todasQuebradas) {
      setTiempoRestanteSeg(tiempoLimiteSeg);
      setTimerAgotado(false);
      setTimerActivo(autoIniciarTurno);
    } else if (todasQuebradas && simulador.turno_actual < config.MAX_TURNOS) {
      setAviso({
        tipo: 'info',
        texto:
          'Fin anticipado: todas las empresas han quebrado. Se muestra el resumen final.',
      });
    }
  };

  const abrirTodasVentanas = () => {
    setShowIpc(true);
    setShowRentabilidad(true);
    setShowPiramide(true);
    setShowTimer(true);
  };

  const aplicarMinutos = () => {
    const mins = Number.parseInt(minutosInput, 10);
    if (Number.isNaN(mins) || mins < 1 || mins > 120) {
      setAviso({
        tipo: 'error',
        texto: 'Introduce entre 1 y 120 minutos.',
      });
      return;
    }
    const segs = mins * 60;
    setTimerActivo(false);
    setTimerAgotado(false);
    setTiempoLimiteSeg(segs);
    setTiempoRestanteSeg(segs);
  };

  const ajustarTiempo = (delta: number) => {
    const nuevoLimite = Math.max(30, tiempoLimiteSeg + delta);
    const nuevoRestante = Math.max(0, tiempoRestanteSeg + delta);
    setTiempoLimiteSeg(nuevoLimite);
    setTiempoRestanteSeg(nuevoRestante);
    setTimerAgotado(nuevoRestante === 0);
  };

  if (!simulador) {
    return (
      <div className="min-h-screen bg-[#f4f6f9] flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-xl bg-white border border-[#dfe6e9] rounded shadow-sm p-8 text-center">
          <h1 className="text-2xl font-bold text-[#2c3e50] mb-4">
            🏢 SIMULADOR INMOBILIARIO Y FINANCIERO
          </h1>
          <p className="text-sm text-[#2c3e50] mb-4">
            Introduce los nombres de las empresas (separados por comas):
          </p>
          <input
            type="text"
            value={nombresInput}
            onChange={(e) => setNombresInput(e.target.value)}
            className="w-full border border-[#bdc3c7] rounded px-3 py-2 text-base mb-5 focus:outline-none focus:border-[#2980b9]"
          />

          {aviso && (
            <div className="mb-4 p-3 rounded text-sm bg-[#fadbd8] text-[#c0392b] border border-[#e6b0aa]">
              {aviso.texto}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={iniciarJuego}
              className="bg-[#27ae60] hover:bg-[#219150] text-white font-bold px-5 py-2.5 rounded cursor-pointer"
            >
              Comenzar Simulación
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="bg-[#8e44ad] hover:bg-[#732d91] text-white font-bold px-5 py-2.5 rounded cursor-pointer"
            >
              📂 Cargar Partida Guardada
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleCargarJSON}
              className="hidden"
            />
          </div>

          <button
            onClick={onBack}
            className="mt-5 bg-[#ecf0f1] hover:bg-[#dce2e6] text-[#2c3e50] font-semibold px-5 py-2 rounded border border-[#bdc3c7] text-sm cursor-pointer"
          >
            ← Volver al Menú Principal
          </button>
        </div>
      </div>
    );
  }

  const todasQuebradas = simulador.empresas.every((e) => e.quebrada);
  const juegoTerminado =
    simulador.turno_actual >= config.MAX_TURNOS || todasQuebradas;
  const [demandaNeta] = simulador.estimarDemandaYCostes();
  const bloqueado = timerAgotado && bloquearAlAcabar;
  const minutosDisp = Math.floor(tiempoRestanteSeg / 60);
  const segundosDisp = tiempoRestanteSeg % 60;
  const ratioTimer = tiempoRestanteSeg / Math.max(1, tiempoLimiteSeg);

  if (juegoTerminado) {
    const ranking = simulador.obtenerRanking();
    return (
      <div className="min-h-screen bg-[#f4f6f9] p-4 md:p-6 flex flex-col gap-4">
        <div className="bg-[#d4efdf] border-2 border-[#a9dfbf] text-[#1e8449] font-bold text-center py-2.5 px-4 rounded">
          🏁 SIMULACIÓN FINALIZADA — RESUMEN Y CLASIFICACIÓN FINAL
        </div>

        <div className="bg-[#ecf0f1] border border-[#bdc3c7] rounded p-3 font-mono text-xs md:text-sm text-[#2c3e50]">
          --- CIERRE AÑO {simulador.ano_actual} ({simulador.turno_actual} turnos
          completados) ---
          <br />
          Población Final: {fmtEur(Math.trunc(simulador.cohortes.reduce((a, b) => a + b, 0)))}{' '}
          hab. | Poder Adquisitivo Final: {simulador.poder_adquisitivo.toFixed(2)}{' '}
          | IPC Final: {simulador.ipc_actual.toFixed(1)}
        </div>

        {aviso && (
          <div
            className={`px-4 py-2 rounded border text-sm ${
              aviso.tipo === 'success'
                ? 'bg-[#d4efdf] text-[#1e8449] border-[#a9dfbf]'
                : aviso.tipo === 'error'
                  ? 'bg-[#fadbd8] text-[#c0392b] border-[#e6b0aa]'
                  : 'bg-[#fcf3cf] text-[#9a7d0a] border-[#f9e79f]'
            }`}
          >
            {aviso.texto}
          </div>
        )}

        <div className="bg-white border border-[#bdc3c7] rounded p-4 shadow-sm">
          <h2 className="text-xl font-bold text-center text-[#2c3e50] mb-4">
            🏆 FIN DE LA SIMULACIÓN ({simulador.turno_actual * config.PASO_ANIOS}{' '}
            AÑOS) 🏆
          </h2>

          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-[#2c3e50]">
              <thead>
                <tr className="bg-[#bdc3c7] text-[#2c3e50]">
                  <th className="border border-[#7f8c8d] px-3 py-2">Pos</th>
                  <th className="border border-[#7f8c8d] px-3 py-2">Empresa</th>
                  <th className="border border-[#7f8c8d] px-3 py-2">Capital Final</th>
                  <th className="border border-[#7f8c8d] px-3 py-2">Rentabilidad Media</th>
                  <th className="border border-[#7f8c8d] px-3 py-2">Casas Construidas</th>
                  <th className="border border-[#7f8c8d] px-3 py-2">Casas Vendidas</th>
                  <th className="border border-[#7f8c8d] px-3 py-2">Estado</th>
                </tr>
              </thead>
              <tbody>
                {ranking.map((emp, i) => {
                  const histR = emp.historial_rentabilidad.slice(1);
                  const rentMedia =
                    histR.reduce((a, b) => a + b, 0) / Math.max(1, histR.length);
                  return (
                    <tr key={emp.nombre} className="text-center">
                      <td className="border border-[#dfe6e9] px-3 py-2">{i + 1}</td>
                      <td
                        className="border border-[#dfe6e9] px-3 py-2 font-bold"
                        style={{ color: emp.color }}
                      >
                        {emp.nombre}
                      </td>
                      <td className="border border-[#dfe6e9] px-3 py-2">
                        {fmtEur(emp.dinero)} €
                      </td>
                      <td className="border border-[#dfe6e9] px-3 py-2">
                        {rentMedia.toFixed(1)} %
                      </td>
                      <td className="border border-[#dfe6e9] px-3 py-2">
                        {emp.total_construidas}
                      </td>
                      <td className="border border-[#dfe6e9] px-3 py-2">
                        {emp.total_vendidas}
                      </td>
                      <td
                        className={`border border-[#dfe6e9] px-3 py-2 font-bold ${
                          emp.quebrada ? 'text-[#c0392b]' : 'text-[#27ae60]'
                        }`}
                      >
                        {emp.quebrada ? 'QUEBRADA' : 'ACTIVA'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap justify-center gap-2.5 mt-5">
            <button
              onClick={() => setShowFinalCapital((v) => !v)}
              className="bg-[#8e44ad] hover:bg-[#732d91] text-white font-bold px-4 py-2 rounded text-sm cursor-pointer"
            >
              📈 Ver gráfico de capital
            </button>
            <button
              onClick={() => setShowFinalPiramide((v) => !v)}
              className="bg-[#16a085] hover:bg-[#117a65] text-white font-bold px-4 py-2 rounded text-sm cursor-pointer"
            >
              👥 Ver pirámide final
            </button>
            <button
              onClick={exportarInforme}
              className="bg-[#2980b9] hover:bg-[#21618c] text-white font-bold px-4 py-2 rounded text-sm cursor-pointer"
            >
              📄 Exportar Informe Final (TXT)
            </button>
            <button
              onClick={() => {
                setSimulador(null);
                setAviso(null);
              }}
              className="bg-[#27ae60] hover:bg-[#219150] text-white font-bold px-4 py-2 rounded text-sm cursor-pointer"
            >
              🔄 Jugar de Nuevo
            </button>
            <button
              onClick={onBack}
              className="bg-[#c0392b] hover:bg-[#962d22] text-white font-bold px-4 py-2 rounded text-sm cursor-pointer"
            >
              ← Menú Principal
            </button>
          </div>

          {(showFinalCapital || showFinalPiramide) && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mt-5">
              {showFinalCapital && (
                <div className="flex flex-col gap-2">
                  <CapitalChart
                    simulador={simulador}
                    svgId="final-capital-chart"
                  />
                  <button
                    onClick={() =>
                      exportContainerSvgToPng(
                        'final-capital-chart',
                        `historial_dinero_${Date.now()}.png`,
                      )
                    }
                    className="self-end bg-[#ecf0f1] hover:bg-[#dce2e6] text-[#2c3e50] border border-[#bdc3c7] text-xs font-semibold px-3 py-1 rounded cursor-pointer"
                  >
                    ⬇ Descargar PNG Capital
                  </button>
                </div>
              )}
              {showFinalPiramide && (
                <div className="flex flex-col gap-2">
                  <PiramideChart
                    simulador={simulador}
                    svgId="final-piramide-chart"
                  />
                  <button
                    onClick={() =>
                      exportContainerSvgToPng(
                        'final-piramide-chart',
                        `piramide_demografica_${simulador.ano_actual}.png`,
                      )
                    }
                    className="self-end bg-[#ecf0f1] hover:bg-[#dce2e6] text-[#2c3e50] border border-[#bdc3c7] text-xs font-semibold px-3 py-1 rounded cursor-pointer"
                  >
                    ⬇ Descargar PNG Pirámide
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f4f6f9] p-3 md:p-4 flex flex-col gap-3">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-bold text-[#2c3e50]">
          {config.TITULO_APP}
        </h1>
        <div className="flex gap-2">
          <button
            onClick={guardarPartida}
            className="bg-[#34495e] hover:bg-[#2c3e50] text-white text-xs font-bold px-3 py-1.5 rounded cursor-pointer"
          >
            💾 Guardar Partida
          </button>
          <button
            onClick={() => {
              setSimulador(null);
              setAviso(null);
            }}
            className="bg-[#27ae60] hover:bg-[#219150] text-white text-xs font-bold px-3 py-1.5 rounded cursor-pointer"
          >
            🔄 Nueva
          </button>
          <button
            onClick={onBack}
            className="bg-[#ecf0f1] hover:bg-[#dce2e6] text-[#2c3e50] border border-[#bdc3c7] text-xs font-bold px-3 py-1.5 rounded cursor-pointer"
          >
            ← Menú
          </button>
        </div>
      </div>

      {/* News Banner */}
      <div className="bg-[#fcf3cf] border-2 border-[#f39c12]/40 text-[#d35400] font-bold text-sm px-4 py-2 rounded text-center">
        📰 NOTICIA DEL TURNO: {simulador.evento_anunciado[0].toUpperCase()}
      </div>

      {aviso && (
        <div
          className={`px-4 py-2 rounded border text-sm font-medium ${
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

      {/* Market Stats Panel */}
      <div className="bg-[#ecf0f1] border-2 border-[#d5dbdb] rounded px-4 py-3 font-mono text-xs md:text-sm text-[#2c3e50] whitespace-pre-wrap">
        {`--- AÑO ${simulador.ano_actual} (Turno ${simulador.turno_actual + 1}/${config.MAX_TURNOS}) ---\n`}
        {`Población: ${fmtEur(Math.trunc(simulador.cohortes.reduce((a, b) => a + b, 0)))} | Poder Adq: ${simulador.poder_adquisitivo.toFixed(2)} | IPC: ${simulador.ipc_actual.toFixed(1)}\n`}
        {`DEMANDA NETA: ${fmtEur(demandaNeta)} casas\n`}
        {`Costes base/unidad: Baja ${fmtEur(simulador.costes_actuales.Baja)}€ | Media ${fmtEur(simulador.costes_actuales.Media)}€ | Alta ${fmtEur(simulador.costes_actuales.Alta)}€`}
      </div>

      {/* Decision Table */}
      <fieldset className="bg-white border border-[#bdc3c7] rounded p-3">
        <legend className="px-2 text-sm font-bold text-[#2c3e50]">
          Decisiones de Construcción e Inventario (IBI y Mantenimiento)
        </legend>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#dfe6e9] text-[#2c3e50]">
                <th className="py-2 px-2 text-left">Empresa y Stock</th>
                <th className="py-2 px-2 text-center">Capital Disponible</th>
                <th className="py-2 px-2 text-center">Nuevas Baja</th>
                <th className="py-2 px-2 text-center">Nuevas Media</th>
                <th className="py-2 px-2 text-center">Nuevas Alta</th>
              </tr>
            </thead>
            <tbody>
              {simulador.empresas.map((emp) => {
                const row = inputs[emp.nombre] ?? { b: '0', m: '0', a: '0' };
                const rowDisabled = emp.quebrada || bloqueado;
                return (
                  <tr key={emp.nombre} className="border-b border-[#f0f3f5]">
                    <td className="py-2 px-2">
                      {emp.quebrada ? (
                        <div className="text-xs font-bold text-[#7f8c8d]">
                          ❌ {emp.nombre} — QUEBRADA / ELIMINADA
                        </div>
                      ) : (
                        <div className="text-xs leading-snug">
                          <div
                            className="font-bold text-sm"
                            style={{ color: emp.color }}
                          >
                            🏢 {emp.nombre}
                          </div>
                          <div className="text-[#555]">
                            Stock: {emp.stock_b}B | {emp.stock_m}M | {emp.stock_a}A
                          </div>
                          {emp.turnos_negativo > 0 && (
                            <div className="text-[#c0392b] font-semibold">
                              ⚠️ Capital negativo ({emp.turnos_negativo}/
                              {config.TURNOS_NEGATIVO_QUIEBRA})
                            </div>
                          )}
                          {emp.prestamo_pendiente > 0 && (
                            <div className="text-[#2980b9]">
                              💳 Préstamo pendiente: {fmtEur(emp.prestamo_pendiente)}€
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td
                      className={`py-2 px-2 text-center font-bold ${
                        emp.dinero < 0 ? 'text-[#c0392b]' : 'text-[#27ae60]'
                      }`}
                    >
                      {fmtEur(emp.dinero)} €
                    </td>
                    {(['b', 'm', 'a'] as const).map((field) => (
                      <td key={field} className="py-2 px-2 text-center">
                        <input
                          type="number"
                          min={0}
                          disabled={rowDisabled}
                          value={emp.quebrada ? '0' : row[field]}
                          onChange={(e) =>
                            setInputs((prev) => ({
                              ...prev,
                              [emp.nombre]: { ...row, [field]: e.target.value },
                            }))
                          }
                          className="w-20 border border-[#bdc3c7] rounded px-2 py-1 text-center disabled:bg-[#ecf0f1]"
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Action Buttons */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            disabled={bloqueado}
            onClick={procesarTurno}
            className="bg-[#e74c3c] hover:bg-[#c0392b] disabled:bg-[#95a5a6] text-white font-bold px-4 py-2 rounded text-xs md:text-sm cursor-pointer disabled:cursor-not-allowed"
          >
            ▶ RESOLVER MERCADO (AVANZAR 5 AÑOS)
          </button>
          <button
            onClick={() => setShowIpc((v) => !v)}
            className={`text-white font-bold px-3 py-2 rounded text-xs cursor-pointer ${
              showIpc ? 'bg-[#1f618d]' : 'bg-[#2980b9] hover:bg-[#1f618d]'
            }`}
          >
            📉 IPC
          </button>
          <button
            onClick={() => setShowRentabilidad((v) => !v)}
            className={`text-white font-bold px-3 py-2 rounded text-xs cursor-pointer ${
              showRentabilidad ? 'bg-[#6c3483]' : 'bg-[#8e44ad] hover:bg-[#6c3483]'
            }`}
          >
            📊 Rentabilidad
          </button>
          <button
            onClick={() => setShowPiramide((v) => !v)}
            className={`text-white font-bold px-3 py-2 rounded text-xs cursor-pointer ${
              showPiramide ? 'bg-[#117a65]' : 'bg-[#16a085] hover:bg-[#117a65]'
            }`}
          >
            👥 Pirámide Demográfica
          </button>
          <button
            onClick={() => setShowTimer((v) => !v)}
            className={`text-white font-bold px-3 py-2 rounded text-xs cursor-pointer ${
              showTimer ? 'bg-[#a04000]' : 'bg-[#d35400] hover:bg-[#a04000]'
            }`}
          >
            ⏱ Temporizador
          </button>
          <button
            onClick={abrirTodasVentanas}
            className="bg-[#2980b9] hover:bg-[#1f618d] text-white font-bold px-3 py-2 rounded text-xs cursor-pointer"
          >
            🪟 Mostrar Todas
          </button>
        </div>
      </fieldset>

      {/* Auxiliary Windows Grid */}
      {(showIpc || showRentabilidad || showPiramide || showTimer) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {showIpc && <IpcChart simulador={simulador} />}
          {showRentabilidad && <RentabilidadChart simulador={simulador} />}
          {showPiramide && <PiramideChart simulador={simulador} />}
          {showTimer && (
            <div className="bg-white border border-[#dfe6e9] rounded p-4 flex flex-col justify-between">
              <div className="text-center">
                <div className="text-sm font-bold text-[#2c3e50] mb-1">
                  ⏱ TIEMPO PARA TOMAR DECISIONES
                </div>
                <div className="text-xs font-semibold text-[#34495e]">
                  AÑO {simulador.ano_actual} · TURNO{' '}
                  {Math.min(simulador.turno_actual + 1, config.MAX_TURNOS)}/
                  {config.MAX_TURNOS}
                </div>
                <div
                  className={`text-5xl font-bold my-2 font-mono ${
                    tiempoRestanteSeg <= 30 ? 'text-[#c0392b]' : 'text-[#27ae60]'
                  }`}
                >
                  {String(minutosDisp).padStart(2, '0')}:
                  {String(segundosDisp).padStart(2, '0')}
                </div>
                <div className="w-full h-5 bg-[#dfe6e9] border border-[#bdc3c7] rounded overflow-hidden my-2">
                  <div
                    className={`h-full transition-all ${
                      ratioTimer > 0.25 ? 'bg-[#27ae60]' : 'bg-[#e74c3c]'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, ratioTimer * 100))}%` }}
                  />
                </div>
                <div className="text-xs text-[#2c3e50] mb-3">
                  {timerAgotado
                    ? '¡TIEMPO AGOTADO!'
                    : timerActivo
                      ? 'Temporizador en marcha'
                      : 'Temporizador detenido'}
                </div>
              </div>

              <div className="flex flex-wrap justify-center gap-2 mb-3">
                <button
                  onClick={() => {
                    if (timerActivo) {
                      setTimerActivo(false);
                    } else {
                      if (tiempoRestanteSeg <= 0) {
                        setTiempoRestanteSeg(tiempoLimiteSeg);
                        setTimerAgotado(false);
                      }
                      setTimerActivo(true);
                    }
                  }}
                  className={`text-white text-xs font-bold px-4 py-1.5 rounded cursor-pointer ${
                    timerActivo ? 'bg-[#e67e22]' : 'bg-[#27ae60]'
                  }`}
                >
                  {timerActivo ? '⏸ Pausar' : '▶ Iniciar'}
                </button>
                <button
                  onClick={() => {
                    setTimerActivo(false);
                    setTimerAgotado(false);
                    setTiempoRestanteSeg(tiempoLimiteSeg);
                  }}
                  className="bg-[#ecf0f1] border border-[#bdc3c7] text-xs px-3 py-1.5 rounded cursor-pointer"
                >
                  ↺ Reiniciar
                </button>
                <button
                  onClick={() => ajustarTiempo(30)}
                  className="bg-[#ecf0f1] border border-[#bdc3c7] text-xs px-3 py-1.5 rounded cursor-pointer"
                >
                  +30 s
                </button>
                <button
                  onClick={() => ajustarTiempo(-30)}
                  className="bg-[#ecf0f1] border border-[#bdc3c7] text-xs px-3 py-1.5 rounded cursor-pointer"
                >
                  -30 s
                </button>
              </div>

              <div className="text-xs text-[#2c3e50] flex flex-col gap-1 mb-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoIniciarTurno}
                    onChange={(e) => setAutoIniciarTurno(e.target.checked)}
                  />
                  Iniciar automáticamente en cada turno
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bloquearAlAcabar}
                    onChange={(e) => setBloquearAlAcabar(e.target.checked)}
                  />
                  Bloquear las decisiones al terminar el tiempo
                </label>
              </div>

              <div className="flex items-center justify-center gap-2 text-xs">
                <span>Duración (minutos):</span>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={minutosInput}
                  onChange={(e) => setMinutosInput(e.target.value)}
                  className="w-16 border border-[#bdc3c7] rounded px-2 py-1 text-center"
                />
                <button
                  onClick={aplicarMinutos}
                  className="bg-[#ecf0f1] border border-[#bdc3c7] px-3 py-1 rounded cursor-pointer"
                >
                  Aplicar
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Console Log */}
      <pre
        ref={logRef}
        className="bg-[#2d3436] text-[#dfe6e9] font-mono text-xs md:text-sm p-3 rounded overflow-y-auto whitespace-pre-wrap min-h-[180px] max-h-72"
      >
        {logText ||
          'Consola lista. Introduce las viviendas a construir por cada empresa y pulsa "RESOLVER MERCADO".'}
      </pre>
    </div>
  );
}
