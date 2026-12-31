import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { ProjectorToggleButton } from './ProjectorMode';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileText,
  Lock,
  Newspaper,
  Pause,
  Play,
  RefreshCw,
  Save,
  SkipForward,
  TrendingUp,
  UserX,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import * as config from '../inmobiliario/config';
import {
  playTurnLockedChime,
  playTurnResolvedChime,
  playWarningChime,
} from '../inmobiliario/audioChime';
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

interface NetworkInfo {
  lanIps: string[];
  port: number;
}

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

async function bindHostSessionCookie(
  roomCode: string,
  hostToken: string,
): Promise<void> {
  try {
    await fetch('/api/session/bind-host', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ roomCode, hostToken }),
    });
  } catch {
    // Non-fatal: active WebSocket session still works
  }
}

async function clearHostSessionCookie(): Promise<void> {
  try {
    await fetch('/api/session/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ role: 'host' }),
    });
  } catch {
    // Ignore transient network errors
  }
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
  const [autoResolveAllInput, setAutoResolveAllInput] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [copiedLink, setCopiedLink] = useState(false);

  const [networkInfo, setNetworkInfo] = useState<NetworkInfo>({
    lanIps: [],
    port: 3000,
  });
  const [selectedLanIp, setSelectedLanIp] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const [logs, setLogs] = useState<string[]>([]);
  const lastLogTurnRef = useRef<number>(0);
  const logRef = useRef<HTMLPreElement>(null);
  const requestedRoomRef = useRef(false);
  const soundEnabledRef = useRef(soundEnabled);
  const prevRemainingRef = useRef<number | null>(null);
  const prevLockedRef = useRef<boolean>(false);
  const prevTurnRef = useRef<number | null>(null);
  const prevPhaseRef = useRef<RoomStateDTO['phase'] | null>(null);

  // Charts toggles
  const [showIpc, setShowIpc] = useState(true);
  const [showRentabilidad, setShowRentabilidad] = useState(true);
  const [showPiramide, setShowPiramide] = useState(false);
  const [showFinalCapital, setShowFinalCapital] = useState(true);
  const [showFinalPiramide, setShowFinalPiramide] = useState(false);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    let active = true;
    fetch('/api/network-info', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: NetworkInfo | null) => {
        if (!active || !data) return;
        setNetworkInfo(data);
        if (data.lanIps.length > 0) {
          setSelectedLanIp(data.lanIps[0]);
        }
      })
      .catch(() => {
        // Fallback to window.location.origin
      });
    return () => {
      active = false;
    };
  }, []);

  const joinUrl = useMemo(() => {
    if (!roomCode) return '';
    const hostname = window.location.hostname;
    const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1';
    const base =
      isLocalhost && selectedLanIp
        ? `http://${selectedLanIp}:${networkInfo.port}`
        : window.location.origin;
    return `${base}/?modo=cliente&sala=${encodeURIComponent(roomCode)}`;
  }, [roomCode, selectedLanIp, networkInfo.port]);

  useEffect(() => {
    if (!joinUrl) {
      setQrDataUrl(null);
      return;
    }
    let active = true;
    QRCode.toDataURL(joinUrl, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [joinUrl]);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [logs]);

  const sendRef = useRef<
    ((msg: import('../inmobiliario/protocol').ClientToServerMessage) => boolean) | null
  >(null);

  const handleMessage = useCallback((msg: ServerToClientMessage) => {
    switch (msg.type) {
      case 'host:created':
        setRoomCode(msg.roomCode);
        setHostToken(msg.hostToken);
        setRoomState(msg.state);
        setMinutosInput(
          String(Math.max(1, Math.round(msg.state.timer.durationSec / 60))),
        );
        setAutoAdvanceInput(msg.state.timer.autoAdvance);
        setAutoResolveAllInput(msg.state.timer.autoResolveAllSubmitted);
        prevRemainingRef.current = msg.state.timer.remainingSec;
        prevLockedRef.current = msg.state.timer.locked;
        prevTurnRef.current = msg.state.market?.turno_actual ?? null;
        prevPhaseRef.current = msg.state.phase;
        if (msg.resumed && msg.state.lastTurn) {
          lastLogTurnRef.current = msg.state.lastTurn.turno;
          setLogs([msg.state.lastTurn.log_text]);
          setAviso({
            tipo: 'info',
            texto: `Sala ${msg.roomCode} recuperada automáticamente tras recargar.`,
          });
        } else {
          setLogs([]);
          lastLogTurnRef.current = 0;
          setAviso(null);
        }
        void bindHostSessionCookie(msg.roomCode, msg.hostToken);
        break;
      case 'host:no_session':
        sendRef.current?.({
          type: 'host:create',
          durationSec: config.TEMPORIZADOR_SEGUNDOS_INICIALES,
          autoAdvance: true,
          autoResolveAllSubmitted: true,
        });
        break;
      case 'room:state': {
        const next = msg.state;
        const nextTurn = next.market?.turno_actual ?? null;
        if (
          soundEnabledRef.current &&
          prevTurnRef.current !== null &&
          nextTurn !== null &&
          nextTurn > prevTurnRef.current
        ) {
          playTurnResolvedChime();
        } else if (
          soundEnabledRef.current &&
          prevPhaseRef.current === 'playing' &&
          next.phase === 'resolving'
        ) {
          playTurnLockedChime();
        } else if (
          soundEnabledRef.current &&
          next.phase === 'playing' &&
          !prevLockedRef.current &&
          next.timer.locked
        ) {
          playTurnLockedChime();
        }
        prevTurnRef.current = nextTurn;
        prevLockedRef.current = next.timer.locked;
        prevRemainingRef.current = next.timer.remainingSec;
        prevPhaseRef.current = next.phase;

        setRoomState(next);
        if (next.lastTurn && next.lastTurn.turno > lastLogTurnRef.current) {
          lastLogTurnRef.current = next.lastTurn.turno;
          setLogs((prev) => [...prev, next.lastTurn!.log_text]);
        }
        break;
      }
      case 'timer:tick': {
        const t = msg.timer;
        const prevRem = prevRemainingRef.current;
        if (
          soundEnabledRef.current &&
          prevPhaseRef.current === 'playing' &&
          !t.paused &&
          !t.locked &&
          prevRem !== null &&
          t.remainingSec !== prevRem
        ) {
          if (t.remainingSec === 10 || (t.remainingSec <= 3 && t.remainingSec >= 1)) {
            playWarningChime(t.remainingSec);
          }
        }
        if (
          soundEnabledRef.current &&
          prevPhaseRef.current === 'playing' &&
          !prevLockedRef.current &&
          t.locked
        ) {
          playTurnLockedChime();
        }
        prevRemainingRef.current = t.remainingSec;
        prevLockedRef.current = t.locked;
        setRoomState((prev) => (prev ? { ...prev, timer: t } : prev));
        break;
      }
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
    sendRef.current = send;
  }, [send]);

  useEffect(() => {
    if (connected && !roomCode && !requestedRoomRef.current) {
      requestedRoomRef.current = true;
      send({ type: 'host:auto_resume' });
    }
  }, [connected, roomCode, send]);

  const crearNuevaSala = async () => {
    await clearHostSessionCookie();
    setRoomCode(null);
    setHostToken(null);
    setRoomState(null);
    setLogs([]);
    lastLogTurnRef.current = 0;
    setAviso(null);
    prevRemainingRef.current = null;
    prevLockedRef.current = false;
    prevTurnRef.current = null;
    prevPhaseRef.current = null;
    requestedRoomRef.current = true;
    const mins = Math.max(
      1,
      Math.min(120, Number.parseInt(minutosInput, 10) || 3),
    );
    send({
      type: 'host:create',
      durationSec: mins * 60,
      autoAdvance: autoAdvanceInput,
      autoResolveAllSubmitted: autoResolveAllInput,
    });
  };

  const aplicarConfigTemporizador = (
    autoAdvOverride?: boolean,
    autoResolveOverride?: boolean,
  ) => {
    if (!roomCode || !hostToken) return;
    const mins = Number.parseInt(minutosInput, 10);
    if (Number.isNaN(mins) || mins < 1 || mins > 120) {
      setAviso({ tipo: 'error', texto: 'Introduce entre 1 y 120 minutos.' });
      return;
    }
    const autoAdv = autoAdvOverride ?? autoAdvanceInput;
    const autoRes = autoResolveOverride ?? autoResolveAllInput;
    setAutoAdvanceInput(autoAdv);
    setAutoResolveAllInput(autoRes);
    send({
      type: 'host:set_timer',
      roomCode,
      hostToken,
      durationSec: mins * 60,
      autoAdvance: autoAdv,
      autoResolveAllSubmitted: autoRes,
    });
    setAviso({
      tipo: 'success',
      texto: `Configuración guardada (${mins} min/turno).`,
    });
  };

  const copiarEnlaceAlumno = async () => {
    if (!joinUrl || !roomCode) return;
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
      setAviso({
        tipo: 'success',
        texto: `Enlace copiado: ${joinUrl}`,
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

  const noticeClass =
    aviso?.tipo === 'error'
      ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
      : aviso?.tipo === 'success'
        ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
        : 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]';

  // LOADING / CONNECTING
  if (!roomState || !roomCode || !hostToken) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-6 relative">
        <div className="fixed top-4 right-4 z-30">
          <ProjectorToggleButton compactLabel />
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm p-8 text-center max-w-md w-full flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-[#ECFDF5] text-[#059669] flex items-center justify-center">
            {connected ? (
              <RefreshCw className="w-6 h-6 animate-spin" />
            ) : (
              <WifiOff className="w-6 h-6" />
            )}
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#0F172A]">
              Modo Profesor (Servidor)
            </h1>
            <p className="text-sm text-[#64748B] mt-1">
              {connected
                ? 'Preparando o recuperando la sala del aula...'
                : 'Conectando con el servidor de la partida...'}
            </p>
          </div>
          {aviso && (
            <div className={`w-full p-3 rounded-lg text-sm border ${noticeClass}`}>
              {aviso.texto}
            </div>
          )}
          <button
            onClick={onBack}
            className="inline-flex items-center gap-2 bg-white hover:bg-[#F8FAFC] text-[#0F172A] font-medium px-4 py-2 rounded-lg border border-[#E2E8F0] text-sm cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Volver al menú
          </button>
        </div>
      </div>
    );
  }

  const ratioTimer =
    roomState.timer.remainingSec / Math.max(1, roomState.timer.durationSec);
  const isUrgent10s =
    roomState.phase === 'playing' &&
    !roomState.timer.locked &&
    !roomState.timer.paused &&
    roomState.timer.remainingSec <= 10;

  // LOBBY VIEW
  if (roomState.phase === 'lobby') {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
        <header className="bg-white border-b border-[#E2E8F0] px-4 md:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="text-base md:text-lg font-bold text-[#0F172A] truncate">
              Sala de espera · Mercado Inmobiliario
            </h1>
            <span className="hidden sm:inline text-xs text-[#64748B] whitespace-nowrap">
              · Admisión abierta
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-xs text-[#64748B] whitespace-nowrap mr-1">
              <span
                className={`w-2 h-2 rounded-full ${
                  connected ? 'bg-[#059669] animate-pulse' : 'bg-[#DC2626]'
                }`}
              />
              {connected ? 'En línea' : 'Reconectando'}
            </span>
            <ProjectorToggleButton />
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
          {aviso && (
            <div className={`px-4 py-2.5 rounded-lg border text-sm font-medium ${noticeClass}`}>
              {aviso.texto}
            </div>
          )}

          {/* Join code and QR */}
          <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 md:p-8 shadow-sm grid grid-cols-1 md:grid-cols-[1fr_auto] gap-6 items-center">
            <div className="flex flex-col gap-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Código de sala para alumnos
              </div>
              <div className="text-5xl md:text-7xl font-mono font-bold tracking-[0.18em] text-[#0F172A] leading-none tabular-nums">
                {roomCode}
              </div>
              <p className="text-sm text-[#475569] max-w-xl">
                Escanea el código QR o abre el enlace en cada dispositivo del
                aula para entrar directamente en{' '}
                <strong className="text-[#0F172A]">Modo Alumno</strong> y
                elegir el nombre de tu empresa.
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  onClick={copiarEnlaceAlumno}
                  className="inline-flex items-center gap-2 bg-[#0284C7] hover:bg-[#0369A1] text-white text-sm font-semibold px-4 py-2.5 rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  {copiedLink ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  {copiedLink ? 'Enlace copiado' : 'Copiar enlace directo'}
                </button>
                <span className="font-mono text-xs text-[#64748B] truncate max-w-full">
                  {joinUrl}
                </span>
              </div>

              {networkInfo.lanIps.length > 1 &&
                (window.location.hostname === 'localhost' ||
                  window.location.hostname === '127.0.0.1') && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-[#64748B]">
                    <span>Interfaz de red:</span>
                    {networkInfo.lanIps.map((ip) => (
                      <button
                        key={ip}
                        onClick={() => setSelectedLanIp(ip)}
                        className={`font-mono px-2 py-1 rounded border cursor-pointer transition-colors ${
                          selectedLanIp === ip
                            ? 'bg-[#0F172A] text-white border-[#0F172A]'
                            : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        {ip}
                      </button>
                    ))}
                  </div>
                )}
            </div>

            <div className="flex flex-col items-center justify-center gap-2 md:pl-6 md:border-l md:border-[#E2E8F0]">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`Código QR para unirse a la sala ${roomCode}`}
                  width={184}
                  height={184}
                  className="w-44 h-44 md:w-48 md:h-48 rounded-xl border border-[#E2E8F0] bg-white p-2"
                />
              ) : (
                <div className="w-44 h-44 md:w-48 md:h-48 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-center text-xs text-[#64748B]">
                  Generando QR...
                </div>
              )}
              <span className="text-[11px] font-medium text-[#64748B]">
                Escanear para unirse
              </span>
            </div>
          </section>

          {/* Connected Teams + Turn Settings */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <section className="lg:col-span-2 bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm flex flex-col gap-4">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#059669]" />
                  <h2 className="text-base font-semibold text-[#0F172A]">
                    Empresas conectadas ({roomState.companies.length})
                  </h2>
                </div>
                <span className="text-xs font-medium text-[#059669]">
                  Listas para empezar
                </span>
              </div>

              {roomState.companies.length === 0 ? (
                <div className="py-10 text-center text-sm text-[#64748B]">
                  Esperando a que los grupos se unan desde sus dispositivos...
                </div>
              ) : (
                <div className="divide-y divide-[#E2E8F0]">
                  {roomState.companies.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between py-2.5 gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: c.color }}
                        />
                        <span className="font-semibold text-sm text-[#0F172A] truncate">
                          {c.nombre}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-xs whitespace-nowrap ${
                            c.connected ? 'text-[#059669]' : 'text-[#DC2626]'
                          }`}
                        >
                          {c.connected ? (
                            <Wifi className="w-3.5 h-3.5" />
                          ) : (
                            <WifiOff className="w-3.5 h-3.5" />
                          )}
                          {c.connected ? 'Conectada' : 'Sin conexión'}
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
                        className="inline-flex items-center gap-1.5 text-xs text-[#DC2626] hover:bg-[#FEF2F2] font-medium px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors shrink-0"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        Retirar
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-5">
              <div className="flex flex-col gap-4">
                <div className="flex items-center gap-2 border-b border-[#E2E8F0] pb-3">
                  <Clock className="w-4 h-4 text-[#0284C7]" />
                  <h2 className="text-base font-semibold text-[#0F172A]">
                    Configuración de turnos
                  </h2>
                </div>

                <div>
                  <label
                    htmlFor="minutos-turno"
                    className="block text-xs font-semibold text-[#334155] mb-1.5"
                  >
                    Duración por turno (minutos)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="minutos-turno"
                      type="number"
                      min={1}
                      max={120}
                      value={minutosInput}
                      onChange={(e) => setMinutosInput(e.target.value)}
                      className="w-24 border border-[#CBD5E1] rounded-lg px-3 py-2 text-center text-sm font-mono tabular-nums focus:outline-none focus:border-[#0284C7]"
                    />
                    <button
                      onClick={() => aplicarConfigTemporizador()}
                      className="bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] text-xs font-semibold px-3.5 py-2 rounded-lg cursor-pointer transition-colors"
                    >
                      Aplicar
                    </button>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-[#334155] leading-relaxed cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoAdvanceInput}
                    onChange={(e) =>
                      aplicarConfigTemporizador(e.target.checked, undefined)
                    }
                    className="mt-0.5 accent-[#059669]"
                  />
                  <span>
                    Bloquear respuestas y avanzar automáticamente al agotarse el
                    tiempo.
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs text-[#334155] leading-relaxed cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoResolveAllInput}
                    onChange={(e) =>
                      aplicarConfigTemporizador(undefined, e.target.checked)
                    }
                    className="mt-0.5 accent-[#059669]"
                  />
                  <span>
                    Resolver automáticamente en cuanto envíen todas las empresas
                    activas.
                  </span>
                </label>

                <button
                  type="button"
                  onClick={() => setSoundEnabled((v) => !v)}
                  className="inline-flex items-center justify-between gap-2 w-full px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-xs font-medium text-[#334155] cursor-pointer transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    {soundEnabled ? (
                      <Volume2 className="w-4 h-4 text-[#059669]" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-[#64748B]" />
                    )}
                    Avisos sonoros (últimos 10 s y cierres)
                  </span>
                  <span className="font-semibold text-[#0F172A]">
                    {soundEnabled ? 'Activo' : 'Silenciado'}
                  </span>
                </button>
              </div>

              <button
                disabled={roomState.companies.length === 0}
                onClick={() => send({ type: 'host:start', roomCode, hostToken })}
                className="w-full inline-flex items-center justify-center gap-2 bg-[#059669] hover:bg-[#047857] disabled:bg-[#CBD5E1] disabled:text-[#64748B] text-white font-semibold py-3 px-4 rounded-xl text-sm cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Lock className="w-4 h-4" />
                Bloquear sala y comenzar
              </button>
            </section>
          </div>
        </main>
      </div>
    );
  }

  // FINISHED VIEW
  if (roomState.phase === 'finished') {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
        <header className="bg-white border-b border-[#E2E8F0] px-4 md:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="text-base md:text-lg font-bold text-[#0F172A] truncate">
              Clasificación final · Sala{' '}
              <span className="font-mono text-[#0284C7]">{roomCode}</span>
            </h1>
            {roomState.market && (
              <span className="hidden md:inline text-xs font-mono text-[#64748B] whitespace-nowrap">
                · Año {roomState.market.ano_actual} · {roomState.market.turno_actual} turnos
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ProjectorToggleButton />
            <button
              onClick={crearNuevaSala}
              className="inline-flex items-center gap-1.5 bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Nueva sala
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
          {roomState.market && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-sm">
                <div className="text-xs text-[#64748B] font-medium">Año de cierre</div>
                <div className="text-2xl font-mono font-bold text-[#0F172A] mt-0.5 tabular-nums">
                  {roomState.market.ano_actual}
                </div>
              </div>
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-sm">
                <div className="text-xs text-[#64748B] font-medium">Población final</div>
                <div className="text-2xl font-mono font-bold text-[#0F172A] mt-0.5 tabular-nums">
                  {fmtEur(roomState.market.poblacion)}
                </div>
              </div>
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-sm">
                <div className="text-xs text-[#64748B] font-medium">Poder adquisitivo</div>
                <div className="text-2xl font-mono font-bold text-[#0F172A] mt-0.5 tabular-nums">
                  {roomState.market.poder_adquisitivo.toFixed(2)}
                </div>
              </div>
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-sm">
                <div className="text-xs text-[#64748B] font-medium">IPC final</div>
                <div className="text-2xl font-mono font-bold text-[#0284C7] mt-0.5 tabular-nums">
                  {roomState.market.ipc_actual.toFixed(1)}
                </div>
              </div>
            </div>
          )}

          {aviso && (
            <div className={`px-4 py-2.5 rounded-lg border text-sm font-medium ${noticeClass}`}>
              {aviso.texto}
            </div>
          )}

          <section className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#0F172A]">
                Ranking de constructoras
              </h2>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() =>
                    send({ type: 'host:request_report', roomCode, hostToken })
                  }
                  className="inline-flex items-center gap-1.5 bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Exportar informe (.txt)
                </button>
                <button
                  onClick={() =>
                    send({ type: 'host:request_save', roomCode, hostToken })
                  }
                  className="inline-flex items-center gap-1.5 bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  Guardar partida (.json)
                </button>
              </div>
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
                  {roomState.ranking.map((emp, i) => (
                    <tr key={emp.id} className="hover:bg-[#F8FAFC]">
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
                        {emp.rentabilidad_media.toFixed(1)}%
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
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-2">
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
                Pirámide demográfica
              </button>
            </div>
          </div>

          {chartSource && (showFinalCapital || showFinalPiramide) && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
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

  // PLAYING / RESOLVING VIEW
  const market = roomState.market!;
  const activas = roomState.companies.filter((c) => !c.quebrada);
  const enviadasCount = activas.filter((c) => c.submitted).length;

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Top bar */}
      <header className="bg-white border-b border-[#E2E8F0] px-4 md:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-base md:text-lg font-bold text-[#0F172A] truncate">
            Sala <span className="font-mono text-[#0284C7]">{roomCode}</span>
          </h1>
          <span className="hidden sm:inline text-xs text-[#64748B] whitespace-nowrap">
            · Año {market.ano_actual} · Turno {market.turno_actual + 1}/
            {market.max_turnos} · Admisión cerrada
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <ProjectorToggleButton />
          <button
            onClick={() => setSoundEnabled((v) => !v)}
            title={soundEnabled ? 'Silenciar avisos' : 'Activar avisos sonoros'}
            aria-label={soundEnabled ? 'Silenciar avisos' : 'Activar avisos sonoros'}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#334155] cursor-pointer shrink-0 transition-colors"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-[#059669]" />
            ) : (
              <VolumeX className="w-4 h-4 text-[#64748B]" />
            )}
          </button>
          <button
            onClick={() =>
              send({ type: 'host:request_save', roomCode, hostToken })
            }
            className="inline-flex items-center gap-1.5 bg-white hover:bg-[#F8FAFC] text-[#0F172A] border border-[#E2E8F0] text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            Guardar
          </button>
          <button
            onClick={crearNuevaSala}
            className="inline-flex items-center gap-1.5 bg-white hover:bg-[#F8FAFC] text-[#0F172A] border border-[#E2E8F0] text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Nueva sala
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
        {/* Market News Banner */}
        <div className="bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] px-4 py-2.5 rounded-xl flex items-center justify-center gap-2.5 text-sm font-semibold text-center">
          <Newspaper className="w-4 h-4 shrink-0 text-[#D97706]" />
          <span>{market.evento_anunciado[0].toUpperCase()}</span>
        </div>

        {/* Resolving / Locked Banner */}
        {(roomState.timer.locked || roomState.phase === 'resolving') && (
          <div
            className={`px-4 py-2.5 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 text-center ${
              roomState.resolvingReason === 'all_submitted'
                ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
            }`}
          >
            {roomState.resolvingReason === 'all_submitted' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <Lock className="w-4 h-4 shrink-0" />
            )}
            <span>
              {roomState.phase === 'resolving'
                ? roomState.resolvingReason === 'all_submitted'
                  ? 'Todos los equipos han confirmado — resolviendo turno...'
                  : roomState.resolvingReason === 'manual'
                    ? 'Resolviendo turno y avanzando...'
                    : 'Tiempo agotado — introducción bloqueada, resolviendo turno...'
                : 'Tiempo agotado — introducción bloqueada. Pulsa «Resolver ahora» para avanzar.'}
            </span>
          </div>
        )}

        {/* Final 10s visual warning */}
        {isUrgent10s && (
          <div className="urgent-pulse bg-[#FEF2F2] border border-[#FCA5A5] text-[#B91C1C] px-4 py-2 rounded-xl flex items-center justify-center gap-2 text-sm font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Últimos {roomState.timer.remainingSec} segundos para enviar
              decisiones.
            </span>
          </div>
        )}

        {aviso && (
          <div className={`px-4 py-2.5 rounded-lg border text-sm font-medium ${noticeClass}`}>
            {aviso.texto}
          </div>
        )}

        {/* Market KPI Strip + Timer Panel */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <section className="lg:col-span-2 bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <div className="text-xs text-[#64748B] font-medium">Población</div>
                <div className="text-xl font-mono font-bold text-[#0F172A] mt-0.5 tabular-nums">
                  {fmtEur(market.poblacion)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#64748B] font-medium">
                  Poder adquisitivo
                </div>
                <div className="text-xl font-mono font-bold text-[#0F172A] mt-0.5 tabular-nums">
                  {market.poder_adquisitivo.toFixed(2)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#64748B] font-medium">IPC actual</div>
                <div className="text-xl font-mono font-bold text-[#0284C7] mt-0.5 tabular-nums">
                  {market.ipc_actual.toFixed(1)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#64748B] font-medium">
                  Demanda neta
                </div>
                <div className="text-xl font-mono font-bold text-[#059669] mt-0.5 tabular-nums">
                  {fmtEur(market.demanda_neta)}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
              <span className="font-medium">Coste base por vivienda:</span>
              <span className="font-mono tabular-nums text-[#0F172A]">
                Baja <strong>{fmtEur(market.costes_actuales.Baja)} €</strong> ·
                Media <strong>{fmtEur(market.costes_actuales.Media)} €</strong>{' '}
                · Alta <strong>{fmtEur(market.costes_actuales.Alta)} €</strong>
              </span>
            </div>
          </section>

          <section
            className={`bg-white border rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-3 ${
              isUrgent10s
                ? 'border-[#DC2626] urgent-pulse'
                : 'border-[#E2E8F0]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Tiempo del turno
              </span>
              <span className="text-xs font-mono font-semibold text-[#0F172A] tabular-nums">
                {enviadasCount}/{activas.length} listas
              </span>
            </div>

            <div
              className={`text-5xl font-mono font-bold text-center tracking-tight tabular-nums ${
                isUrgent10s || roomState.timer.locked
                  ? 'text-[#DC2626]'
                  : roomState.timer.remainingSec <= 30
                    ? 'text-[#D97706]'
                    : 'text-[#0F172A]'
              }`}
            >
              {formatClock(roomState.timer.remainingSec)}
            </div>

            <div className="w-full h-2 bg-[#E2E8F0] rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  roomState.timer.locked || isUrgent10s
                    ? 'bg-[#DC2626]'
                    : ratioTimer <= 0.25
                      ? 'bg-[#D97706]'
                      : 'bg-[#059669]'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, ratioTimer * 100))}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <button
                onClick={() =>
                  send({ type: 'host:toggle_pause', roomCode, hostToken })
                }
                className="inline-flex items-center gap-1 bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] text-xs font-semibold px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors"
              >
                {roomState.timer.paused ? (
                  <Play className="w-3.5 h-3.5 text-[#059669]" />
                ) : (
                  <Pause className="w-3.5 h-3.5 text-[#D97706]" />
                )}
                {roomState.timer.paused ? 'Reanudar' : 'Pausar'}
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
                className="bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] text-xs font-mono font-semibold px-2 py-1.5 rounded-lg cursor-pointer transition-colors"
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
                className="bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] text-xs font-mono font-semibold px-2 py-1.5 rounded-lg cursor-pointer transition-colors"
              >
                -30s
              </button>
              <button
                onClick={() =>
                  send({ type: 'host:advance_now', roomCode, hostToken })
                }
                className="inline-flex items-center gap-1 bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors"
              >
                <SkipForward className="w-3.5 h-3.5" />
                Resolver
              </button>
            </div>
          </section>
        </div>

        {/* Live Companies Table */}
        <section className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Estado de las empresas en tiempo real
            </h2>
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setShowIpc((v) => !v)}
                className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border cursor-pointer transition-colors ${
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
                className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border cursor-pointer transition-colors ${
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
                className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                  showPiramide
                    ? 'bg-[#0F172A] text-white border-[#0F172A]'
                    : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC]'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                Pirámide
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569] text-xs uppercase tracking-wider">
                  <th className="py-2.5 px-4 text-left">Empresa</th>
                  <th className="py-2.5 px-4 text-center">Decisión</th>
                  <th className="py-2.5 px-4 text-right">Capital</th>
                  <th className="py-2.5 px-4 text-center">Stock</th>
                  <th className="py-2.5 px-4 text-right">Préstamo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {roomState.companies.map((emp) => (
                  <tr key={emp.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: emp.color }}
                        />
                        <span
                          className={`font-semibold ${
                            emp.quebrada
                              ? 'line-through text-[#94A3B8]'
                              : 'text-[#0F172A]'
                          }`}
                        >
                          {emp.nombre}
                        </span>
                        {!emp.connected && !emp.quebrada && (
                          <span className="text-xs text-[#DC2626]">
                            · Reconectando
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-center text-xs font-semibold">
                      {emp.quebrada ? (
                        <span className="text-[#DC2626]">Quebrada</span>
                      ) : roomState.timer.locked ? (
                        <span className="text-[#B91C1C]">
                          {emp.submitted ? 'Enviada (bloqueada)' : 'Sin enviar'}
                        </span>
                      ) : emp.submitted ? (
                        <span className="inline-flex items-center gap-1 text-[#059669]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Lista
                        </span>
                      ) : (
                        <span className="text-[#64748B]">Decidiendo...</span>
                      )}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                        emp.dinero < 0 ? 'text-[#DC2626]' : 'text-[#059669]'
                      }`}
                    >
                      {fmtEur(emp.dinero)} €
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-xs text-[#475569] tabular-nums">
                      {emp.stock_b}B · {emp.stock_m}M · {emp.stock_a}A
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-[#0284C7] tabular-nums">
                      {emp.prestamo_pendiente > 0
                        ? `${fmtEur(emp.prestamo_pendiente)} €`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Charts */}
        {chartSource && (showIpc || showRentabilidad || showPiramide) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {showIpc && <IpcChart simulador={chartSource} />}
            {showRentabilidad && <RentabilidadChart simulador={chartSource} />}
            {showPiramide && <PiramideChart simulador={chartSource} />}
          </div>
        )}

        {/* Turn History Console */}
        <section className="bg-[#0F172A] rounded-2xl border border-[#1E293B] overflow-hidden shadow-sm">
          <div className="px-4 py-2 border-b border-[#1E293B] flex items-center justify-between text-[11px] font-mono text-[#94A3B8]">
            <span>Registro de turnos</span>
            <span>{logs.length} resueltos</span>
          </div>
          <pre
            ref={logRef}
            className="text-[#E2E8F0] font-mono text-xs leading-relaxed p-4 overflow-y-auto whitespace-pre-wrap min-h-[140px] max-h-60"
          >
            {logs.length > 0
              ? logs.join('\n')
              : 'Partida iniciada. Esperando decisiones de las empresas para resolver el primer turno...'}
          </pre>
        </section>
      </main>
    </div>
  );
}
