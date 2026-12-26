import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Anchor,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Fish,
  Lock,
  MessageSquare,
  Monitor,
  Pause,
  Play,
  RefreshCw,
  Save,
  SkipForward,
  Upload,
  UserX,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import * as config from '../../pesca/config';
import {
  buildDiscussionPrompts,
  fmtEurPesca,
  fmtIntPesca,
  fmtSignedEurPesca,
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
import {
  CatchVsGrowthChart,
  FishingCapitalChart,
  PopulationChart,
  ProfitVsSustainabilityChart,
} from './FishingCharts';

interface NetworkInfo {
  lanIps: string[];
  port: number;
}

const PROJECTOR_STORAGE_KEY = 'je_pesca_projector_mode';

function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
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
  const [pauseAfterMonthInput, setPauseAfterMonthInput] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [projectorMode, setProjectorMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(PROJECTOR_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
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
  const loadInputRef = useRef<HTMLInputElement>(null);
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
    try {
      window.localStorage.setItem(
        PROJECTOR_STORAGE_KEY,
        projectorMode ? '1' : '0',
      );
    } catch {
      // Ignore storage errors
    }
  }, [projectorMode]);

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
        setPauseAfterMonthInput(msg.state.timer.pauseAfterMonth);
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
          pauseAfterMonth: true,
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
        setAutoAdvanceInput(next.timer.autoAdvance);
        setAutoResolveAllInput(next.timer.autoResolveAllSubmitted);
        setPauseAfterMonthInput(next.timer.pauseAfterMonth);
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
        downloadTextFile(msg.filename, msg.content, 'text/plain;charset=utf-8');
        setAviso({
          tipo: 'success',
          texto: `Informe descargado (${msg.filename}).`,
        });
        break;
      case 'host:csv':
        downloadTextFile(msg.filename, msg.content, 'text/csv;charset=utf-8');
        setAviso({
          tipo: 'success',
          texto: `CSV exportado (${msg.filename}).`,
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
          texto: `Partida guardada (${msg.filename}).`,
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
      pauseAfterMonth: pauseAfterMonthInput,
    });
  };

  const aplicarConfig = (overrides?: {
    perfil?: string;
    autoAdvance?: boolean;
    autoResolveAllSubmitted?: boolean;
    pauseAfterMonth?: boolean;
    notifyTimer?: boolean;
  }) => {
    if (!roomCode || !hostToken) return;
    const mins = Number.parseInt(minutosInput, 10);
    if (overrides?.notifyTimer && (Number.isNaN(mins) || mins < 1 || mins > 120)) {
      setAviso({ tipo: 'error', texto: 'Introduce entre 1 y 120 minutos.' });
      return;
    }
    const autoAdv = overrides?.autoAdvance ?? autoAdvanceInput;
    const autoRes = overrides?.autoResolveAllSubmitted ?? autoResolveAllInput;
    const pauseMonth = overrides?.pauseAfterMonth ?? pauseAfterMonthInput;
    setAutoAdvanceInput(autoAdv);
    setAutoResolveAllInput(autoRes);
    setPauseAfterMonthInput(pauseMonth);
    send({
      type: 'host:set_config',
      roomCode,
      hostToken,
      perfil: overrides?.perfil,
      durationSec:
        !Number.isNaN(mins) && mins >= 1 && mins <= 120 ? mins * 60 : undefined,
      autoAdvance: autoAdv,
      autoResolveAllSubmitted: autoRes,
      pauseAfterMonth: pauseMonth,
    });
    if (overrides?.notifyTimer) {
      setAviso({
        tipo: 'success',
        texto: `Configuración guardada (${mins} min/mes).`,
      });
    }
  };

  const handleLoadSaveFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !roomCode || !hostToken) return;
    if (file.size > 1024 * 512) {
      setAviso({
        tipo: 'error',
        texto: 'El archivo seleccionado supera los 512 KB permitidos.',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const rawJson = String(reader.result ?? '');
      lastLogMesRef.current = -1;
      setLogs([]);
      send({
        type: 'host:load_save',
        roomCode,
        hostToken,
        rawJson,
      });
      setAviso({
        tipo: 'info',
        texto: 'Restaurando partida guardada...',
      });
    };
    reader.onerror = () => {
      setAviso({ tipo: 'error', texto: 'No se pudo leer el archivo JSON.' });
    };
    reader.readAsText(file, 'utf-8');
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

  // Theme helper for high-contrast projector mode
  const th = {
    page: projectorMode ? 'bg-[#020617] text-[#F8FAFC]' : 'bg-[#F8FAFC] text-[#0F172A]',
    header: projectorMode ? 'bg-[#0F172A] border-[#334155]' : 'bg-white border-[#E2E8F0]',
    card: projectorMode ? 'bg-[#0F172A] border-[#334155]' : 'bg-white border-[#E2E8F0]',
    subCard: projectorMode ? 'bg-[#1E293B] border-[#334155]' : 'bg-[#F8FAFC] border-[#E2E8F0]',
    title: projectorMode ? 'text-[#F8FAFC]' : 'text-[#0F172A]',
    text: projectorMode ? 'text-[#E2E8F0]' : 'text-[#334155]',
    muted: projectorMode ? 'text-[#94A3B8]' : 'text-[#64748B]',
    border: projectorMode ? 'border-[#334155]' : 'border-[#E2E8F0]',
    divide: projectorMode ? 'divide-[#1E293B]' : 'divide-[#E2E8F0]',
    btnSec: projectorMode
      ? 'bg-[#1E293B] hover:bg-[#334155] text-[#F8FAFC] border-[#475569]'
      : 'bg-white hover:bg-[#F8FAFC] text-[#0F172A] border-[#E2E8F0]',
    btnSoft: projectorMode
      ? 'bg-[#1E293B] hover:bg-[#334155] text-[#F8FAFC]'
      : 'bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A]',
    tableHead: projectorMode
      ? 'bg-[#1E293B] border-[#334155] text-[#CBD5E1]'
      : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#475569]',
    tableRowHover: projectorMode ? 'hover:bg-[#1E293B]/70' : 'hover:bg-[#F8FAFC]',
    input: projectorMode
      ? 'bg-[#020617] border-[#475569] text-[#F8FAFC]'
      : 'bg-white border-[#CBD5E1] text-[#0F172A]',
  };

  const noticeClass =
    aviso?.tipo === 'error'
      ? projectorMode
        ? 'bg-[#450A0A] text-[#FECACA] border-[#991B1B]'
        : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
      : aviso?.tipo === 'success'
        ? projectorMode
          ? 'bg-[#022C22] text-[#A7F3D0] border-[#047857]'
          : 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
        : projectorMode
          ? 'bg-[#451A03] text-[#FDE68A] border-[#B45309]'
          : 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]';

  const projectorToggleBtn = (
    <button
      type="button"
      aria-pressed={projectorMode}
      onClick={() => setProjectorMode((v) => !v)}
      title="Alternar modo proyector de alto contraste"
      className={`inline-flex items-center gap-1.5 border text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
        projectorMode
          ? 'bg-[#38BDF8] text-[#020617] border-[#38BDF8]'
          : th.btnSec
      }`}
    >
      <Monitor className="w-3.5 h-3.5" />
      <span className="hidden md:inline">
        {projectorMode ? 'Proyector activo' : 'Modo proyector'}
      </span>
    </button>
  );

  // LOADING / CONNECTING
  if (!roomState || !roomCode || !hostToken) {
    return (
      <div className={`min-h-screen flex flex-col items-center justify-center p-6 ${th.page}`}>
        <div className={`border rounded-2xl shadow-sm p-8 text-center max-w-md w-full flex flex-col items-center gap-4 ${th.card}`}>
          <div className="w-12 h-12 rounded-xl bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center">
            {connected ? (
              <RefreshCw className="w-6 h-6 animate-spin" />
            ) : (
              <WifiOff className="w-6 h-6" />
            )}
          </div>
          <div>
            <h1 className={`text-xl font-bold ${th.title}`}>
              Pesca · Profesor (Servidor)
            </h1>
            <p className={`text-sm mt-1 ${th.muted}`}>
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
            className={`inline-flex items-center gap-2 font-medium px-4 py-2 rounded-lg border text-sm cursor-pointer transition-colors ${th.btnSec}`}
          >
            <ArrowLeft className="w-4 h-4" />
            Volver al menú
          </button>
        </div>
      </div>
    );
  }

  // Hidden file input shared across lobby/finished
  const hiddenSaveInput = (
    <input
      ref={loadInputRef}
      type="file"
      accept=".json,application/json"
      onChange={handleLoadSaveFile}
      className="hidden"
    />
  );

  // LOBBY VIEW
  if (roomState.phase === 'lobby') {
    return (
      <div className={`min-h-screen flex flex-col ${th.page}`}>
        {hiddenSaveInput}
        <header className={`border-b px-4 md:px-6 h-16 flex items-center justify-between gap-4 ${th.header}`}>
          <div className="flex items-center gap-3 min-w-0">
            <h1 className={`text-base md:text-lg font-bold truncate ${th.title}`}>
              Sala de espera · Ecosistema Pesquero
            </h1>
            <span className={`hidden sm:inline text-xs whitespace-nowrap ${th.muted}`}>
              · Admisión abierta
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className={`hidden sm:inline-flex items-center gap-1.5 text-xs whitespace-nowrap mr-1 ${th.muted}`}>
              <span
                className={`w-2 h-2 rounded-full ${
                  connected ? 'bg-[#059669] animate-pulse' : 'bg-[#DC2626]'
                }`}
              />
              {connected ? 'En línea' : 'Reconectando'}
            </span>
            {projectorToggleBtn}
            <button
              onClick={() => loadInputRef.current?.click()}
              className={`inline-flex items-center gap-1.5 border text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors ${th.btnSec}`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cargar (.json)</span>
            </button>
            <button
              onClick={onBack}
              className={`inline-flex items-center gap-1.5 border text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors ${th.btnSec}`}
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
          <section className={`border rounded-2xl p-6 md:p-8 shadow-sm grid grid-cols-1 md:grid-cols-[1fr_auto] gap-6 items-center ${th.card}`}>
            <div className="flex flex-col gap-3">
              <div className={`text-xs font-semibold uppercase tracking-wider ${th.muted}`}>
                Código de sala para alumnos
              </div>
              <div
                data-testid="pesca-room-code"
                className={`text-5xl md:text-7xl font-mono font-bold tracking-[0.18em] leading-none tabular-nums ${th.title}`}
              >
                {roomCode}
              </div>
              <p className={`text-sm max-w-xl ${th.text}`}>
                Escanea el código QR o abre el enlace en cada dispositivo del
                aula para entrar directamente en{' '}
                <strong className={th.title}>Modo Alumno (Pesca)</strong> y
                elegir el nombre de tu empresa pesquera.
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
                <span className={`font-mono text-xs truncate max-w-full ${th.muted}`}>
                  {joinUrl}
                </span>
              </div>

              {networkInfo.lanIps.length > 1 &&
                (window.location.hostname === 'localhost' ||
                  window.location.hostname === '127.0.0.1') && (
                  <div className={`flex flex-wrap items-center gap-2 pt-1 text-xs ${th.muted}`}>
                    <span>Interfaz de red:</span>
                    {networkInfo.lanIps.map((ip) => (
                      <button
                        key={ip}
                        onClick={() => setSelectedLanIp(ip)}
                        className={`font-mono px-2 py-1 rounded border cursor-pointer transition-colors ${
                          selectedLanIp === ip
                            ? 'bg-[#0284C7] text-white border-[#0284C7]'
                            : th.btnSec
                        }`}
                      >
                        {ip}
                      </button>
                    ))}
                  </div>
                )}
            </div>

            <div className={`flex flex-col items-center justify-center gap-2 md:pl-6 md:border-l ${th.border}`}>
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`Código QR para unirse a la sala de pesca ${roomCode}`}
                  width={184}
                  height={184}
                  className="w-44 h-44 md:w-48 md:h-48 rounded-xl border border-[#E2E8F0] bg-white p-2"
                />
              ) : (
                <div className={`w-44 h-44 md:w-48 md:h-48 rounded-xl border flex items-center justify-center text-xs ${th.subCard} ${th.muted}`}>
                  Generando QR...
                </div>
              )}
              <span className={`text-[11px] font-medium ${th.muted}`}>
                Escanear para unirse
              </span>
            </div>
          </section>

          {/* Connected Teams + Settings */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <section className={`lg:col-span-2 border rounded-2xl p-5 shadow-sm flex flex-col gap-4 ${th.card}`}>
              <div className={`flex items-center justify-between border-b pb-3 ${th.border}`}>
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#0284C7]" />
                  <h2 className={`text-base font-semibold ${th.title}`}>
                    Flotas conectadas ({roomState.teams.length})
                  </h2>
                </div>
                <span className="text-xs font-medium text-[#0284C7]">
                  Listas para zarpar
                </span>
              </div>

              {roomState.teams.length === 0 ? (
                <div className={`py-10 text-center text-sm ${th.muted}`}>
                  Esperando a que los grupos se unan desde sus dispositivos...
                </div>
              ) : (
                <div className={`divide-y ${th.divide}`}>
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
                        <span className={`font-semibold text-sm truncate ${th.title}`}>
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
                        className="inline-flex items-center gap-1.5 text-xs text-[#EF4444] hover:bg-[#FEF2F2]/10 font-medium px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors shrink-0"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        Retirar
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className={`border rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-5 ${th.card}`}>
              <div className="flex flex-col gap-4">
                <div className={`flex items-center gap-2 border-b pb-3 ${th.border}`}>
                  <Fish className="w-4 h-4 text-[#0284C7]" />
                  <h2 className={`text-base font-semibold ${th.title}`}>
                    Configuración de la partida
                  </h2>
                </div>

                <div>
                  <label
                    htmlFor="pesca-escenario"
                    className={`block text-xs font-semibold mb-1.5 ${th.text}`}
                  >
                    Escenario biológico y económico
                  </label>
                  <select
                    id="pesca-escenario"
                    value={roomState.perfil}
                    onChange={(e) => aplicarConfig({ perfil: e.target.value })}
                    className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0284C7] ${th.input}`}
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
                    className={`block text-xs font-semibold mb-1.5 ${th.text}`}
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
                      className={`w-24 border rounded-lg px-3 py-2 text-center text-sm font-mono tabular-nums focus:outline-none focus:border-[#0284C7] ${th.input}`}
                    />
                    <button
                      onClick={() => aplicarConfig({ notifyTimer: true })}
                      className={`text-xs font-semibold px-3.5 py-2 rounded-lg cursor-pointer transition-colors ${th.btnSoft}`}
                    >
                      Aplicar
                    </button>
                  </div>
                </div>

                <label className={`flex items-start gap-2.5 text-xs leading-relaxed cursor-pointer ${th.text}`}>
                  <input
                    type="checkbox"
                    checked={pauseAfterMonthInput}
                    onChange={(e) =>
                      aplicarConfig({ pauseAfterMonth: e.target.checked })
                    }
                    className="mt-0.5 accent-[#0284C7]"
                  />
                  <span>
                    Pausar al cerrar cada mes para comentar el resultado en el
                    proyector antes de continuar.
                  </span>
                </label>

                <label className={`flex items-start gap-2.5 text-xs leading-relaxed cursor-pointer ${th.text}`}>
                  <input
                    type="checkbox"
                    checked={autoAdvanceInput}
                    onChange={(e) =>
                      aplicarConfig({ autoAdvance: e.target.checked })
                    }
                    className="mt-0.5 accent-[#0284C7]"
                  />
                  <span>
                    Bloquear decisiones y resolver automáticamente al agotarse
                    el tiempo.
                  </span>
                </label>

                <label className={`flex items-start gap-2.5 text-xs leading-relaxed cursor-pointer ${th.text}`}>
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
                  className={`inline-flex items-center justify-between gap-2 w-full px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${th.subCard} ${th.text}`}
                >
                  <span className="inline-flex items-center gap-2">
                    {soundEnabled ? (
                      <Volume2 className="w-4 h-4 text-[#0284C7]" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-[#64748B]" />
                    )}
                    Avisos sonoros (últimos 10 s y cierres)
                  </span>
                  <span className={`font-semibold ${th.title}`}>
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

  // FINISHED VIEW (Full Projector Debrief: Profit vs Sustainability)
  if (roomState.phase === 'finished' && roomState.ecosystem) {
    const eco = roomState.ecosystem;
    const status = eco.estado_ecosistema_final ?? 'debil';
    const prompts = buildDiscussionPrompts(
      status,
      roomState.ranking,
      roomState.monthHistory,
    );
    const sustainableMonths = roomState.monthHistory.filter(
      (m) => m.sostenible_mes,
    ).length;

    return (
      <div className={`min-h-screen flex flex-col ${th.page}`}>
        {hiddenSaveInput}
        <header className={`border-b px-4 md:px-6 h-16 flex items-center justify-between gap-4 ${th.header}`}>
          <div className="flex items-center gap-3 min-w-0">
            <h1 className={`text-base md:text-lg font-bold truncate ${th.title}`}>
              Debrief final · Sala{' '}
              <span className="font-mono text-[#0284C7]">{roomCode}</span>
            </h1>
            <span className={`hidden md:inline text-xs font-mono whitespace-nowrap ${th.muted}`}>
              · {eco.perfil_nombre} · 12 meses
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {projectorToggleBtn}
            <button
              onClick={crearNuevaSala}
              className="inline-flex items-center gap-1.5 bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Nueva sala
            </button>
            <button
              onClick={onBack}
              className={`inline-flex items-center gap-1.5 border text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors ${th.btnSec}`}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Menú principal
            </button>
          </div>
        </header>

        <main className="w-full max-w-[1440px] mx-auto p-4 md:p-6 flex flex-col gap-5">
          {/* Summary KPI strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className={`border rounded-xl p-4 shadow-sm ${th.card}`}>
              <div className={`text-xs font-medium ${th.muted}`}>
                Población final
              </div>
              <div className={`text-2xl md:text-3xl font-mono font-bold mt-0.5 tabular-nums ${th.title}`}>
                {fmtIntPesca(eco.poblacion_final ?? 0)}
              </div>
            </div>
            <div className={`border rounded-xl p-4 shadow-sm ${th.card}`}>
              <div className={`text-xs font-medium ${th.muted}`}>
                Estado del ecosistema
              </div>
              <div
                className={`text-lg font-bold mt-1 ${
                  status === 'colapsado'
                    ? 'text-[#EF4444]'
                    : status === 'sostenible'
                      ? 'text-[#10B981]'
                      : 'text-[#F59E0B]'
                }`}
              >
                {getEcosystemStatusLabel(status)}
              </div>
            </div>
            <div className={`border rounded-xl p-4 shadow-sm ${th.card}`}>
              <div className={`text-xs font-medium ${th.muted}`}>
                Meses con balance positivo
              </div>
              <div className={`text-2xl md:text-3xl font-mono font-bold mt-0.5 tabular-nums ${th.title}`}>
                {sustainableMonths}/{roomState.monthHistory.length}
              </div>
            </div>
            <div className={`border rounded-xl p-4 shadow-sm ${th.card}`}>
              <div className={`text-xs font-medium ${th.muted}`}>Escenario</div>
              <div className={`text-base font-bold mt-1 ${th.title}`}>
                {eco.perfil_nombre}
              </div>
            </div>
          </div>

          {aviso && (
            <div className={`px-4 py-2.5 rounded-lg border text-sm font-medium ${noticeClass}`}>
              {aviso.texto}
            </div>
          )}

          {/* Exportable Ranking + Sustainability Table */}
          <section className={`border rounded-2xl shadow-sm overflow-hidden ${th.card}`}>
            <div className={`px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2 ${th.border}`}>
              <h2 className={`text-base font-semibold ${th.title}`}>
                Ranking final: rentabilidad vs sostenibilidad
              </h2>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() =>
                    send({ type: 'host:request_csv', roomCode, hostToken })
                  }
                  className={`inline-flex items-center gap-1.5 border text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer transition-colors ${th.btnSec}`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#059669]" />
                  Exportar CSV
                </button>
                <button
                  onClick={() =>
                    send({ type: 'host:request_save', roomCode, hostToken })
                  }
                  className={`inline-flex items-center gap-1.5 border text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer transition-colors ${th.btnSec}`}
                >
                  <Save className="w-3.5 h-3.5 text-[#0284C7]" />
                  Guardar JSON
                </button>
                <button
                  onClick={() =>
                    send({ type: 'host:request_report', roomCode, hostToken })
                  }
                  className="inline-flex items-center gap-1.5 bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Informe TXT
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className={`border-b text-xs uppercase tracking-wider ${th.tableHead}`}>
                    <th className="py-3 px-4 text-center">Pos</th>
                    <th className="py-3 px-4 text-left">Equipo</th>
                    <th className="py-3 px-4 text-right">Capital final</th>
                    <th className="py-3 px-4 text-right">Beneficio</th>
                    <th className="py-3 px-4 text-right">Media barcos</th>
                    <th className="py-3 px-4 text-right">Cuota pesca</th>
                    <th className="py-3 px-4 text-center">Sostenibilidad</th>
                    <th className="py-3 px-4 text-center">Estrategia</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${th.divide}`}>
                  {roomState.ranking.map((t, i) => {
                    const s = t.sostenibilidad;
                    return (
                      <tr key={t.id} className={th.tableRowHover}>
                        <td className={`py-3 px-4 text-center font-mono font-semibold tabular-nums ${th.muted}`}>
                          {i + 1}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: t.color }}
                            />
                            <span className={`font-semibold ${th.title}`}>
                              {t.nombre}
                            </span>
                          </div>
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                            t.dinero < 0 ? 'text-[#EF4444]' : 'text-[#10B981]'
                          }`}
                        >
                          {fmtEurPesca(t.dinero)} €
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                            s.beneficio_total < 0
                              ? 'text-[#EF4444]'
                              : 'text-[#10B981]'
                          }`}
                        >
                          {fmtSignedEurPesca(s.beneficio_total, 0)} (
                          {s.rentabilidad_pct.toFixed(0)}%)
                        </td>
                        <td className={`py-3 px-4 text-right font-mono tabular-nums ${th.text}`}>
                          {s.media_barcos.toFixed(1)}
                        </td>
                        <td className={`py-3 px-4 text-right font-mono tabular-nums ${th.text}`}>
                          {s.cuota_captura_pct.toFixed(1)}%
                        </td>
                        <td className="py-3 px-4 text-center font-mono font-bold tabular-nums">
                          <span
                            className={
                              s.indice_sostenibilidad >= 75
                                ? 'text-[#10B981]'
                                : s.indice_sostenibilidad < 45
                                  ? 'text-[#EF4444]'
                                  : 'text-[#F59E0B]'
                            }
                          >
                            {s.indice_sostenibilidad}/100
                          </span>
                        </td>
                        <td className={`py-3 px-4 text-center text-xs font-semibold ${th.text}`}>
                          {s.perfil_estrategia}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* 4 Projector Debrief Charts */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <ProfitVsSustainabilityChart
              teams={roomState.teams}
              projectorMode={projectorMode}
              className="h-80"
            />
            <CatchVsGrowthChart
              monthHistory={roomState.monthHistory}
              projectorMode={projectorMode}
              className="h-80"
            />
            <PopulationChart
              ecosystem={eco}
              finished={true}
              projectorMode={projectorMode}
              className="h-80"
            />
            <FishingCapitalChart
              teams={roomState.teams}
              mesesLabels={eco.historial_meses}
              projectorMode={projectorMode}
              className="h-80"
            />
          </div>

          {/* Class Discussion Prompts */}
          <section className={`border rounded-2xl p-5 shadow-sm ${th.card}`}>
            <div className="flex items-center gap-2 mb-3">
              <MessageSquare className="w-4 h-4 text-[#0284C7]" />
              <h2 className={`text-sm font-semibold ${th.title}`}>
                Preguntas guía para el debate en clase
              </h2>
            </div>
            <ul className={`space-y-2 text-sm leading-relaxed ${th.text}`}>
              {prompts.map((p, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-bold text-[#0284C7] mt-0.5 shrink-0">
                    {idx + 1}.
                  </span>
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </section>
        </main>
      </div>
    );
  }

  // PLAYING / RESOLVING / DEBRIEF VIEW
  const eco = roomState.ecosystem!;
  const isDebrief = roomState.phase === 'debrief';
  const lastMonthRec = roomState.monthHistory[roomState.monthHistory.length - 1];
  const enviadasCount = roomState.teams.filter((t) => t.submitted).length;
  const unclaimedCount = roomState.teams.filter((t) => t.restored_unclaimed).length;
  const ratioTimer =
    roomState.timer.remainingSec / Math.max(1, roomState.timer.durationSec);
  const isUrgent10s =
    roomState.phase === 'playing' &&
    !roomState.timer.locked &&
    !roomState.timer.paused &&
    roomState.timer.remainingSec <= 10;

  return (
    <div className={`min-h-screen flex flex-col ${th.page}`}>
      {hiddenSaveInput}
      {/* Header */}
      <header className={`border-b px-4 md:px-6 h-16 flex items-center justify-between gap-3 ${th.header}`}>
        <div className="flex items-center gap-3 min-w-0">
          <h1 className={`text-base md:text-lg font-bold truncate ${th.title}`}>
            Sala <span className="font-mono text-[#0284C7]">{roomCode}</span>
          </h1>
          <span className={`hidden sm:inline text-xs whitespace-nowrap ${th.muted}`}>
            · {eco.perfil_nombre} ·{' '}
            {isDebrief && roomState.lastMonth
              ? `Pausa tras ${roomState.lastMonth.mes_nombre}`
              : `${eco.mes_actual} (${eco.mes_idx + 1}/${eco.total_meses})`}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {projectorToggleBtn}
          <button
            onClick={() => setSoundEnabled((v) => !v)}
            title={soundEnabled ? 'Silenciar avisos' : 'Activar avisos sonoros'}
            aria-label={
              soundEnabled ? 'Silenciar avisos' : 'Activar avisos sonoros'
            }
            className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border cursor-pointer shrink-0 transition-colors ${th.btnSec}`}
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-[#0284C7]" />
            ) : (
              <VolumeX className="w-4 h-4 text-[#64748B]" />
            )}
          </button>
          <button
            onClick={() =>
              send({ type: 'host:request_save', roomCode, hostToken })
            }
            title="Guardar partida (.json)"
            aria-label="Guardar partida en JSON"
            className={`inline-flex items-center gap-1.5 border text-xs font-semibold px-2.5 sm:px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors ${th.btnSec}`}
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Guardar</span>
          </button>
          <button
            onClick={() =>
              send({ type: 'host:request_csv', roomCode, hostToken })
            }
            disabled={roomState.monthHistory.length === 0}
            title="Exportar CSV"
            aria-label="Exportar resultados en CSV"
            className={`inline-flex items-center gap-1.5 border text-xs font-semibold px-2.5 sm:px-3 py-2 rounded-lg cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0 transition-colors ${th.btnSec}`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">CSV</span>
          </button>
          <button
            onClick={crearNuevaSala}
            className={`inline-flex items-center gap-1.5 border text-xs font-semibold px-2.5 sm:px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors ${th.btnSec}`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Nueva sala</span>
          </button>
          <button
            onClick={onBack}
            className={`inline-flex items-center gap-1.5 border text-xs font-semibold px-2.5 sm:px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors ${th.btnSec}`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Menú</span>
          </button>
        </div>
      </header>

      <main className="w-full max-w-[1440px] mx-auto p-4 md:p-5 flex flex-col gap-4">
        {/* Ecological Alert Banner from Last Month */}
        {roomState.lastMonth?.alerta_ecologica === 'critica' && (
          <div className={`border px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 text-sm font-semibold text-center ${
            projectorMode
              ? 'bg-[#450A0A] border-[#B91C1C] text-[#FECACA]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
          }`}>
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              ALERTA ECOLÓGICA (Efecto Allee): stock en colapso crítico; la
              población decrece de forma natural.
            </span>
          </div>
        )}
        {roomState.lastMonth?.alerta_ecologica === 'aviso' && (
          <div className={`border px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 text-sm font-semibold text-center ${
            projectorMode
              ? 'bg-[#451A03] border-[#D97706] text-[#FDE68A]'
              : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
          }`}>
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              AVISO ECOLÓGICO (Efecto Allee): stock en zona de peligro;
              reproducción reducida al{' '}
              {(roomState.lastMonth.factor_allee * 100).toFixed(0)}%.
            </span>
          </div>
        )}

        {/* Restored Save Hint */}
        {unclaimedCount > 0 && (
          <div className={`border px-4 py-2.5 rounded-xl flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm font-medium text-center ${
            projectorMode
              ? 'bg-[#082F49] border-[#0284C7] text-[#BAE6FD]'
              : 'bg-[#E0F2FE] border-[#BAE6FD] text-[#0369A1]'
          }`}>
            <span>
              Partida restaurada: quedan{' '}
              <strong>{unclaimedCount}</strong> equipos por reconectar. Los
              alumnos deben unirse a la sala <strong>{roomCode}</strong> con el
              nombre exacto de su flota.
            </span>
          </div>
        )}

        {/* Resolving / Locked Banner */}
        {!isDebrief && (roomState.timer.locked || roomState.phase === 'resolving') && (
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

        {/* DEBRIEF SPOTLIGHT PANEL (Pause between months for live explanation!) */}
        {isDebrief && lastMonthRec && (
          <section className={`border-2 border-[#0284C7] rounded-2xl p-5 md:p-6 shadow-sm flex flex-col gap-5 ${th.card}`}>
            <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4 border-[#0284C7]/25">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-[#0284C7]">
                  Pausa pedagógica · Resultados de {lastMonthRec.mes_nombre}
                </div>
                <h2 className={`text-2xl md:text-3xl font-bold mt-1 ${th.title}`}>
                  Explicación del mes ({lastMonthRec.mes_idx + 1}/
                  {eco.total_meses})
                </h2>
              </div>

              <button
                onClick={() =>
                  send({ type: 'host:next_month', roomCode, hostToken })
                }
                className="min-h-[48px] inline-flex items-center gap-2 bg-[#0284C7] hover:bg-[#0369A1] text-white font-semibold px-6 py-3 rounded-xl text-sm md:text-base cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <span>Siguiente mes: {eco.mes_actual}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {/* Key month numbers */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className={`border rounded-xl p-3.5 ${th.subCard}`}>
                <div className={`text-xs ${th.muted}`}>Barcos / Captura</div>
                <div className={`text-lg md:text-xl font-mono font-bold mt-0.5 tabular-nums ${th.title}`}>
                  {lastMonthRec.barcos_totales} ·{' '}
                  {fmtIntPesca(lastMonthRec.captura_total)}
                </div>
              </div>
              <div className={`border rounded-xl p-3.5 ${th.subCard}`}>
                <div className={`text-xs ${th.muted}`}>Precio pescado real</div>
                <div className="text-lg md:text-xl font-mono font-bold text-[#0284C7] mt-0.5 tabular-nums">
                  {fmtEurPesca(lastMonthRec.precio_pescado_real)} €/ud
                </div>
                <div className={`text-[11px] font-mono ${th.muted}`}>
                  est. previo: {fmtEurPesca(lastMonthRec.precio_pescado_estimado)} €
                </div>
              </div>
              <div className={`border rounded-xl p-3.5 ${th.subCard}`}>
                <div className={`text-xs ${th.muted}`}>Crecimiento natural</div>
                <div className="text-lg md:text-xl font-mono font-bold text-[#10B981] mt-0.5 tabular-nums">
                  {lastMonthRec.crecimiento_natural >= 0 ? '+' : ''}
                  {Math.round(lastMonthRec.crecimiento_natural).toLocaleString('en-US')}
                </div>
              </div>
              <div className={`border rounded-xl p-3.5 ${th.subCard}`}>
                <div className={`text-xs ${th.muted}`}>Balance biológico</div>
                <div
                  className={`text-lg md:text-xl font-mono font-bold mt-0.5 tabular-nums ${
                    lastMonthRec.balance_biologico >= 0
                      ? 'text-[#10B981]'
                      : 'text-[#EF4444]'
                  }`}
                >
                  {lastMonthRec.balance_biologico >= 0 ? '+' : ''}
                  {Math.round(lastMonthRec.balance_biologico).toLocaleString('en-US')}
                </div>
              </div>
            </div>

            {/* Per-team month breakdown */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className={`border-b text-xs uppercase tracking-wider ${th.tableHead}`}>
                    <th className="py-2.5 px-3 text-left">Equipo</th>
                    <th className="py-2.5 px-3 text-center">Barcos</th>
                    <th className="py-2.5 px-3 text-right">Captura</th>
                    <th className="py-2.5 px-3 text-right">Ingresos</th>
                    <th className="py-2.5 px-3 text-right">Gastos</th>
                    <th className="py-2.5 px-3 text-right">Beneficio mes</th>
                    <th className="py-2.5 px-3 text-center">Sost. acum.</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${th.divide}`}>
                  {lastMonthRec.equipos.map((eq) => {
                    const teamPublic = roomState.teams.find(
                      (t) => t.nombre === eq.nombre,
                    );
                    const sost =
                      teamPublic?.sostenibilidad.indice_sostenibilidad ?? 100;
                    return (
                      <tr key={eq.nombre} className={th.tableRowHover}>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: eq.color }}
                            />
                            <span className={`font-semibold ${th.title}`}>
                              {eq.nombre}
                            </span>
                            {eq.uso_rescate && (
                              <span className="text-[11px] font-semibold text-[#F59E0B]">
                                (Rescate)
                              </span>
                            )}
                          </div>
                        </td>
                        <td className={`py-2.5 px-3 text-center font-mono font-semibold tabular-nums ${th.title}`}>
                          {eq.barcos}
                          {eq.sobrecoste > 0 && (
                            <span className="text-[#F59E0B] text-[11px] ml-1">
                              *
                            </span>
                          )}
                        </td>
                        <td className={`py-2.5 px-3 text-right font-mono tabular-nums ${th.text}`}>
                          {fmtIntPesca(eq.captura)} ({eq.share_captura_pct.toFixed(0)}%)
                        </td>
                        <td className={`py-2.5 px-3 text-right font-mono tabular-nums ${th.text}`}>
                          {fmtEurPesca(eq.ingresos)} €
                        </td>
                        <td className={`py-2.5 px-3 text-right font-mono tabular-nums ${th.text}`}>
                          {fmtEurPesca(eq.gastos)} €
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums ${
                            eq.beneficio >= 0
                              ? 'text-[#10B981]'
                              : 'text-[#EF4444]'
                          }`}
                        >
                          {fmtSignedEurPesca(eq.beneficio)}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-semibold tabular-nums">
                          <span
                            className={
                              sost >= 75
                                ? 'text-[#10B981]'
                                : sost < 45
                                  ? 'text-[#EF4444]'
                                  : 'text-[#F59E0B]'
                            }
                          >
                            {sost}/100
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Top Row: Market KPIs + Timer Controls (when playing/resolving) */}
        {!isDebrief && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
            <section className={`lg:col-span-2 border rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4 ${th.card}`}>
              <div className={`flex items-baseline justify-between border-b pb-3 ${th.border}`}>
                <div>
                  <div className={`text-xs font-semibold uppercase tracking-wider ${th.muted}`}>
                    Mes actual
                  </div>
                  <div className={`text-2xl md:text-3xl font-bold mt-0.5 ${th.title}`}>
                    {eco.mes_actual}
                  </div>
                </div>
                <span className="font-mono text-base font-bold text-[#0284C7] tabular-nums">
                  {eco.mes_idx + 1}/{eco.total_meses}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <div className={`text-xs font-medium ${th.muted}`}>
                    Alquiler barco
                  </div>
                  <div className={`text-lg md:text-xl font-mono font-bold mt-0.5 tabular-nums ${th.title}`}>
                    {fmtEurPesca(eco.precio_barco)} €
                  </div>
                </div>
                <div>
                  <div className={`text-xs font-medium ${th.muted}`}>
                    Pescado (est.)
                  </div>
                  <div className="text-lg md:text-xl font-mono font-bold text-[#0284C7] mt-0.5 tabular-nums">
                    {fmtEurPesca(eco.precio_pescado_est)} €/ud
                  </div>
                  <div className={`text-[11px] font-mono ${th.muted}`}>
                    dem. x{eco.demanda_idx.toFixed(1)}
                  </div>
                </div>
                <div>
                  <div className={`text-xs font-medium ${th.muted}`}>
                    Coste fijo
                  </div>
                  <div className={`text-base font-mono font-semibold mt-1 tabular-nums ${th.title}`}>
                    {config.COSTE_FIJO_OPERATIVO} €
                  </div>
                  <div className={`text-[11px] ${th.muted}`}>
                    amarre: {config.COSTE_FIJO_AMARRE} €
                  </div>
                </div>
                <div>
                  <div className={`text-xs font-medium ${th.muted}`}>
                    Línea crédito
                  </div>
                  <div className={`text-base font-mono font-semibold mt-1 tabular-nums ${th.title}`}>
                    {config.LIMITE_CREDITO.toLocaleString('en-US')} €
                  </div>
                  <div className={`text-[11px] ${th.muted}`}>
                    {(config.TASA_INTERES_CREDITO * 100).toFixed(0)}% interés
                  </div>
                </div>
              </div>

              <div className={`flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-xs ${th.border} ${th.muted}`}>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pauseAfterMonthInput}
                    onChange={(e) =>
                      aplicarConfig({ pauseAfterMonth: e.target.checked })
                    }
                    className="accent-[#0284C7]"
                  />
                  <span>Pausar al cerrar el mes para explicar</span>
                </label>
                <span className="font-mono">
                  +{(eco.recargo_barco_extra * 100).toFixed(0)}% extra si &gt;{' '}
                  {config.BARCOS_REF_POR_EQUIPO} barcos
                </span>
              </div>
            </section>

            {/* Timer Panel */}
            <section className={`border rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4 ${th.card}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className={`text-xs font-semibold uppercase tracking-wider ${th.muted}`}>
                    Temporizador del mes
                  </div>
                  <div
                    className={`text-4xl md:text-5xl font-mono font-bold mt-1 tabular-nums ${
                      isUrgent10s || roomState.timer.locked
                        ? 'text-[#EF4444]'
                        : roomState.timer.remainingSec <= 30
                          ? 'text-[#F59E0B]'
                          : th.title
                    }`}
                  >
                    {formatClock(roomState.timer.remainingSec)}
                  </div>
                </div>
                <div className={`text-right text-xs ${th.muted}`}>
                  <div className={`font-semibold ${th.title}`}>Confirmaciones</div>
                  <div className="text-xl font-mono font-bold text-[#0284C7] tabular-nums">
                    {enviadasCount}/{roomState.teams.length}
                  </div>
                </div>
              </div>

              <div className={`w-full h-2.5 rounded-full overflow-hidden ${projectorMode ? 'bg-[#1E293B]' : 'bg-[#E2E8F0]'}`}>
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
                  className={`inline-flex items-center justify-center gap-1.5 disabled:opacity-50 text-xs font-semibold py-2 px-2 rounded-lg cursor-pointer transition-colors ${th.btnSoft}`}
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
                  className={`inline-flex items-center justify-center gap-1 disabled:opacity-50 text-xs font-semibold py-2 px-2 rounded-lg cursor-pointer transition-colors font-mono ${th.btnSoft}`}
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
                  className={`inline-flex items-center justify-center gap-1 disabled:opacity-50 text-xs font-semibold py-2 px-2 rounded-lg cursor-pointer transition-colors font-mono ${th.btnSoft}`}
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
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 bg-[#0284C7] hover:bg-[#0369A1] disabled:bg-[#CBD5E1] text-white text-xs font-semibold py-2.5 px-4 rounded-xl cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <SkipForward className="w-4 h-4" />
                Resolver mes ahora
              </button>
            </section>
          </div>
        )}

        {/* Live Projector Charts during Playing / Debrief */}
        {isDebrief ? (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <CatchVsGrowthChart
              monthHistory={roomState.monthHistory}
              projectorMode={projectorMode}
              className="h-72"
            />
            <ProfitVsSustainabilityChart
              teams={roomState.teams}
              projectorMode={projectorMode}
              className="h-72"
            />
          </div>
        ) : null}

        {/* Fleet Status Table + Population Chart */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
          <section className={`xl:col-span-6 border rounded-2xl shadow-sm overflow-hidden flex flex-col ${th.card}`}>
            <div className={`px-5 py-3.5 border-b flex items-center justify-between gap-2 ${th.border}`}>
              <h2 className={`text-sm font-semibold ${th.title}`}>
                Estado de las flotas
              </h2>
              <span className={`text-xs font-mono ${th.muted}`}>
                {enviadasCount}/{roomState.teams.length} confirmadas
              </span>
            </div>

            <div className="overflow-x-auto flex-1">
              <table className="w-full text-sm">
                <thead>
                  <tr className={`border-b text-xs uppercase tracking-wider ${th.tableHead}`}>
                    <th className="py-2.5 px-4 text-left">Equipo</th>
                    <th className="py-2.5 px-4 text-right">Capital</th>
                    <th className="py-2.5 px-4 text-center">Límite</th>
                    <th className="py-2.5 px-4 text-center">Decisión</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${th.divide}`}>
                  {roomState.teams.map((t) => (
                    <tr key={t.id} className={th.tableRowHover}>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: t.color }}
                          />
                          <span className={`font-semibold truncate ${th.title}`}>
                            {t.nombre}
                          </span>
                          {!t.connected && (
                            <WifiOff
                              className="w-3.5 h-3.5 text-[#EF4444] shrink-0"
                              aria-label="Sin conexión"
                            />
                          )}
                        </div>
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                          t.dinero >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                        }`}
                      >
                        {fmtEurPesca(t.dinero)} €
                      </td>
                      <td
                        className={`py-3 px-4 text-center font-mono text-xs tabular-nums whitespace-nowrap ${
                          t.es_rescate
                            ? 'text-[#F59E0B] font-semibold'
                            : th.muted
                        }`}
                      >
                        {t.es_rescate ? 'Rescate: 0-1' : `Máx: ${t.max_barcos}`}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {t.submitted ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#10B981]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Confirmada
                          </span>
                        ) : (
                          <span className={`text-xs ${th.muted}`}>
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
            <PopulationChart
              ecosystem={eco}
              finished={false}
              projectorMode={projectorMode}
              className="h-full min-h-[288px]"
            />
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
