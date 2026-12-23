import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Anchor,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  Fish,
  Lock,
  Pause,
  Play,
  RefreshCw,
  SkipForward,
  UserX,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import * as config from '../../pesca/config';
import {
  fmtEurPesca,
  fmtIntPesca,
  formatClock,
  getEcosystemStatusLabel,
  PESCA_DEFAULT_TIMER_SEC,
} from '../../pesca/pescaLogic';
import { usePescaSocket } from '../../pesca/pescaSocket';
import type {
  PescaClientToServerMessage,
  PescaRoomStateDTO,
  PescaServerToClientMessage,
} from '../../pesca/protocol';
import {
  playTurnLockedChime,
  playTurnResolvedChime,
  playWarningChime,
} from '../../inmobiliario/audioChime';
import { FishingCapitalChart, PopulationChart } from './FishingCharts';

interface NetworkInfo {
  lanIps: string[];
  port: number;
}

function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function bindPescaHostCookie(
  roomCode: string,
  hostToken: string,
): Promise<void> {
  try {
    await fetch('/api/pesca/session/bind-host', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ roomCode, hostToken }),
    });
  } catch {
    // Non-fatal: active WebSocket session still works
  }
}

async function clearPescaHostCookie(): Promise<void> {
  try {
    await fetch('/api/pesca/session/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ role: 'host' }),
    });
  } catch {
    // Ignore transient errors
  }
}

export function FishingServer({ onBack }: { onBack: () => void }) {
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [hostToken, setHostToken] = useState<string | null>(null);
  const [roomState, setRoomState] = useState<PescaRoomStateDTO | null>(null);
  const [aviso, setAviso] = useState<{
    tipo: 'error' | 'info' | 'success';
    texto: string;
  } | null>(null);
  const [minutosInput, setMinutosInput] = useState(
    String(Math.max(1, Math.floor(PESCA_DEFAULT_TIMER_SEC / 60))),
  );
  const [autoAdvanceInput, setAutoAdvanceInput] = useState(true);
  const [autoResolveAllInput, setAutoResolveAllInput] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [copiedLink, setCopiedLink] = useState(false);

  const [networkInfo, setNetworkInfo] = useState<NetworkInfo>({
    lanIps: [],
    port: 3000,
  });
  const [selectedLanIp, setSelectedLanIp] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const [logs, setLogs] = useState<string[]>([]);
  const lastLogMesRef = useRef<number>(-1);
  const logRef = useRef<HTMLPreElement>(null);
  const requestedRoomRef = useRef(false);
  const soundEnabledRef = useRef(soundEnabled);
  const prevRemainingRef = useRef<number | null>(null);
  const prevLockedRef = useRef<boolean>(false);
  const prevMesIdxRef = useRef<number | null>(null);
  const prevPhaseRef = useRef<PescaRoomStateDTO['phase'] | null>(null);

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
        if (data.lanIps.length > 0) setSelectedLanIp(data.lanIps[0]);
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
    return `${base}/?modo=pesca-cliente&sala=${encodeURIComponent(roomCode)}`;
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

  const sendRef = useRef<((msg: PescaClientToServerMessage) => boolean) | null>(
    null,
  );

  const handleMessage = useCallback((msg: PescaServerToClientMessage) => {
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
        prevMesIdxRef.current = msg.state.ecosystem?.mes_idx ?? null;
        prevPhaseRef.current = msg.state.phase;
        if (msg.resumed && msg.state.lastMonth) {
          lastLogMesRef.current = msg.state.lastMonth.mes_idx;
          setLogs([msg.state.lastMonth.log_text]);
          setAviso({
            tipo: 'info',
            texto: `Sala ${msg.roomCode} recuperada automáticamente tras recargar.`,
          });
        } else {
          setLogs([]);
          lastLogMesRef.current = -1;
          setAviso(null);
        }
        void bindPescaHostCookie(msg.roomCode, msg.hostToken);
        break;
      case 'host:no_session':
        sendRef.current?.({
          type: 'host:create',
          perfil: config.PERFIL_POR_DEFECTO,
          durationSec: PESCA_DEFAULT_TIMER_SEC,
          autoAdvance: true,
          autoResolveAllSubmitted: true,
        });
        break;
      case 'room:state': {
        const next = msg.state;
        const nextMes = next.ecosystem?.mes_idx ?? null;
        if (
          soundEnabledRef.current &&
          prevMesIdxRef.current !== null &&
          nextMes !== null &&
          nextMes > prevMesIdxRef.current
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
        prevMesIdxRef.current = nextMes;
        prevLockedRef.current = next.timer.locked;
        prevRemainingRef.current = next.timer.remainingSec;
        prevPhaseRef.current = next.phase;

        setRoomState(next);
        if (next.lastMonth && next.lastMonth.mes_idx > lastLogMesRef.current) {
          lastLogMesRef.current = next.lastMonth.mes_idx;
          setLogs((prev) => [...prev, next.lastMonth!.log_text]);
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
        downloadTextFile(msg.filename, msg.content);
        setAviso({
          tipo: 'success',
          texto: `Informe descargado (${msg.filename}).`,
        });
        break;
      case 'error':
        setAviso({ tipo: 'error', texto: msg.message });
        break;
    }
  }, []);

  const { connected, send } = usePescaSocket(handleMessage);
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
    await clearPescaHostCookie();
    setRoomCode(null);
    setHostToken(null);
    setRoomState(null);
    setLogs([]);
    lastLogMesRef.current = -1;
    setAviso(null);
    prevRemainingRef.current = null;
    prevLockedRef.current = false;
    prevMesIdxRef.current = null;
    prevPhaseRef.current = null;
    requestedRoomRef.current = true;
    const mins = Math.max(
      1,
      Math.min(120, Number.parseInt(minutosInput, 10) || 3),
    );
    send({
      type: 'host:create',
      perfil: roomState?.perfil ?? config.PERFIL_POR_DEFECTO,
      durationSec: mins * 60,
      autoAdvance: autoAdvanceInput,
      autoResolveAllSubmitted: autoResolveAllInput,
    });
  };

  const aplicarConfig = (overrides?: {
    perfil?: string;
    autoAdvance?: boolean;
    autoResolveAllSubmitted?: boolean;
    notifyTimer?: boolean;
  }) => {
    if (!roomCode || !hostToken) return;
    const mins = Number.parseInt(minutosInput, 10);
    if (overrides?.notifyTimer && (Number.isNaN(mins) || mins < 1 || mins > 120)) {
      setAviso({ tipo: 'error', texto: 'Introduce entre 1 y 120 minutos.' });
      return;
    }
    const autoAdv = overrides?.autoAdvance ?? autoAdvanceInput;
    const autoRes =
      overrides?.autoResolveAllSubmitted ?? autoResolveAllInput;
    setAutoAdvanceInput(autoAdv);
    setAutoResolveAllInput(autoRes);
    send({
      type: 'host:set_config',
      roomCode,
      hostToken,
      perfil: overrides?.perfil,
      durationSec:
        !Number.isNaN(mins) && mins >= 1 && mins <= 120 ? mins * 60 : undefined,
      autoAdvance: autoAdv,
      autoResolveAllSubmitted: autoRes,
    });
    if (overrides?.notifyTimer) {
      setAviso({
        tipo: 'success',
        texto: `Configuración guardada (${mins} min/mes).`,
      });
    }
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

  const noticeClass =
    aviso?.tipo === 'error'
      ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
      : aviso?.tipo === 'success'
        ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
        : 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]';

  // LOADING / CONNECTING
  if (!roomState || !roomCode || !hostToken) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-6">
        <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm p-8 text-center max-w-md w-full flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center">
            {connected ? (
              <RefreshCw className="w-6 h-6 animate-spin" />
            ) : (
              <WifiOff className="w-6 h-6" />
            )}
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#0F172A]">
              Pesca · Profesor (Servidor)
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

  // LOBBY VIEW
  if (roomState.phase === 'lobby') {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
        <header className="bg-white border-b border-[#E2E8F0] px-4 md:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="text-base md:text-lg font-bold text-[#0F172A] truncate">
              Sala de espera · Ecosistema Pesquero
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

          {/* Join Code & QR */}
          <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 md:p-8 shadow-sm grid grid-cols-1 md:grid-cols-[1fr_auto] gap-6 items-center">
            <div className="flex flex-col gap-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Código de sala para alumnos
              </div>
              <div
                data-testid="pesca-room-code"
                className="text-5xl md:text-7xl font-mono font-bold tracking-[0.18em] text-[#0F172A] leading-none tabular-nums"
              >
                {roomCode}
              </div>
              <p className="text-sm text-[#475569] max-w-xl">
                Escanea el código QR o abre el enlace en cada dispositivo del
                aula para entrar directamente en{' '}
                <strong className="text-[#0F172A]">Modo Alumno (Pesca)</strong>{' '}
                y elegir el nombre de tu empresa pesquera.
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
                  alt={`Código QR para unirse a la sala de pesca ${roomCode}`}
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

          {/* Connected Teams + Settings */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <section className="lg:col-span-2 bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm flex flex-col gap-4">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#0284C7]" />
                  <h2 className="text-base font-semibold text-[#0F172A]">
                    Flotas conectadas ({roomState.teams.length})
                  </h2>
                </div>
                <span className="text-xs font-medium text-[#0284C7]">
                  Listas para zarpar
                </span>
              </div>

              {roomState.teams.length === 0 ? (
                <div className="py-10 text-center text-sm text-[#64748B]">
                  Esperando a que los grupos se unan desde sus dispositivos...
                </div>
              ) : (
                <div className="divide-y divide-[#E2E8F0]">
                  {roomState.teams.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between py-2.5 gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: t.color }}
                        />
                        <span className="font-semibold text-sm text-[#0F172A] truncate">
                          {t.nombre}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-xs whitespace-nowrap ${
                            t.connected ? 'text-[#059669]' : 'text-[#DC2626]'
                          }`}
                        >
                          {t.connected ? (
                            <Wifi className="w-3.5 h-3.5" />
                          ) : (
                            <WifiOff className="w-3.5 h-3.5" />
                          )}
                          {t.connected ? 'Conectada' : 'Sin conexión'}
                        </span>
                      </div>
                      <button
                        onClick={() =>
                          send({
                            type: 'host:kick',
                            roomCode,
                            hostToken,
                            teamId: t.id,
                          })
                        }
                        aria-label={`Retirar a ${t.nombre}`}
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
                  <Fish className="w-4 h-4 text-[#0284C7]" />
                  <h2 className="text-base font-semibold text-[#0F172A]">
                    Configuración de la partida
                  </h2>
                </div>

                <div>
                  <label
                    htmlFor="pesca-escenario"
                    className="block text-xs font-semibold text-[#334155] mb-1.5"
                  >
                    Escenario biológico y económico
                  </label>
                  <select
                    id="pesca-escenario"
                    value={roomState.perfil}
                    onChange={(e) => aplicarConfig({ perfil: e.target.value })}
                    className="w-full border border-[#CBD5E1] rounded-lg px-3 py-2 text-sm bg-white text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                  >
                    {Object.keys(config.PERFILES_DIFICULTAD).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="pesca-minutos-turno"
                    className="block text-xs font-semibold text-[#334155] mb-1.5"
                  >
                    Duración por mes (minutos)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="pesca-minutos-turno"
                      type="number"
                      min={1}
                      max={120}
                      value={minutosInput}
                      onChange={(e) => setMinutosInput(e.target.value)}
                      className="w-24 border border-[#CBD5E1] rounded-lg px-3 py-2 text-center text-sm font-mono tabular-nums focus:outline-none focus:border-[#0284C7]"
                    />
                    <button
                      onClick={() => aplicarConfig({ notifyTimer: true })}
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
                      aplicarConfig({ autoAdvance: e.target.checked })
                    }
                    className="mt-0.5 accent-[#0284C7]"
                  />
                  <span>
                    Bloquear decisiones y avanzar automáticamente al agotarse el
                    tiempo.
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs text-[#334155] leading-relaxed cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoResolveAllInput}
                    onChange={(e) =>
                      aplicarConfig({
                        autoResolveAllSubmitted: e.target.checked,
                      })
                    }
                    className="mt-0.5 accent-[#0284C7]"
                  />
                  <span>
                    Resolver automáticamente en cuanto envíen todos los equipos.
                  </span>
                </label>

                <button
                  type="button"
                  onClick={() => setSoundEnabled((v) => !v)}
                  className="inline-flex items-center justify-between gap-2 w-full px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-xs font-medium text-[#334155] cursor-pointer transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    {soundEnabled ? (
                      <Volume2 className="w-4 h-4 text-[#0284C7]" />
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
                disabled={roomState.teams.length === 0}
                onClick={() => send({ type: 'host:start', roomCode, hostToken })}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 bg-[#0284C7] hover:bg-[#0369A1] disabled:bg-[#CBD5E1] disabled:text-[#64748B] text-white font-semibold py-3 px-4 rounded-xl text-sm cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Anchor className="w-4 h-4" />
                Bloquear sala y zarpar
              </button>
            </section>
          </div>
        </main>
      </div>
    );
  }

  // FINISHED VIEW
  if (roomState.phase === 'finished' && roomState.ecosystem) {
    const eco = roomState.ecosystem;
    const status = eco.estado_ecosistema_final ?? 'debil';
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
        <header className="bg-white border-b border-[#E2E8F0] px-4 md:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="text-base md:text-lg font-bold text-[#0F172A] truncate">
              Clasificación final · Sala{' '}
              <span className="font-mono text-[#0284C7]">{roomCode}</span>
            </h1>
            <span className="hidden md:inline text-xs font-mono text-[#64748B] whitespace-nowrap">
              · {eco.perfil_nombre} · 12 meses
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={crearNuevaSala}
              className="inline-flex items-center gap-1.5 bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-sm">
              <div className="text-xs text-[#64748B] font-medium">
                Población final
              </div>
              <div className="text-2xl font-mono font-bold text-[#0F172A] mt-0.5 tabular-nums">
                {fmtIntPesca(eco.poblacion_final ?? 0)} peces
              </div>
            </div>
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-sm">
              <div className="text-xs text-[#64748B] font-medium">
                Estado del ecosistema
              </div>
              <div
                className={`text-lg font-bold mt-1 ${
                  status === 'colapsado'
                    ? 'text-[#DC2626]'
                    : status === 'sostenible'
                      ? 'text-[#059669]'
                      : 'text-[#D97706]'
                }`}
              >
                {getEcosystemStatusLabel(status)}
              </div>
            </div>
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-sm">
              <div className="text-xs text-[#64748B] font-medium">
                Escenario
              </div>
              <div className="text-base font-bold text-[#0F172A] mt-1">
                {eco.perfil_nombre}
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
                Ranking de flotas pesqueras
              </h2>
              <button
                onClick={() =>
                  send({ type: 'host:request_report', roomCode, hostToken })
                }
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
                    <th className="py-3 px-4 text-left">Equipo</th>
                    <th className="py-3 px-4 text-right">Capital final</th>
                    <th className="py-3 px-4 text-right">Capturas totales</th>
                    <th className="py-3 px-4 text-right">Barcos acumulados</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {roomState.ranking.map((t, i) => (
                    <tr key={t.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4 text-center font-mono font-semibold text-[#64748B] tabular-nums">
                        {i + 1}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: t.color }}
                          />
                          <span className="font-semibold text-[#0F172A]">
                            {t.nombre}
                          </span>
                        </div>
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                          t.dinero < 0 ? 'text-[#DC2626]' : 'text-[#059669]'
                        }`}
                      >
                        {fmtEurPesca(t.dinero)} €
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[#334155] tabular-nums">
                        {fmtIntPesca(t.total_captura)} peces
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[#334155] tabular-nums">
                        {t.total_barcos}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <PopulationChart ecosystem={eco} finished={true} className="h-80" />
            <FishingCapitalChart
              teams={roomState.teams}
              mesesLabels={eco.historial_meses}
              className="h-80"
            />
          </div>
        </main>
      </div>
    );
  }

  // PLAYING / RESOLVING VIEW
  const eco = roomState.ecosystem!;
  const enviadasCount = roomState.teams.filter((t) => t.submitted).length;
  const ratioTimer =
    roomState.timer.remainingSec / Math.max(1, roomState.timer.durationSec);
  const isUrgent10s =
    roomState.phase === 'playing' &&
    !roomState.timer.locked &&
    !roomState.timer.paused &&
    roomState.timer.remainingSec <= 10;

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-[#E2E8F0] px-4 md:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-base md:text-lg font-bold text-[#0F172A] truncate">
            Sala <span className="font-mono text-[#0284C7]">{roomCode}</span>
          </h1>
          <span className="hidden sm:inline text-xs text-[#64748B] whitespace-nowrap">
            · {eco.perfil_nombre} · {eco.mes_actual} ({eco.mes_idx + 1}/
            {eco.total_meses})
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setSoundEnabled((v) => !v)}
            title={soundEnabled ? 'Silenciar avisos' : 'Activar avisos sonoros'}
            aria-label={
              soundEnabled ? 'Silenciar avisos' : 'Activar avisos sonoros'
            }
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#334155] cursor-pointer shrink-0 transition-colors"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-[#0284C7]" />
            ) : (
              <VolumeX className="w-4 h-4 text-[#64748B]" />
            )}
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
        {/* Ecological Alert Banner from Last Month */}
        {roomState.lastMonth?.alerta_ecologica === 'critica' && (
          <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 text-sm font-semibold text-center">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              ALERTA ECOLÓGICA (Efecto Allee): stock en colapso crítico; la
              población decrece de forma natural.
            </span>
          </div>
        )}
        {roomState.lastMonth?.alerta_ecologica === 'aviso' && (
          <div className="bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 text-sm font-semibold text-center">
            <AlertTriangle className="w-4 h-4 shrink-0 text-[#D97706]" />
            <span>
              AVISO ECOLÓGICO (Efecto Allee): stock en zona de peligro;
              reproducción reducida al{' '}
              {(roomState.lastMonth.factor_allee * 100).toFixed(0)}%.
            </span>
          </div>
        )}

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
                  ? 'Todos los equipos han confirmado — resolviendo mes...'
                  : 'Tiempo agotado — introducción bloqueada, resolviendo mes...'
                : 'Tiempo agotado — introducción bloqueada. Pulsa «Resolver mes» para avanzar.'}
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

        {/* Top Row: Market KPIs + Timer Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
          <section className="lg:col-span-2 bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4">
            <div className="flex items-baseline justify-between border-b border-[#E2E8F0] pb-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Mes actual
                </div>
                <div className="text-2xl font-bold text-[#0F172A] mt-0.5">
                  {eco.mes_actual}
                </div>
              </div>
              <span className="font-mono text-sm font-semibold text-[#0284C7] tabular-nums">
                {eco.mes_idx + 1}/{eco.total_meses}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <div className="text-xs text-[#64748B] font-medium">
                  Alquiler barco
                </div>
                <div className="text-lg font-mono font-bold text-[#0F172A] mt-0.5 tabular-nums">
                  {fmtEurPesca(eco.precio_barco)} €
                </div>
              </div>
              <div>
                <div className="text-xs text-[#64748B] font-medium">
                  Pescado (est.)
                </div>
                <div className="text-lg font-mono font-bold text-[#0284C7] mt-0.5 tabular-nums">
                  {fmtEurPesca(eco.precio_pescado_est)} €/ud
                </div>
                <div className="text-[11px] font-mono text-[#64748B]">
                  dem. x{eco.demanda_idx.toFixed(1)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#64748B] font-medium">
                  Coste fijo
                </div>
                <div className="text-sm font-mono font-semibold text-[#0F172A] mt-1 tabular-nums">
                  {config.COSTE_FIJO_OPERATIVO} €
                </div>
                <div className="text-[11px] text-[#64748B]">
                  amarre: {config.COSTE_FIJO_AMARRE} €
                </div>
              </div>
              <div>
                <div className="text-xs text-[#64748B] font-medium">
                  Línea crédito
                </div>
                <div className="text-sm font-mono font-semibold text-[#0F172A] mt-1 tabular-nums">
                  {config.LIMITE_CREDITO.toLocaleString('en-US')} €
                </div>
                <div className="text-[11px] text-[#64748B]">
                  {(config.TASA_INTERES_CREDITO * 100).toFixed(0)}% interés
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0] text-xs text-[#64748B]">
              <span>
                El precio real del pescado dependerá de la captura total de este
                mes.
              </span>
              <span className="font-mono">
                +{(eco.recargo_barco_extra * 100).toFixed(0)}% extra si &gt;{' '}
                {config.BARCOS_REF_POR_EQUIPO} barcos
              </span>
            </div>
          </section>

          {/* Timer Panel */}
          <section className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Temporizador del mes
                </div>
                <div
                  className={`text-4xl font-mono font-bold mt-1 tabular-nums ${
                    isUrgent10s || roomState.timer.locked
                      ? 'text-[#DC2626]'
                      : roomState.timer.remainingSec <= 30
                        ? 'text-[#D97706]'
                        : 'text-[#0F172A]'
                  }`}
                >
                  {formatClock(roomState.timer.remainingSec)}
                </div>
              </div>
              <div className="text-right text-xs text-[#64748B]">
                <div className="font-semibold text-[#0F172A]">Confirmaciones</div>
                <div className="text-lg font-mono font-bold text-[#0284C7] tabular-nums">
                  {enviadasCount}/{roomState.teams.length}
                </div>
              </div>
            </div>

            <div className="w-full h-2 bg-[#E2E8F0] rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  roomState.timer.locked || isUrgent10s
                    ? 'bg-[#DC2626]'
                    : ratioTimer <= 0.25
                      ? 'bg-[#D97706]'
                      : 'bg-[#0284C7]'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, ratioTimer * 100))}%` }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                onClick={() =>
                  send({ type: 'host:toggle_pause', roomCode, hostToken })
                }
                disabled={roomState.phase === 'resolving'}
                className="inline-flex items-center justify-center gap-1.5 bg-[#F1F5F9] hover:bg-[#E2E8F0] disabled:opacity-50 text-[#0F172A] text-xs font-semibold py-2 px-2 rounded-lg cursor-pointer transition-colors"
              >
                {roomState.timer.paused ? (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    Reanudar
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    Pausar
                  </>
                )}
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
                disabled={roomState.phase === 'resolving'}
                className="inline-flex items-center justify-center gap-1 bg-[#F1F5F9] hover:bg-[#E2E8F0] disabled:opacity-50 text-[#0F172A] text-xs font-semibold py-2 px-2 rounded-lg cursor-pointer transition-colors font-mono"
              >
                <Clock className="w-3.5 h-3.5" />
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
                disabled={roomState.phase === 'resolving'}
                className="inline-flex items-center justify-center gap-1 bg-[#F1F5F9] hover:bg-[#E2E8F0] disabled:opacity-50 text-[#0F172A] text-xs font-semibold py-2 px-2 rounded-lg cursor-pointer transition-colors font-mono"
              >
                <Clock className="w-3.5 h-3.5" />
                -30s
              </button>
            </div>

            <button
              onClick={() =>
                send({ type: 'host:advance_now', roomCode, hostToken })
              }
              disabled={roomState.phase === 'resolving'}
              className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 bg-[#0284C7] hover:bg-[#0369A1] disabled:bg-[#CBD5E1] text-white text-xs font-semibold py-2.5 px-4 rounded-xl cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              <SkipForward className="w-4 h-4" />
              Resolver mes ahora
            </button>
          </section>
        </div>

        {/* Middle Row: Fleet Status Table + Population Chart */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
          <section className="xl:col-span-6 bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Estado de las flotas
              </h2>
              <span className="text-xs font-mono text-[#64748B]">
                {enviadasCount}/{roomState.teams.length} confirmadas
              </span>
            </div>

            <div className="overflow-x-auto flex-1">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569] text-xs uppercase tracking-wider">
                    <th className="py-2.5 px-4 text-left">Equipo</th>
                    <th className="py-2.5 px-4 text-right">Capital</th>
                    <th className="py-2.5 px-4 text-center">Límite</th>
                    <th className="py-2.5 px-4 text-center">Decisión</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {roomState.teams.map((t) => (
                    <tr key={t.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: t.color }}
                          />
                          <span className="font-semibold text-[#0F172A] truncate">
                            {t.nombre}
                          </span>
                          {!t.connected && (
                            <WifiOff
                              className="w-3.5 h-3.5 text-[#DC2626] shrink-0"
                              aria-label="Sin conexión"
                            />
                          )}
                        </div>
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                          t.dinero >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                        }`}
                      >
                        {fmtEurPesca(t.dinero)} €
                      </td>
                      <td
                        className={`py-3 px-4 text-center font-mono text-xs tabular-nums whitespace-nowrap ${
                          t.es_rescate
                            ? 'text-[#D97706] font-semibold'
                            : 'text-[#64748B]'
                        }`}
                      >
                        {t.es_rescate ? 'Rescate: 0-1' : `Máx: ${t.max_barcos}`}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {t.submitted ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#059669]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Confirmada
                          </span>
                        ) : (
                          <span className="text-xs text-[#94A3B8]">
                            Pendiente
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="xl:col-span-6">
            <PopulationChart ecosystem={eco} finished={false} className="h-full min-h-[288px]" />
          </div>
        </div>

        {/* Bottom Console Log */}
        <section className="bg-[#0F172A] rounded-2xl border border-[#1E293B] overflow-hidden shadow-sm flex flex-col">
          <div className="px-4 py-2 border-b border-[#1E293B] text-[11px] font-mono text-[#94A3B8]">
            Registro de capturas y ranking
          </div>
          <pre
            ref={logRef}
            className="text-[#E2E8F0] font-mono text-xs leading-relaxed p-4 overflow-y-auto whitespace-pre-wrap max-h-72 min-h-[160px]"
          >
            {logs.length > 0
              ? logs.join('\n')
              : 'Esperando a que los equipos envíen sus decisiones o a que se resuelva el primer mes.'}
          </pre>
        </section>
      </main>
    </div>
  );
}
