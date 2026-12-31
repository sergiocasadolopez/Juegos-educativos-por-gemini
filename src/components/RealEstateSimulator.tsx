import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Building2,
  Clock,
  Download,
  FileText,
  FolderOpen,
  LayoutGrid,
  Newspaper,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  TrendingUp,
  Users,
} from 'lucide-react';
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
import { ProjectorToggleButton } from './ProjectorMode';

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

  // Auxiliary panels
  const [showIpc, setShowIpc] = useState(true);
  const [showRentabilidad, setShowRentabilidad] = useState(true);
  const [showPiramide, setShowPiramide] = useState(false);
  const [showTimer, setShowTimer] = useState(false);

  // Final screen chart toggles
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
            <div className="w-11 h-11 rounded-xl bg-[#ECFDF5] text-[#059669] flex items-center justify-center">
              <Building2 className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-bold text-[#0F172A]">
              Simulador Inmobiliario (Modo local)
            </h1>
            <p className="text-sm text-[#64748B]">
              Introduce los nombres de las empresas separados por comas:
            </p>
          </div>

          <input
            type="text"
            value={nombresInput}
            onChange={(e) => setNombresInput(e.target.value)}
            className="w-full border border-[#CBD5E1] rounded-xl px-3.5 py-2.5 text-base text-[#0F172A] focus:outline-none focus:border-[#059669]"
          />

          {aviso && (
            <div className={`p-3 rounded-lg text-sm border ${noticeClass}`}>
              {aviso.texto}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={iniciarJuego}
              className="min-h-[44px] inline-flex items-center gap-2 bg-[#059669] hover:bg-[#047857] text-white font-semibold px-5 py-2.5 rounded-xl cursor-pointer transition-colors text-sm"
            >
              <Play className="w-4 h-4" />
              Comenzar simulación
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] inline-flex items-center gap-2 bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] font-semibold px-5 py-2.5 rounded-xl cursor-pointer transition-colors text-sm"
            >
              <FolderOpen className="w-4 h-4" />
              Cargar partida (.json)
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
            className="self-center inline-flex items-center gap-2 text-[#475569] hover:text-[#0F172A] font-medium px-4 py-2 text-sm cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Volver al menú principal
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
  const poblacionActual = Math.trunc(
    simulador.cohortes.reduce((a, b) => a + b, 0),
  );

  if (juegoTerminado) {
    const ranking = simulador.obtenerRanking();
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
        <header className="bg-white border-b border-[#E2E8F0] px-4 md:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="text-base md:text-lg font-bold text-[#0F172A] truncate">
              Simulación finalizada · {simulador.turno_actual * config.PASO_ANIOS} años
            </h1>
            <span className="hidden sm:inline text-xs font-mono text-[#64748B] whitespace-nowrap">
              · Año {simulador.ano_actual}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ProjectorToggleButton />
            <button
              onClick={() => {
                setSimulador(null);
                setAviso(null);
              }}
              className="inline-flex items-center gap-1.5 bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Jugar de nuevo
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

        <main className="w-full max-w-6xl mx-auto p-4 md:p-6 flex flex-col gap-5">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-sm">
              <div className="text-xs text-[#64748B] font-medium">Año de cierre</div>
              <div className="text-2xl font-mono font-bold text-[#0F172A] mt-0.5 tabular-nums">
                {simulador.ano_actual}
              </div>
            </div>
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-sm">
              <div className="text-xs text-[#64748B] font-medium">Población final</div>
              <div className="text-2xl font-mono font-bold text-[#0F172A] mt-0.5 tabular-nums">
                {fmtEur(poblacionActual)}
              </div>
            </div>
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-sm">
              <div className="text-xs text-[#64748B] font-medium">Poder adquisitivo</div>
              <div className="text-2xl font-mono font-bold text-[#0F172A] mt-0.5 tabular-nums">
                {simulador.poder_adquisitivo.toFixed(2)}
              </div>
            </div>
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-sm">
              <div className="text-xs text-[#64748B] font-medium">IPC final</div>
              <div className="text-2xl font-mono font-bold text-[#0284C7] mt-0.5 tabular-nums">
                {simulador.ipc_actual.toFixed(1)}
              </div>
            </div>
          </div>

          {aviso && (
            <div className={`px-4 py-2.5 rounded-lg border text-sm font-medium ${noticeClass}`}>
              {aviso.texto}
            </div>
          )}

          <section className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#0F172A]">
                Clasificación final
              </h2>
              <button
                onClick={exportarInforme}
                className="inline-flex items-center gap-1.5 bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer transition-colors"
              >
                <FileText className="w-3.5 h-3.5" />
                Exportar informe (.txt)
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569] text-xs uppercase tracking-wider">
                    <th className="py-3 px-4 text-center">Pos</th>
                    <th className="py-3 px-4 text-left">Empresa</th>
                    <th className="py-3 px-4 text-right">Capital final</th>
                    <th className="py-3 px-4 text-right">Rent. media</th>
                    <th className="py-3 px-4 text-right">Construidas</th>
                    <th className="py-3 px-4 text-right">Vendidas</th>
                    <th className="py-3 px-4 text-center">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {ranking.map((emp, i) => {
                    const histR = emp.historial_rentabilidad.slice(1);
                    const rentMedia =
                      histR.reduce((a, b) => a + b, 0) / Math.max(1, histR.length);
                    return (
                      <tr key={emp.nombre} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4 text-center font-mono font-semibold text-[#64748B] tabular-nums">
                          {i + 1}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: emp.color }}
                            />
                            <span className="font-semibold text-[#0F172A]">
                              {emp.nombre}
                            </span>
                          </div>
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                            emp.dinero < 0 ? 'text-[#DC2626]' : 'text-[#059669]'
                          }`}
                        >
                          {fmtEur(emp.dinero)} €
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[#334155] tabular-nums">
                          {rentMedia.toFixed(1)}%
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[#334155] tabular-nums">
                          {emp.total_construidas}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[#334155] tabular-nums">
                          {emp.total_vendidas}
                        </td>
                        <td
                          className={`py-3 px-4 text-center text-xs font-semibold ${
                            emp.quebrada ? 'text-[#DC2626]' : 'text-[#059669]'
                          }`}
                        >
                          {emp.quebrada ? 'Quebrada' : 'Activa'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setShowFinalCapital((v) => !v)}
              className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg border cursor-pointer transition-colors ${
                showFinalCapital
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white text-[#334155] border-[#E2E8F0] hover:bg-[#F8FAFC]'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              Capital
            </button>
            <button
              onClick={() => setShowFinalPiramide((v) => !v)}
              className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg border cursor-pointer transition-colors ${
                showFinalPiramide
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white text-[#334155] border-[#E2E8F0] hover:bg-[#F8FAFC]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Pirámide final
            </button>
          </div>

          {(showFinalCapital || showFinalPiramide) && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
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
                    className="self-end inline-flex items-center gap-1.5 bg-white hover:bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] text-xs font-medium px-3 py-1.5 rounded-lg cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Descargar PNG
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
                    className="self-end inline-flex items-center gap-1.5 bg-white hover:bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] text-xs font-medium px-3 py-1.5 rounded-lg cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Descargar PNG
                  </button>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Top Header */}
      <header className="bg-white border-b border-[#E2E8F0] px-4 md:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-base md:text-lg font-bold text-[#0F172A] truncate">
            {config.TITULO_APP}
          </h1>
          <span className="hidden sm:inline text-xs font-mono text-[#64748B] whitespace-nowrap">
            · Año {simulador.ano_actual} · Turno {simulador.turno_actual + 1}/
            {config.MAX_TURNOS}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <ProjectorToggleButton />
          <button
            onClick={guardarPartida}
            className="inline-flex items-center gap-1.5 bg-white hover:bg-[#F8FAFC] text-[#0F172A] border border-[#E2E8F0] text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            Guardar
          </button>
          <button
            onClick={() => {
              setSimulador(null);
              setAviso(null);
            }}
            className="inline-flex items-center gap-1.5 bg-white hover:bg-[#F8FAFC] text-[#0F172A] border border-[#E2E8F0] text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Nueva
          </button>
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 bg-white hover:bg-[#F8FAFC] text-[#0F172A] border border-[#E2E8F0] text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Menú
          </button>
        </div>
      </header>

      <main className="w-full max-w-[1440px] mx-auto p-4 md:p-5 flex flex-col gap-4">
        {/* News Banner */}
        <div className="bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] font-semibold text-sm px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 text-center">
          <Newspaper className="w-4 h-4 shrink-0 text-[#D97706]" />
          <span>{simulador.evento_anunciado[0].toUpperCase()}</span>
        </div>

        {aviso && (
          <div className={`px-4 py-2.5 rounded-lg border text-sm font-medium ${noticeClass}`}>
            {aviso.texto}
          </div>
        )}

        {/* Market KPI Strip */}
        <section className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm flex flex-col gap-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <div className="text-xs text-[#64748B] font-medium">Población</div>
              <div className="text-xl font-mono font-bold text-[#0F172A] mt-0.5 tabular-nums">
                {fmtEur(poblacionActual)}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#64748B] font-medium">
                Poder adquisitivo
              </div>
              <div className="text-xl font-mono font-bold text-[#0F172A] mt-0.5 tabular-nums">
                {simulador.poder_adquisitivo.toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#64748B] font-medium">IPC actual</div>
              <div className="text-xl font-mono font-bold text-[#0284C7] mt-0.5 tabular-nums">
                {simulador.ipc_actual.toFixed(1)}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#64748B] font-medium">Demanda neta</div>
              <div className="text-xl font-mono font-bold text-[#059669] mt-0.5 tabular-nums">
                {fmtEur(demandaNeta)}
              </div>
            </div>
          </div>
          <div className="pt-3 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
            <span className="font-medium">Coste base por vivienda:</span>
            <span className="font-mono tabular-nums text-[#0F172A]">
              Baja <strong>{fmtEur(simulador.costes_actuales.Baja)} €</strong> ·
              Media <strong>{fmtEur(simulador.costes_actuales.Media)} €</strong>{' '}
              · Alta <strong>{fmtEur(simulador.costes_actuales.Alta)} €</strong>
            </span>
          </div>
        </section>

        {/* Decision Table */}
        <section className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Decisiones de construcción e inventario
            </h2>
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setShowIpc((v) => !v)}
                className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                  showIpc
                    ? 'bg-[#0F172A] text-white border-[#0F172A]'
                    : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC]'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" />
                IPC
              </button>
              <button
                onClick={() => setShowRentabilidad((v) => !v)}
                className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                  showRentabilidad
                    ? 'bg-[#0F172A] text-white border-[#0F172A]'
                    : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC]'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                Rentabilidad
              </button>
              <button
                onClick={() => setShowPiramide((v) => !v)}
                className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                  showPiramide
                    ? 'bg-[#0F172A] text-white border-[#0F172A]'
                    : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC]'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                Pirámide
              </button>
              <button
                onClick={() => setShowTimer((v) => !v)}
                className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                  showTimer
                    ? 'bg-[#0F172A] text-white border-[#0F172A]'
                    : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC]'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                Reloj
              </button>
              <button
                onClick={abrirTodasVentanas}
                className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC] cursor-pointer transition-colors"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Todo
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569] text-xs uppercase tracking-wider">
                  <th className="py-2.5 px-4 text-left">Empresa y stock</th>
                  <th className="py-2.5 px-4 text-right">Capital disponible</th>
                  <th className="py-2.5 px-3 text-center">Baja</th>
                  <th className="py-2.5 px-3 text-center">Media</th>
                  <th className="py-2.5 px-3 text-center">Alta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {simulador.empresas.map((emp) => {
                  const row = inputs[emp.nombre] ?? { b: '0', m: '0', a: '0' };
                  const rowDisabled = emp.quebrada || bloqueado;
                  return (
                    <tr key={emp.nombre} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4">
                        {emp.quebrada ? (
                          <div className="text-xs font-semibold text-[#94A3B8] line-through">
                            {emp.nombre} · Quebrada
                          </div>
                        ) : (
                          <div className="text-xs leading-snug flex flex-col gap-0.5">
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: emp.color }}
                              />
                              <span className="font-semibold text-sm text-[#0F172A]">
                                {emp.nombre}
                              </span>
                            </div>
                            <div className="font-mono text-[#64748B] tabular-nums pl-4.5">
                              Stock: {emp.stock_b}B · {emp.stock_m}M ·{' '}
                              {emp.stock_a}A
                              {emp.prestamo_pendiente > 0 && (
                                <span className="text-[#0284C7]">
                                  {' '}
                                  · Préstamo: {fmtEur(emp.prestamo_pendiente)} €
                                </span>
                              )}
                            </div>
                            {emp.turnos_negativo > 0 && (
                              <div className="text-[#DC2626] font-semibold pl-4.5 inline-flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3" />
                                Capital negativo ({emp.turnos_negativo}/
                                {config.TURNOS_NEGATIVO_QUIEBRA})
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                          emp.dinero < 0 ? 'text-[#DC2626]' : 'text-[#059669]'
                        }`}
                      >
                        {fmtEur(emp.dinero)} €
                      </td>
                      {(['b', 'm', 'a'] as const).map((field) => (
                        <td key={field} className="py-3 px-3 text-center">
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
                            className="w-20 border border-[#CBD5E1] rounded-lg px-2 py-1.5 text-center font-mono text-sm text-[#0F172A] tabular-nums disabled:bg-[#F1F5F9] disabled:text-[#94A3B8] focus:outline-none focus:border-[#059669]"
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E2E8F0] flex justify-center">
            <button
              disabled={bloqueado}
              onClick={procesarTurno}
              className="min-h-[44px] inline-flex items-center gap-2 bg-[#059669] hover:bg-[#047857] disabled:bg-[#CBD5E1] disabled:text-[#64748B] text-white font-semibold px-6 py-2.5 rounded-xl text-sm cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              <Play className="w-4 h-4" />
              Resolver mercado (avanzar 5 años)
            </button>
          </div>
        </section>

        {/* Auxiliary Windows Grid */}
        {(showIpc || showRentabilidad || showPiramide || showTimer) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {showIpc && <IpcChart simulador={simulador} />}
            {showRentabilidad && <RentabilidadChart simulador={simulador} />}
            {showPiramide && <PiramideChart simulador={simulador} />}
            {showTimer && (
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-sm flex flex-col justify-between gap-4">
                <div className="text-center">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    Temporizador del turno · Año {simulador.ano_actual}
                  </div>
                  <div
                    className={`text-5xl font-bold my-2 font-mono tabular-nums ${
                      tiempoRestanteSeg <= 10
                        ? 'text-[#DC2626]'
                        : tiempoRestanteSeg <= 30
                          ? 'text-[#D97706]'
                          : 'text-[#0F172A]'
                    }`}
                  >
                    {String(minutosDisp).padStart(2, '0')}:
                    {String(segundosDisp).padStart(2, '0')}
                  </div>
                  <div className="w-full h-2 bg-[#E2E8F0] rounded-full overflow-hidden my-2">
                    <div
                      className={`h-full transition-all ${
                        ratioTimer > 0.25 ? 'bg-[#059669]' : 'bg-[#DC2626]'
                      }`}
                      style={{
                        width: `${Math.max(0, Math.min(100, ratioTimer * 100))}%`,
                      }}
                    />
                  </div>
                  <div className="text-xs text-[#475569]">
                    {timerAgotado
                      ? 'Tiempo agotado'
                      : timerActivo
                        ? 'En marcha'
                        : 'Detenido'}
                  </div>
                </div>

                <div className="flex flex-wrap justify-center gap-2">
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
                    className={`inline-flex items-center gap-1.5 text-white text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer transition-colors ${
                      timerActivo
                        ? 'bg-[#D97706] hover:bg-[#B45309]'
                        : 'bg-[#059669] hover:bg-[#047857]'
                    }`}
                  >
                    {timerActivo ? (
                      <Pause className="w-3.5 h-3.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    {timerActivo ? 'Pausar' : 'Iniciar'}
                  </button>
                  <button
                    onClick={() => {
                      setTimerActivo(false);
                      setTimerAgotado(false);
                      setTiempoRestanteSeg(tiempoLimiteSeg);
                    }}
                    className="inline-flex items-center gap-1 bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reiniciar
                  </button>
                  <button
                    onClick={() => ajustarTiempo(30)}
                    className="bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] font-mono text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer"
                  >
                    +30s
                  </button>
                  <button
                    onClick={() => ajustarTiempo(-30)}
                    className="bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] font-mono text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer"
                  >
                    -30s
                  </button>
                </div>

                <div className="text-xs text-[#334155] flex flex-col gap-1.5 pt-2 border-t border-[#E2E8F0]">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoIniciarTurno}
                      onChange={(e) => setAutoIniciarTurno(e.target.checked)}
                      className="accent-[#059669]"
                    />
                    Iniciar automáticamente en cada turno
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bloquearAlAcabar}
                      onChange={(e) => setBloquearAlAcabar(e.target.checked)}
                      className="accent-[#059669]"
                    />
                    Bloquear las decisiones al terminar el tiempo
                  </label>
                </div>

                <div className="flex items-center justify-center gap-2 text-xs text-[#334155]">
                  <span>Duración (min):</span>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={minutosInput}
                    onChange={(e) => setMinutosInput(e.target.value)}
                    className="w-16 border border-[#CBD5E1] rounded-lg px-2 py-1 text-center font-mono tabular-nums"
                  />
                  <button
                    onClick={aplicarMinutos}
                    className="bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                  >
                    Aplicar
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Console Log */}
        <section className="bg-[#0F172A] rounded-2xl border border-[#1E293B] overflow-hidden shadow-sm">
          <div className="px-4 py-2 border-b border-[#1E293B] text-[11px] font-mono text-[#94A3B8]">
            Registro de mercado
          </div>
          <pre
            ref={logRef}
            className="text-[#E2E8F0] font-mono text-xs leading-relaxed p-4 overflow-y-auto whitespace-pre-wrap min-h-[160px] max-h-72"
          >
            {logText ||
              'Consola lista. Introduce las viviendas a construir por cada empresa y pulsa «Resolver mercado».'}
          </pre>
        </section>
      </main>
    </div>
  );
}
