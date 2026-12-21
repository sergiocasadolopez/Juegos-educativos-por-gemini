import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as config from '../inmobiliario/config';
import type {
  RoomStateDTO,
  ServerToClientMessage,
} from '../inmobiliario/protocol';
import { fmtEur } from '../inmobiliario/simulador';
import { useClassroomSocket } from '../inmobiliario/useClassroomSocket';
import {
  CapitalChart,
  exportContainerSvgToPng,
  IpcChart,
  PiramideChart,
  RentabilidadChart,
  type SimuladorChartSource,
} from './RealEstateCharts';

function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function RealEstateServer({ onBack }: { onBack: () => void }) {
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [hostToken, setHostToken] = useState<string | null>(null);
  const [roomState, setRoomState] = useState<RoomStateDTO | null>(null);
  const [aviso, setAviso] = useState<{
    tipo: 'error' | 'info' | 'success';
    texto: string;
  } | null>(null);
  const [minutosInput, setMinutosInput] = useState(
    String(Math.max(1, Math.floor(config.TEMPORIZADOR_SEGUNDOS_INICIALES / 60))),
  );
  const [autoAdvanceInput, setAutoAdvanceInput] = useState(true);
  const [logs, setLogs] = useState<string[]>([]);
  const lastLogTurnRef = useRef<number>(0);
  const logRef = useRef<HTMLPreElement>(null);
  const requestedRoomRef = useRef(false);

  // Charts toggles
  const [showIpc, setShowIpc] = useState(true);
  const [showRentabilidad, setShowRentabilidad] = useState(true);
  const [showPiramide, setShowPiramide] = useState(false);
  const [showFinalCapital, setShowFinalCapital] = useState(true);
  const [showFinalPiramide, setShowFinalPiramide] = useState(false);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [logs]);

  const handleMessage = useCallback((msg: ServerToClientMessage) => {
    switch (msg.type) {
      case 'host:created':
        setRoomCode(msg.roomCode);
        setHostToken(msg.hostToken);
        setRoomState(msg.state);
        setLogs([]);
        lastLogTurnRef.current = 0;
        setAviso(null);
        break;
      case 'room:state':
        setRoomState(msg.state);
        if (msg.state.lastTurn && msg.state.lastTurn.turno > lastLogTurnRef.current) {
          lastLogTurnRef.current = msg.state.lastTurn.turno;
          setLogs((prev) => [...prev, msg.state.lastTurn!.log_text]);
        }
        break;
      case 'timer:tick':
        setRoomState((prev) => (prev ? { ...prev, timer: msg.timer } : prev));
        break;
      case 'host:report':
        downloadTextFile(msg.filename, msg.content, 'text/plain;charset=utf-8');
        setAviso({
          tipo: 'success',
          texto: 'Informe completo (.txt) descargado correctamente.',
        });
        break;
      case 'host:save':
        downloadTextFile(
          msg.filename,
          msg.content,
          'application/json;charset=utf-8',
        );
        setAviso({
          tipo: 'success',
          texto: `Partida guardada como ${msg.filename}.`,
        });
        break;
      case 'error':
        setAviso({ tipo: 'error', texto: msg.message });
        break;
    }
  }, []);

  const { connected, send } = useClassroomSocket(handleMessage);

  useEffect(() => {
    if (connected && !roomCode && !requestedRoomRef.current) {
      requestedRoomRef.current = true;
      send({
        type: 'host:create',
        durationSec: config.TEMPORIZADOR_SEGUNDOS_INICIALES,
        autoAdvance: true,
      });
    }
  }, [connected, roomCode, send]);

  const crearNuevaSala = () => {
    setRoomCode(null);
    setHostToken(null);
    setRoomState(null);
    setLogs([]);
    lastLogTurnRef.current = 0;
    setAviso(null);
    requestedRoomRef.current = false;
    if (connected) {
      requestedRoomRef.current = true;
      const mins = Math.max(1, Math.min(120, Number.parseInt(minutosInput, 10) || 3));
      send({
        type: 'host:create',
        durationSec: mins * 60,
        autoAdvance: autoAdvanceInput,
      });
    }
  };

  const aplicarConfigTemporizador = (autoAdvOverride?: boolean) => {
    if (!roomCode || !hostToken) return;
    const mins = Number.parseInt(minutosInput, 10);
    if (Number.isNaN(mins) || mins < 1 || mins > 120) {
      setAviso({ tipo: 'error', texto: 'Introduce entre 1 y 120 minutos.' });
      return;
    }
    const autoAdv = autoAdvOverride ?? autoAdvanceInput;
    setAutoAdvanceInput(autoAdv);
    send({
      type: 'host:set_timer',
      roomCode,
      hostToken,
      durationSec: mins * 60,
      autoAdvance: autoAdv,
    });
    setAviso({
      tipo: 'success',
      texto: `Temporizador configurado a ${mins} min/turno.`,
    });
  };

  const copiarEnlaceAlumno = async () => {
    if (!roomCode) return;
    const url = `${window.location.origin}/?modo=cliente&sala=${encodeURIComponent(roomCode)}`;
    try {
      await navigator.clipboard.writeText(url);
      setAviso({
        tipo: 'success',
        texto: `Enlace para alumnos copiado (${url}).`,
      });
    } catch {
      setAviso({
        tipo: 'info',
        texto: `Comparte este código con la clase: ${roomCode}`,
      });
    }
  };

  const chartSource: SimuladorChartSource | null = useMemo(() => {
    if (!roomState || !roomState.market) return null;
    const m = roomState.market;
    return {
      ano_actual: m.ano_actual,
      historial_anios: m.historial_anios,
      historial_ipc: m.historial_ipc,
      cohortes: m.cohortes,
      empresas: roomState.companies.map((c) => ({
        nombre: c.nombre,
        color: c.color,
        quebrada: c.quebrada,
        historial_rentabilidad: c.historial_rentabilidad,
        historial_dinero: c.historial_dinero,
      })),
      estimarDemandaYCostes: () => [m.demanda_neta, m.casas_liberadas],
    };
  }, [roomState]);

  if (!roomState || !roomCode || !hostToken) {
    return (
      <div className="min-h-screen bg-[#f4f6f9] flex flex-col items-center justify-center p-6">
        <div className="bg-white border border-[#dfe6e9] rounded shadow-sm p-8 text-center max-w-md w-full">
          <h1 className="text-xl font-bold text-[#2c3e50] mb-2">
            🖥️ Modo Servidor (Profesor)
          </h1>
          <p className="text-sm text-[#5d6d7e] mb-4">
            {connected
              ? 'Creando sala para el aula...'
              : 'Conectando con el servidor de la partida...'}
          </p>
          {aviso && (
            <div className="mb-4 p-3 rounded text-sm bg-[#fadbd8] text-[#c0392b] border border-[#e6b0aa]">
              {aviso.texto}
            </div>
          )}
          <button
            onClick={onBack}
            className="bg-[#ecf0f1] hover:bg-[#dce2e6] text-[#2c3e50] font-semibold px-4 py-2 rounded border border-[#bdc3c7] text-sm cursor-pointer"
          >
            ← Volver al Menú
          </button>
        </div>
      </div>
    );
  }

  const ratioTimer =
    roomState.timer.remainingSec / Math.max(1, roomState.timer.durationSec);

  // LOBBY VIEW
  if (roomState.phase === 'lobby') {
    return (
      <div className="min-h-screen bg-[#f4f6f9] p-4 md:p-6 flex flex-col items-center">
        <div className="w-full max-w-4xl flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-xl font-bold text-[#2c3e50]">
              🖥️ Servidor — Sala de Espera del Aula
            </h1>
            <button
              onClick={onBack}
              className="bg-[#ecf0f1] hover:bg-[#dce2e6] text-[#2c3e50] border border-[#bdc3c7] text-xs font-bold px-3 py-1.5 rounded cursor-pointer"
            >
              ← Menú Principal
            </button>
          </div>

          <div className="bg-white border-2 border-[#2980b9] rounded p-6 text-center shadow-sm">
            <div className="text-xs font-bold uppercase tracking-wider text-[#5d6d7e] mb-1">
              Código para que se unan las empresas (Modo Cliente)
            </div>
            <div className="text-5xl md:text-6xl font-mono font-bold tracking-[0.2em] text-[#2980b9] my-2">
              {roomCode}
            </div>
            <p className="text-sm text-[#5d6d7e] mb-3">
              Los alumnos deben abrir <strong>Modo Cliente (Alumno)</strong>,
              introducir este código y elegir el nombre de su empresa.
            </p>
            <button
              onClick={copiarEnlaceAlumno}
              className="bg-[#2980b9] hover:bg-[#1f618d] text-white text-xs font-bold px-4 py-2 rounded cursor-pointer"
            >
              📋 Copiar enlace directo para alumnos
            </button>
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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 bg-white border border-[#bdc3c7] rounded p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-base font-bold text-[#2c3e50]">
                  🏢 Empresas conectadas ({roomState.companies.length})
                </h2>
                <span className="text-xs font-semibold text-[#1e8449]">
                  Admisión abierta
                </span>
              </div>

              {roomState.companies.length === 0 ? (
                <div className="border border-dashed border-[#bdc3c7] rounded p-6 text-center text-sm text-[#7f8c8d]">
                  Esperando a que los grupos se conecten desde sus dispositivos...
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {roomState.companies.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between border border-[#dfe6e9] rounded px-3 py-2 bg-[#f8f9fa]"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-3.5 h-3.5 rounded-full inline-block"
                          style={{ backgroundColor: c.color }}
                        />
                        <span className="font-bold text-sm text-[#2c3e50]">
                          {c.nombre}
                        </span>
                        <span
                          className={`text-xs ${
                            c.connected ? 'text-[#27ae60]' : 'text-[#c0392b]'
                          }`}
                        >
                          {c.connected ? 'Conectada' : 'Desconectada'}
                        </span>
                      </div>
                      <button
                        onClick={() =>
                          send({
                            type: 'host:kick',
                            roomCode,
                            hostToken,
                            companyId: c.id,
                          })
                        }
                        className="text-xs bg-[#fadbd8] hover:bg-[#f5b7b1] text-[#c0392b] font-semibold px-2.5 py-1 rounded cursor-pointer"
                      >
                        Retirar
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#bdc3c7] rounded p-4 shadow-sm flex flex-col justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-[#2c3e50] mb-3">
                  ⏱ Configuración de Turnos
                </h2>
                <label className="block text-xs font-semibold text-[#34495e] mb-1">
                  Duración por turno (minutos)
                </label>
                <div className="flex gap-2 mb-3">
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={minutosInput}
                    onChange={(e) => setMinutosInput(e.target.value)}
                    className="w-20 border border-[#bdc3c7] rounded px-2 py-1 text-center text-sm"
                  />
                  <button
                    onClick={() => aplicarConfigTemporizador()}
                    className="bg-[#ecf0f1] hover:bg-[#dce2e6] border border-[#bdc3c7] text-xs font-bold px-3 py-1 rounded cursor-pointer"
                  >
                    Aplicar
                  </button>
                </div>
                <label className="flex items-start gap-2 text-xs text-[#2c3e50] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoAdvanceInput}
                    onChange={(e) => aplicarConfigTemporizador(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    Bloquear respuestas y pasar turno automáticamente al agotarse
                    el tiempo
                  </span>
                </label>
              </div>

              <button
                disabled={roomState.companies.length === 0}
                onClick={() => send({ type: 'host:start', roomCode, hostToken })}
                className="w-full bg-[#27ae60] hover:bg-[#219150] disabled:bg-[#95a5a6] text-white font-bold py-3 px-4 rounded text-sm cursor-pointer disabled:cursor-not-allowed"
              >
                🔒 Bloquear sala y comenzar simulación
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // FINISHED VIEW
  if (roomState.phase === 'finished') {
    return (
      <div className="min-h-screen bg-[#f4f6f9] p-4 md:p-6 flex flex-col gap-4">
        <div className="bg-[#d4efdf] border-2 border-[#a9dfbf] text-[#1e8449] font-bold text-center py-2.5 px-4 rounded">
          🏁 SIMULACIÓN FINALIZADA (SALA {roomCode}) — CLASIFICACIÓN FINAL
        </div>

        {roomState.market && (
          <div className="bg-[#ecf0f1] border border-[#bdc3c7] rounded p-3 font-mono text-xs md:text-sm text-[#2c3e50]">
            --- CIERRE AÑO {roomState.market.ano_actual} (
            {roomState.market.turno_actual} turnos completados) ---
            <br />
            Población Final: {fmtEur(roomState.market.poblacion)} hab. | Poder
            Adquisitivo Final: {roomState.market.poder_adquisitivo.toFixed(2)} |
            IPC Final: {roomState.market.ipc_actual.toFixed(1)}
          </div>
        )}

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
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-[#2c3e50]">
              <thead>
                <tr className="bg-[#bdc3c7] text-[#2c3e50]">
                  <th className="border border-[#7f8c8d] px-3 py-2">Pos</th>
                  <th className="border border-[#7f8c8d] px-3 py-2">Empresa</th>
                  <th className="border border-[#7f8c8d] px-3 py-2">Capital Final</th>
                  <th className="border border-[#7f8c8d] px-3 py-2">Rentabilidad Media</th>
                  <th className="border border-[#7f8c8d] px-3 py-2">Construidas</th>
                  <th className="border border-[#7f8c8d] px-3 py-2">Vendidas</th>
                  <th className="border border-[#7f8c8d] px-3 py-2">Estado</th>
                </tr>
              </thead>
              <tbody>
                {roomState.ranking.map((emp, i) => (
                  <tr key={emp.id} className="text-center">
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
                      {emp.rentabilidad_media.toFixed(1)} %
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
                ))}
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
              onClick={() =>
                send({ type: 'host:request_report', roomCode, hostToken })
              }
              className="bg-[#2980b9] hover:bg-[#21618c] text-white font-bold px-4 py-2 rounded text-sm cursor-pointer"
            >
              📄 Exportar Informe Final (TXT)
            </button>
            <button
              onClick={() =>
                send({ type: 'host:request_save', roomCode, hostToken })
              }
              className="bg-[#34495e] hover:bg-[#2c3e50] text-white font-bold px-4 py-2 rounded text-sm cursor-pointer"
            >
              💾 Guardar Partida (JSON)
            </button>
            <button
              onClick={crearNuevaSala}
              className="bg-[#27ae60] hover:bg-[#219150] text-white font-bold px-4 py-2 rounded text-sm cursor-pointer"
            >
              🔄 Nueva Sala
            </button>
            <button
              onClick={onBack}
              className="bg-[#c0392b] hover:bg-[#962d22] text-white font-bold px-4 py-2 rounded text-sm cursor-pointer"
            >
              ← Menú Principal
            </button>
          </div>

          {chartSource && (showFinalCapital || showFinalPiramide) && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mt-5">
              {showFinalCapital && (
                <div className="flex flex-col gap-2">
                  <CapitalChart
                    simulador={chartSource}
                    svgId="srv-final-capital-chart"
                  />
                  <button
                    onClick={() =>
                      exportContainerSvgToPng(
                        'srv-final-capital-chart',
                        `historial_dinero_${roomCode}.png`,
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
                    simulador={chartSource}
                    svgId="srv-final-piramide-chart"
                  />
                  <button
                    onClick={() =>
                      exportContainerSvgToPng(
                        'srv-final-piramide-chart',
                        `piramide_${roomState.market?.ano_actual ?? 'final'}.png`,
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

  // PLAYING / RESOLVING VIEW (Read-only projection of live game progress)
  const market = roomState.market!;
  const activas = roomState.companies.filter((c) => !c.quebrada);
  const enviadasCount = activas.filter((c) => c.submitted).length;

  return (
    <div className="min-h-screen bg-[#f4f6f9] p-3 md:p-4 flex flex-col gap-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-bold text-[#2c3e50]">
            🖥️ Servidor — Sala <span className="font-mono text-[#2980b9]">{roomCode}</span>
          </h1>
          <span className="text-xs font-semibold text-[#c0392b] bg-[#fadbd8] border border-[#e6b0aa] px-2.5 py-0.5 rounded">
            🔒 Admisión cerrada
          </span>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() =>
              send({ type: 'host:request_save', roomCode, hostToken })
            }
            className="bg-[#34495e] hover:bg-[#2c3e50] text-white text-xs font-bold px-3 py-1.5 rounded cursor-pointer"
          >
            💾 Guardar
          </button>
          <button
            onClick={crearNuevaSala}
            className="bg-[#27ae60] hover:bg-[#219150] text-white text-xs font-bold px-3 py-1.5 rounded cursor-pointer"
          >
            🔄 Nueva Sala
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
      <div className="bg-[#fcf3cf] border-2 border-[#f39c12]/40 text-[#d35400] font-bold text-sm md:text-base px-4 py-2 rounded text-center">
        📰 NOTICIA DEL TURNO: {market.evento_anunciado[0].toUpperCase()}
      </div>

      {/* Locked / Resolving Banner */}
      {(roomState.timer.locked || roomState.phase === 'resolving') && (
        <div className="bg-[#fadbd8] border-2 border-[#e74c3c] text-[#c0392b] font-bold text-sm md:text-base px-4 py-2 rounded text-center">
          🔒{' '}
          {roomState.phase === 'resolving'
            ? '¡TIEMPO AGOTADO! Introducción bloqueada — resolviendo turno y avanzando...'
            : '¡TIEMPO AGOTADO! Introducción bloqueada — pulsa "Resolver turno ahora" para avanzar.'}
        </div>
      )}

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

      {/* Market Summary + Server Timer */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="lg:col-span-2 bg-[#ecf0f1] border-2 border-[#d5dbdb] rounded px-4 py-3 font-mono text-xs md:text-sm text-[#2c3e50] flex flex-col justify-center">
          <div className="font-bold text-sm md:text-base mb-1">
            --- AÑO {market.ano_actual} (Turno {market.turno_actual + 1}/
            {market.max_turnos}) ---
          </div>
          <div>
            Población: {fmtEur(market.poblacion)} hab. | Poder Adq:{' '}
            {market.poder_adquisitivo.toFixed(2)} | IPC:{' '}
            {market.ipc_actual.toFixed(1)}
          </div>
          <div className="font-bold text-[#1f618d] my-0.5">
            DEMANDA NETA: {fmtEur(market.demanda_neta)} casas
          </div>
          <div>
            Costes base/unidad: Baja {fmtEur(market.costes_actuales.Baja)}€ |
            Media {fmtEur(market.costes_actuales.Media)}€ | Alta{' '}
            {fmtEur(market.costes_actuales.Alta)}€
          </div>
        </div>

        <div className="bg-white border-2 border-[#bdc3c7] rounded p-3 flex flex-col justify-between text-center">
          <div className="text-xs font-bold text-[#5d6d7e] uppercase">
            Tiempo del Turno ({enviadasCount}/{activas.length} enviadas)
          </div>
          <div
            className={`text-4xl font-mono font-bold my-1 ${
              roomState.timer.remainingSec <= 30 || roomState.timer.locked
                ? 'text-[#c0392b]'
                : 'text-[#27ae60]'
            }`}
          >
            {formatClock(roomState.timer.remainingSec)}
          </div>
          <div className="w-full h-3 bg-[#dfe6e9] rounded overflow-hidden mb-2">
            <div
              className={`h-full transition-all ${
                ratioTimer > 0.25 && !roomState.timer.locked
                  ? 'bg-[#27ae60]'
                  : 'bg-[#e74c3c]'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, ratioTimer * 100))}%` }}
            />
          </div>
          <div className="flex flex-wrap justify-center gap-1.5">
            <button
              onClick={() =>
                send({ type: 'host:toggle_pause', roomCode, hostToken })
              }
              className="bg-[#f39c12] hover:bg-[#d68910] text-white text-xs font-bold px-2.5 py-1 rounded cursor-pointer"
            >
              {roomState.timer.paused ? '▶ Reanudar' : '⏸ Pausar'}
            </button>
            <button
              onClick={() =>
                send({
                  type: 'host:adjust_timer',
                  roomCode,
                  hostToken,
                  deltaSec: 30,
                })
              }
              className="bg-[#ecf0f1] border border-[#bdc3c7] text-xs font-semibold px-2 py-1 rounded cursor-pointer"
            >
              +30s
            </button>
            <button
              onClick={() =>
                send({
                  type: 'host:adjust_timer',
                  roomCode,
                  hostToken,
                  deltaSec: -30,
                })
              }
              className="bg-[#ecf0f1] border border-[#bdc3c7] text-xs font-semibold px-2 py-1 rounded cursor-pointer"
            >
              -30s
            </button>
            <button
              onClick={() =>
                send({ type: 'host:advance_now', roomCode, hostToken })
              }
              className="bg-[#e74c3c] hover:bg-[#c0392b] text-white text-xs font-bold px-2.5 py-1 rounded cursor-pointer"
            >
              ⏭ Resolver ahora
            </button>
          </div>
        </div>
      </div>

      {/* Live Companies Status (No input controls — view only!) */}
      <div className="bg-white border border-[#bdc3c7] rounded p-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h2 className="text-sm font-bold text-[#2c3e50]">
            Estado de las Empresas (en tiempo real)
          </h2>
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setShowIpc((v) => !v)}
              className={`text-white font-bold px-2.5 py-1 rounded text-xs cursor-pointer ${
                showIpc ? 'bg-[#1f618d]' : 'bg-[#2980b9]'
              }`}
            >
              📉 IPC
            </button>
            <button
              onClick={() => setShowRentabilidad((v) => !v)}
              className={`text-white font-bold px-2.5 py-1 rounded text-xs cursor-pointer ${
                showRentabilidad ? 'bg-[#6c3483]' : 'bg-[#8e44ad]'
              }`}
            >
              📊 Rentabilidad
            </button>
            <button
              onClick={() => setShowPiramide((v) => !v)}
              className={`text-white font-bold px-2.5 py-1 rounded text-xs cursor-pointer ${
                showPiramide ? 'bg-[#117a65]' : 'bg-[#16a085]'
              }`}
            >
              👥 Pirámide
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#dfe6e9] text-[#2c3e50]">
                <th className="py-2 px-2 text-left">Empresa</th>
                <th className="py-2 px-2 text-center">Decisión del turno</th>
                <th className="py-2 px-2 text-center">Capital</th>
                <th className="py-2 px-2 text-center">Stock</th>
                <th className="py-2 px-2 text-center">Préstamo</th>
              </tr>
            </thead>
            <tbody>
              {roomState.companies.map((emp) => (
                <tr key={emp.id} className="border-b border-[#f0f3f5]">
                  <td className="py-2 px-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-full inline-block"
                        style={{ backgroundColor: emp.color }}
                      />
                      <span
                        className={`font-bold ${
                          emp.quebrada ? 'line-through text-[#7f8c8d]' : ''
                        }`}
                        style={emp.quebrada ? undefined : { color: emp.color }}
                      >
                        {emp.nombre}
                      </span>
                      {!emp.connected && !emp.quebrada && (
                        <span className="text-xs text-[#c0392b]">
                          (reconectando...)
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-2 px-2 text-center text-xs font-bold">
                    {emp.quebrada ? (
                      <span className="text-[#c0392b]">QUEBRADA</span>
                    ) : roomState.timer.locked ? (
                      <span className="text-[#c0392b]">
                        {emp.submitted ? '✓ Enviada (bloqueada)' : 'Sin enviar (0)'}
                      </span>
                    ) : emp.submitted ? (
                      <span className="text-[#1e8449]">✓ Lista</span>
                    ) : (
                      <span className="text-[#7f8c8d]">Pensando...</span>
                    )}
                  </td>
                  <td
                    className={`py-2 px-2 text-center font-bold ${
                      emp.dinero < 0 ? 'text-[#c0392b]' : 'text-[#27ae60]'
                    }`}
                  >
                    {fmtEur(emp.dinero)} €
                  </td>
                  <td className="py-2 px-2 text-center text-xs text-[#555]">
                    {emp.stock_b}B | {emp.stock_m}M | {emp.stock_a}A
                  </td>
                  <td className="py-2 px-2 text-center text-xs text-[#2980b9]">
                    {emp.prestamo_pendiente > 0
                      ? `${fmtEur(emp.prestamo_pendiente)} €`
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Charts */}
      {chartSource && (showIpc || showRentabilidad || showPiramide) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {showIpc && <IpcChart simulador={chartSource} />}
          {showRentabilidad && <RentabilidadChart simulador={chartSource} />}
          {showPiramide && <PiramideChart simulador={chartSource} />}
        </div>
      )}

      {/* Console Log */}
      <pre
        ref={logRef}
        className="bg-[#2d3436] text-[#dfe6e9] font-mono text-xs md:text-sm p-3 rounded overflow-y-auto whitespace-pre-wrap min-h-[160px] max-h-64"
      >
        {logs.length > 0
          ? logs.join('\n')
          : 'Partida iniciada. Esperando decisiones de las empresas para resolver el primer turno...'}
      </pre>
    </div>
  );
}
