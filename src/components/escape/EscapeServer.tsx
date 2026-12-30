import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileJson,
  FileText,
  KeyRound,
  Lightbulb,
  Lock,
  Megaphone,
  Pause,
  Play,
  Plus,
  Projector,
  Send,
  ShieldCheck,
  Trophy,
  Unlock,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { DEFAULT_ESCAPE_PACKS } from '../../escape/defaultPacks';
import {
  computeDisplayedTeamRemainingSec,
  ESCAPE_DEFAULT_DURATION_SEC,
  ESCAPE_DEFAULT_WRONG_PENALTY_SEC,
  formatClockEscape,
  formatPenaltyLabel,
  lockTypeLabel,
  pluralizeEs,
} from '../../escape/escapeLogic';
import { useEscapeSocket } from '../../escape/escapeSocket';
import { parseEscapePackJson } from '../../escape/packFormat';
import type {
  EscapeLockSolutionDTO,
  EscapePack,
  EscapeRoomStateDTO,
  EscapeServerToClientMessage,
  EscapeTimerDTO,
} from '../../escape/protocol';

interface EscapeServerProps {
  onBack: () => void;
  onOpenEditor: () => void;
}

interface NetworkInterfaceOption {
  label: string;
  ip: string;
}

const PROJECTOR_KEY = 'je_escape_projector';

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function EscapeServer({ onBack, onOpenEditor }: EscapeServerProps) {
  const [projectorMode, setProjectorMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(PROJECTOR_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [selectedPackId, setSelectedPackId] = useState<string>(
    DEFAULT_ESCAPE_PACKS[0].id,
  );
  const [customPack, setCustomPack] = useState<EscapePack | null>(null);
  const [durationMin, setDurationMin] = useState<number>(20);
  const [wrongPenaltySec, setWrongPenaltySec] = useState<number>(
    ESCAPE_DEFAULT_WRONG_PENALTY_SEC,
  );

  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [hostToken, setHostToken] = useState<string | null>(null);
  const [roomState, setRoomState] = useState<EscapeRoomStateDTO | null>(null);
  const [solutions, setSolutions] = useState<EscapeLockSolutionDTO[]>([]);
  const [showSolutions, setShowSolutions] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [noticeDraft, setNoticeDraft] = useState('');
  const [selectedHostOrigin, setSelectedHostOrigin] = useState<string>(() =>
    window.location.origin,
  );
  const [lanIps, setLanIps] = useState<NetworkInterfaceOption[]>([]);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const autoResumedRef = useRef(false);

  const toggleProjector = () => {
    setProjectorMode((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(PROJECTOR_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleServerMessage = useCallback((msg: EscapeServerToClientMessage) => {
    switch (msg.type) {
      case 'error':
        setErrorMsg(msg.message);
        break;
      case 'host:no_session':
        break;
      case 'host:created':
        setRoomCode(msg.roomCode);
        setHostToken(msg.hostToken);
        setRoomState(msg.state);
        setSolutions(msg.solutions);
        setErrorMsg(null);
        fetch('/api/escape/session/bind-host', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            roomCode: msg.roomCode,
            hostToken: msg.hostToken,
          }),
        }).catch(() => {});
        break;
      case 'host:solutions':
        setSolutions(msg.solutions);
        break;
      case 'room:state':
        setRoomState(msg.state);
        break;
      case 'timer:tick':
        setRoomState((prev) =>
          prev ? { ...prev, timer: msg.timer as EscapeTimerDTO } : prev,
        );
        break;
      case 'host:csv':
        downloadTextFile(msg.filename, msg.content, 'text/csv;charset=utf-8');
        break;
      case 'host:report':
        downloadTextFile(msg.filename, msg.content, 'text/plain;charset=utf-8');
        break;
      case 'host:pack_json':
        downloadTextFile(
          msg.filename,
          msg.content,
          'application/json;charset=utf-8',
        );
        break;
    }
  }, []);

  const handleReconnect = useCallback(() => {
    send({ type: 'host:auto_resume' });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const { connected, send } = useEscapeSocket(handleServerMessage, handleReconnect);

  useEffect(() => {
    if (connected && !autoResumedRef.current) {
      autoResumedRef.current = true;
      send({ type: 'host:auto_resume' });
    }
  }, [connected, send]);

  useEffect(() => {
    fetch('/api/network-info')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data || !Array.isArray(data.lanIps)) return;
        const opts: NetworkInterfaceOption[] = data.lanIps
          .map((addr: unknown) => {
            if (typeof addr === 'string') return { label: `Red local: ${addr}`, ip: addr };
            if (addr && typeof addr === 'object' && 'address' in addr) {
              const obj = addr as { address: string; name?: string };
              return { label: `${obj.name ?? 'Red'}: ${obj.address}`, ip: obj.address };
            }
            return null;
          })
          .filter(Boolean) as NetworkInterfaceOption[];
        setLanIps(opts);
      })
      .catch(() => {});
  }, []);

  const joinUrl = useMemo(() => {
    if (!roomCode) return '';
    return `${selectedHostOrigin}/?modo=escape-cliente&sala=${encodeURIComponent(roomCode)}`;
  }, [roomCode, selectedHostOrigin]);

  useEffect(() => {
    if (!joinUrl) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(joinUrl, {
      width: 240,
      margin: 1,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(null));
  }, [joinUrl]);

  const handleCreateRoom = () => {
    setErrorMsg(null);
    const durationSec = Math.max(120, Math.min(7200, Math.round(durationMin * 60)));
    if (customPack) {
      send({
        type: 'host:create',
        pack: customPack,
        durationSec,
        wrongPenaltySec,
      });
    } else {
      send({
        type: 'host:create',
        packId: selectedPackId,
        durationSec,
        wrongPenaltySec,
      });
    }
  };

  const handleImportPack = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      const res = parseEscapePackJson(text);
      if (!res.valid || !res.pack) {
        setImportError(res.errors[0] ?? 'Archivo JSON no válido.');
      } else {
        setImportError(null);
        setCustomPack(res.pack);
        setDurationMin(Math.max(2, Math.round(res.pack.defaultDurationSec / 60)));
        setWrongPenaltySec(res.pack.defaultWrongPenaltySec);
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleCloseRoom = () => {
    fetch('/api/escape/session/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'host' }),
    }).catch(() => {});
    setRoomCode(null);
    setHostToken(null);
    setRoomState(null);
    setSolutions([]);
    setShowSolutions(false);
  };

  const handleSendNotice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomCode || !hostToken || !noticeDraft.trim()) return;
    send({
      type: 'host:broadcast_notice',
      roomCode,
      hostToken,
      text: noticeDraft.trim(),
    });
    setNoticeDraft('');
  };

  const pageCls = projectorMode
    ? 'min-h-screen bg-[#0F172A] text-slate-100'
    : 'min-h-screen bg-[#F8FAFC] text-slate-900';
  const cardCls = projectorMode
    ? 'bg-slate-800/90 border-slate-700 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const mutedCls = projectorMode ? 'text-slate-300' : 'text-slate-600';
  const faintCls = projectorMode ? 'text-slate-400' : 'text-slate-500';
  const btnSecondaryCls = projectorMode
    ? 'border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700'
    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100';

  const port = window.location.port ? `:${window.location.port}` : '';

  return (
    <div className={pageCls}>
      {/* Top Bar */}
      <header
        className={`sticky top-0 z-20 border-b backdrop-blur-sm ${
          projectorMode
            ? 'bg-[#0F172A]/95 border-slate-700'
            : 'bg-white/95 border-slate-200'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-sm font-medium transition cursor-pointer ${btnSecondaryCls}`}
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Inicio
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">
                Sala de Escape · Panel del Profesor
              </h1>
              {roomState && (
                <div className={`text-xs font-mono tabular-nums truncate ${faintCls}`}>
                  Sala {roomState.roomCode} · {roomState.packMeta.title}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleProjector}
              className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                projectorMode
                  ? 'border-teal-500 bg-teal-900/60 text-teal-100 hover:bg-teal-800/70'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Projector className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">
                {projectorMode ? 'Salir de proyector' : 'Modo proyector'}
              </span>
            </button>
            {roomCode && (
              <button
                type="button"
                onClick={handleCloseRoom}
                className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs sm:text-sm font-medium transition cursor-pointer ${btnSecondaryCls}`}
              >
                Nueva sala
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {errorMsg && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900 flex items-center justify-between gap-3">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              aria-label="Cerrar aviso"
              className="p-1 text-rose-700 hover:text-rose-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* SETUP VIEW */}
        {!roomState && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold tracking-tight">
                    Elige el paquete de escape room
                  </h2>
                  <p className={`text-sm mt-0.5 ${mutedCls}`}>
                    Cada equipo avanza a su ritmo mientras sigues el progreso en directo.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold cursor-pointer ${btnSecondaryCls}`}
                  >
                    <Upload className="w-4 h-4" aria-hidden="true" />
                    Importar JSON
                  </button>
                  <button
                    type="button"
                    onClick={onOpenEditor}
                    className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold cursor-pointer ${btnSecondaryCls}`}
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Crear paquete
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={handleImportPack}
                  />
                </div>
              </div>

              {importError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
                  {importError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {DEFAULT_ESCAPE_PACKS.map((pack) => {
                  const active = !customPack && selectedPackId === pack.id;
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      onClick={() => {
                        setCustomPack(null);
                        setSelectedPackId(pack.id);
                        setDurationMin(
                          Math.max(2, Math.round(pack.defaultDurationSec / 60)),
                        );
                        setWrongPenaltySec(pack.defaultWrongPenaltySec);
                      }}
                      className={`text-left rounded-2xl border-2 p-4 transition cursor-pointer ${
                        active
                          ? projectorMode
                            ? 'border-teal-400 bg-teal-950/50'
                            : 'border-teal-600 bg-teal-50/70'
                          : `${cardCls} hover:border-teal-400`
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-bold text-base leading-snug">
                          {pack.title}
                        </h3>
                        {active && (
                          <CheckCircle2 className="w-5 h-5 text-teal-600 shrink-0" aria-hidden="true" />
                        )}
                      </div>
                      <p className={`mt-1 text-xs font-medium ${faintCls}`}>
                        {pack.subject} · {pluralizeEs(pack.locks.length, 'candado', 'candados')}
                        {pack.level ? ` · ${pack.level}` : ''}
                      </p>
                      <p className={`mt-2 text-sm leading-relaxed ${mutedCls}`}>
                        {pack.description}
                      </p>
                      <div className={`mt-3 text-xs font-mono ${faintCls}`}>
                        {[...new Set(pack.locks.map((l) => lockTypeLabel(l.type)))].join(' · ')}
                      </div>
                    </button>
                  );
                })}

                {customPack && (
                  <div
                    className={`rounded-2xl border-2 p-4 ${
                      projectorMode
                        ? 'border-teal-400 bg-teal-950/50'
                        : 'border-teal-600 bg-teal-50/70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-bold text-base leading-snug">
                        {customPack.title}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setCustomPack(null)}
                        aria-label="Quitar paquete importado"
                        className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <p className={`mt-1 text-xs font-medium ${faintCls}`}>
                      Importado · {customPack.subject} ·{' '}
                      {pluralizeEs(customPack.locks.length, 'candado', 'candados')}
                    </p>
                    <p className={`mt-2 text-sm leading-relaxed ${mutedCls}`}>
                      {customPack.description || 'Paquete personalizado cargado desde archivo JSON.'}
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className={`rounded-2xl border p-5 space-y-5 h-fit ${cardCls}`}>
              <h3 className="font-bold text-base">Configuración de la sesión</h3>

              <div className="space-y-1.5">
                <label htmlFor="escape-duration" className="block text-sm font-medium">
                  Duración total (minutos)
                </label>
                <input
                  id="escape-duration"
                  type="number"
                  min={2}
                  max={120}
                  value={durationMin}
                  onChange={(e) =>
                    setDurationMin(Math.max(2, Math.min(120, Number(e.target.value) || Math.round(ESCAPE_DEFAULT_DURATION_SEC / 60))))
                  }
                  className={`w-full min-h-[44px] rounded-xl border px-3 font-mono tabular-nums ${
                    projectorMode
                      ? 'bg-slate-900 border-slate-600 text-white'
                      : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="escape-wrong-pen" className="block text-sm font-medium">
                  Penalización por fallo (segundos)
                </label>
                <input
                  id="escape-wrong-pen"
                  type="number"
                  min={0}
                  max={300}
                  step={5}
                  value={wrongPenaltySec}
                  onChange={(e) =>
                    setWrongPenaltySec(Math.max(0, Math.min(300, Number(e.target.value) || 0)))
                  }
                  className={`w-full min-h-[44px] rounded-xl border px-3 font-mono tabular-nums ${
                    projectorMode
                      ? 'bg-slate-900 border-slate-600 text-white'
                      : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
                <p className={`text-xs ${faintCls}`}>
                  Se resta de inmediato al temporizador del equipo si falla un intento. Cada pista descuenta su propia penalización.
                </p>
              </div>

              <button
                type="button"
                disabled={!connected}
                onClick={handleCreateRoom}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer transition"
              >
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                {connected ? 'Crear sala de escape' : 'Conectando...'}
              </button>
            </div>
          </div>
        )}

        {/* LOBBY VIEW */}
        {roomState && roomState.phase === 'lobby' && (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            <div className={`lg:col-span-2 rounded-2xl border p-6 text-center space-y-4 ${cardCls}`}>
              <p className={`text-xs font-semibold uppercase tracking-widest ${faintCls}`}>
                Código de la sala
              </p>
              <div
                className={`font-mono text-5xl sm:text-6xl font-extrabold tracking-[0.18em] ${
                  projectorMode ? 'text-teal-300' : 'text-teal-700'
                }`}
              >
                {roomState.roomCode}
              </div>

              {qrDataUrl && (
                <div className="inline-block rounded-2xl bg-white p-3 border border-slate-200 shadow-sm">
                  <img
                    src={qrDataUrl}
                    alt={`Código QR para unirse a la sala ${roomState.roomCode}`}
                    className="w-48 h-48 mx-auto"
                  />
                </div>
              )}

              <p className={`text-xs break-all font-mono ${mutedCls}`}>{joinUrl}</p>

              {lanIps.length > 0 && (
                <div className="text-left pt-2">
                  <label htmlFor="escape-host-origin" className={`block text-xs font-medium mb-1 ${faintCls}`}>
                    Dirección de red para el QR
                  </label>
                  <select
                    id="escape-host-origin"
                    value={selectedHostOrigin}
                    onChange={(e) => setSelectedHostOrigin(e.target.value)}
                    className={`w-full min-h-[40px] rounded-lg border px-2.5 text-xs font-mono ${
                      projectorMode
                        ? 'bg-slate-900 border-slate-600 text-slate-100'
                        : 'bg-slate-50 border-slate-300 text-slate-800'
                    }`}
                  >
                    <option value={window.location.origin}>
                      Actual ({window.location.host})
                    </option>
                    {lanIps.map((opt) => {
                      const val = `${window.location.protocol}//${opt.ip}${port}`;
                      return (
                        <option key={opt.ip} value={val}>
                          {opt.label}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
            </div>

            <div className={`lg:col-span-3 rounded-2xl border p-6 flex flex-col justify-between gap-6 ${cardCls}`}>
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-bold flex items-center gap-2">
                      <Users className="w-5 h-5 text-teal-600" aria-hidden="true" />
                      Equipos conectados ({roomState.teams.length})
                    </h2>
                    <p className={`text-sm mt-0.5 ${mutedCls}`}>
                      {roomState.packMeta.title} ·{' '}
                      {pluralizeEs(roomState.packMeta.totalLocks, 'candado', 'candados')} ·{' '}
                      {formatClockEscape(roomState.timer.durationSec)}
                    </p>
                  </div>
                </div>

                {roomState.teams.length === 0 ? (
                  <div
                    className={`rounded-xl border border-dashed p-8 text-center text-sm ${
                      projectorMode
                        ? 'border-slate-600 text-slate-400'
                        : 'border-slate-300 text-slate-500'
                    }`}
                  >
                    Esperando a que los equipos escaneen el QR o entren con el código{' '}
                    <span className="font-mono font-bold">{roomState.roomCode}</span>.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {roomState.teams.map((team) => (
                      <div
                        key={team.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
                          projectorMode
                            ? 'bg-slate-900/70 border-slate-700'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0"
                            style={{ backgroundColor: team.color }}
                          />
                          <span className="font-semibold text-sm truncate">
                            {team.nombre}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            roomCode &&
                            hostToken &&
                            send({ type: 'host:kick', roomCode, hostToken, teamId: team.id })
                          }
                          aria-label={`Retirar equipo ${team.nombre}`}
                          className="p-1.5 rounded-lg opacity-60 hover:opacity-100 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className={`flex flex-wrap items-center justify-between gap-3 pt-4 border-t ${projectorMode ? 'border-slate-700' : 'border-slate-200/80'}`}>
                <button
                  type="button"
                  onClick={() => setShowSolutions((v) => !v)}
                  className={`min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border px-3.5 text-sm font-medium cursor-pointer ${btnSecondaryCls}`}
                >
                  {showSolutions ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  {showSolutions ? 'Ocultar soluciones' : 'Ver soluciones (docente)'}
                </button>
                <button
                  type="button"
                  disabled={roomState.teams.length === 0}
                  onClick={() =>
                    roomCode &&
                    hostToken &&
                    send({ type: 'host:start', roomCode, hostToken })
                  }
                  className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-teal-700 px-6 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition"
                >
                  <Play className="w-4 h-4" aria-hidden="true" />
                  Iniciar escape room
                </button>
              </div>
            </div>
          </div>
        )}

        {/* PLAYING VIEW (LIVE MATRIX) */}
        {roomState && roomState.phase === 'playing' && (
          <div className="space-y-5">
            {/* Timer & Controls Strip */}
            <div className={`rounded-2xl border p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 ${cardCls}`}>
              <div className="flex items-center gap-4">
                <div
                  className={`font-mono text-3xl sm:text-4xl font-extrabold tabular-nums flex items-center gap-2 ${
                    roomState.timer.remainingSec <= 120
                      ? 'text-rose-500'
                      : projectorMode
                        ? 'text-teal-300'
                        : 'text-teal-700'
                  }`}
                >
                  <Clock className="w-7 h-7" aria-hidden="true" />
                  {formatClockEscape(roomState.timer.remainingSec)}
                </div>
                <div className={`text-xs sm:text-sm ${mutedCls}`}>
                  <div className="font-semibold">
                    {roomState.timer.paused ? 'En pausa' : 'En marcha'}
                  </div>
                  <div className="font-mono tabular-nums">
                    {roomState.teams.filter((t) => t.escaped).length}/{roomState.teams.length} escapados
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    roomCode &&
                    hostToken &&
                    send({ type: 'host:toggle_pause', roomCode, hostToken })
                  }
                  className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border px-3.5 text-sm font-semibold cursor-pointer ${btnSecondaryCls}`}
                >
                  {roomState.timer.paused ? (
                    <>
                      <Play className="w-4 h-4" /> Reanudar
                    </>
                  ) : (
                    <>
                      <Pause className="w-4 h-4" /> Pausar
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    roomCode &&
                    hostToken &&
                    send({ type: 'host:adjust_timer', roomCode, hostToken, deltaSec: 60 })
                  }
                  className={`min-h-[42px] rounded-xl border px-3 text-sm font-mono font-semibold cursor-pointer ${btnSecondaryCls}`}
                >
                  +1 min
                </button>
                <button
                  type="button"
                  onClick={() =>
                    roomCode &&
                    hostToken &&
                    send({ type: 'host:adjust_timer', roomCode, hostToken, deltaSec: 300 })
                  }
                  className={`min-h-[42px] rounded-xl border px-3 text-sm font-mono font-semibold cursor-pointer ${btnSecondaryCls}`}
                >
                  +5 min
                </button>
                <button
                  type="button"
                  onClick={() => setShowSolutions((v) => !v)}
                  className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-sm font-medium cursor-pointer ${btnSecondaryCls}`}
                >
                  {showSolutions ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  Soluciones
                </button>
                <button
                  type="button"
                  onClick={() =>
                    roomCode &&
                    hostToken &&
                    send({ type: 'host:finish_now', roomCode, hostToken })
                  }
                  className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-rose-700 px-3.5 text-sm font-semibold text-white hover:bg-rose-800 cursor-pointer"
                >
                  Finalizar
                </button>
              </div>
            </div>

            {/* Live Broadcast Notice Bar */}
            <form
              onSubmit={handleSendNotice}
              className={`rounded-2xl border p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 ${cardCls}`}
            >
              <div className="flex items-center gap-2 shrink-0 text-sm font-semibold">
                <Megaphone className="w-4 h-4 text-teal-600" aria-hidden="true" />
                Aviso al aula
              </div>
              <input
                type="text"
                value={noticeDraft}
                onChange={(e) => setNoticeDraft(e.target.value)}
                placeholder="Ej.: Quedan 5 minutos · Revisad la tabla periódica en el candado 1"
                className={`flex-1 min-h-[42px] rounded-xl border px-3 text-sm outline-none focus:ring-2 ${
                  projectorMode
                    ? 'bg-slate-900 border-slate-600 text-white placeholder-slate-400 focus:ring-teal-400/30'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:ring-teal-600/20'
                }`}
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={!noticeDraft.trim()}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-45 cursor-pointer"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  Enviar
                </button>
                {roomState.notice && (
                  <button
                    type="button"
                    onClick={() =>
                      roomCode &&
                      hostToken &&
                      send({ type: 'host:clear_notice', roomCode, hostToken })
                    }
                    className={`min-h-[42px] rounded-xl border px-3 text-xs font-semibold cursor-pointer ${btnSecondaryCls}`}
                  >
                    Quitar aviso
                  </button>
                )}
              </div>
            </form>

            {roomState.notice && (
              <div
                className={`rounded-xl border px-4 py-2.5 text-sm flex items-center gap-2 ${
                  projectorMode
                    ? 'bg-teal-950/60 border-teal-700 text-teal-100'
                    : 'bg-teal-50 border-teal-200 text-teal-950'
                }`}
              >
                <Megaphone className="w-4 h-4 shrink-0 text-teal-500" aria-hidden="true" />
                <span>
                  <strong>Aviso visible en los dispositivos:</strong> {roomState.notice.text}
                </span>
              </div>
            )}

            {/* Live Progress Matrix */}
            <div className={`rounded-2xl border overflow-hidden ${cardCls}`}>
              <div className={`px-5 py-4 border-b flex flex-wrap items-center justify-between gap-2 ${projectorMode ? 'border-slate-700' : 'border-slate-200/80'}`}>
                <h2 className="font-bold text-base">
                  Mapa de progreso en directo
                </h2>
                <span className={`text-xs ${faintCls}`}>
                  Cada celda muestra estado, fallos (f) y pistas (p)
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr
                      className={
                        projectorMode
                          ? 'bg-slate-900/70 text-slate-300 border-b border-slate-700'
                          : 'bg-slate-50 text-slate-600 border-b border-slate-200'
                      }
                    >
                      <th
                        className={`sticky left-0 z-10 py-3 px-4 font-semibold whitespace-nowrap ${
                          projectorMode ? 'bg-slate-900' : 'bg-slate-50'
                        }`}
                      >
                        Equipo
                      </th>
                      {roomState.lockSummaries.map((ls) => (
                        <th key={ls.lockId} className="py-3 px-2 font-semibold text-center whitespace-nowrap">
                          <div>C{ls.index + 1}</div>
                          <div className="text-[11px] font-normal opacity-75">
                            {lockTypeLabel(ls.type)}
                          </div>
                        </th>
                      ))}
                      <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">
                        Penal.
                      </th>
                      <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">
                        Restante
                      </th>
                      <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">
                        Ayuda
                      </th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${projectorMode ? 'divide-slate-700/70' : 'divide-slate-200/80'}`}>
                    {roomState.ranking.map((team) => {
                      const activeLock =
                        !team.escaped &&
                        !team.timedOut &&
                        roomState.lockSummaries[team.currentLockIdx];
                      const teamRemainingSec = computeDisplayedTeamRemainingSec(
                        team,
                        roomState.timer.remainingSec,
                      );
                      const teamTimedOut = !team.escaped && (team.timedOut || teamRemainingSec <= 0);
                      return (
                        <tr key={team.id}>
                          <td
                            className={`sticky left-0 z-10 py-3 px-4 ${
                              projectorMode ? 'bg-slate-800' : 'bg-white'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <span
                                className="w-3 h-3 rounded-full shrink-0"
                                style={{ backgroundColor: team.color }}
                              />
                              <div className="min-w-0">
                                <div className="font-semibold truncate">{team.nombre}</div>
                                {!team.connected && (
                                  <div className="text-xs text-amber-500">Desconectado</div>
                                )}
                              </div>
                            </div>
                          </td>
                          {team.lockStates.map((st, idx) => {
                            const isCurrent = !team.escaped && idx === team.currentLockIdx;
                            const compact = roomState.lockSummaries.length > 8;
                            return (
                              <td key={st.lockId} className="py-3 px-1.5 text-center">
                                <div
                                  className={`inline-flex flex-col items-center justify-center rounded-xl border py-1.5 text-xs font-mono tabular-nums ${
                                    compact ? 'px-1.5 min-w-[54px]' : 'px-2.5 min-w-[68px]'
                                  } ${
                                    st.solved
                                      ? projectorMode
                                        ? 'bg-emerald-950/60 border-emerald-600 text-emerald-200'
                                        : 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                      : isCurrent
                                        ? projectorMode
                                          ? 'bg-teal-950/60 border-teal-500 text-teal-100'
                                          : 'bg-teal-50 border-teal-400 text-teal-900'
                                        : projectorMode
                                          ? 'bg-slate-900/40 border-slate-700 text-slate-400'
                                          : 'bg-slate-50 border-slate-200 text-slate-400'
                                  }`}
                                >
                                  <span className="inline-flex items-center gap-1 font-sans font-semibold">
                                    {st.solved ? (
                                      <>
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        OK
                                      </>
                                    ) : isCurrent ? (
                                      <>
                                        <KeyRound className="w-3.5 h-3.5" />
                                        Actual
                                      </>
                                    ) : (
                                      <>
                                        <Lock className="w-3 h-3" />
                                        —
                                      </>
                                    )}
                                  </span>
                                  {(st.wrongAttempts > 0 || st.hintsUsed > 0) && (
                                    <span className="text-[11px] opacity-85 mt-0.5">
                                      {st.wrongAttempts}f · {st.hintsUsed}p
                                    </span>
                                  )}
                                </div>
                              </td>
                            );
                          })}
                          <td
                            className={`py-3 px-3 text-right font-mono tabular-nums text-xs ${
                              team.totalPenaltySec > 0
                                ? projectorMode
                                  ? 'text-rose-300 font-semibold'
                                  : 'text-rose-600 font-semibold'
                                : ''
                            }`}
                          >
                            {formatPenaltyLabel(team.totalPenaltySec)}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            {team.escaped ? (
                              <span
                                className={`inline-flex items-center gap-1 font-mono font-semibold text-xs tabular-nums ${
                                  projectorMode ? 'text-emerald-300' : 'text-emerald-700'
                                }`}
                              >
                                <Trophy className="w-3.5 h-3.5" />
                                {formatClockEscape(teamRemainingSec)}
                              </span>
                            ) : teamTimedOut ? (
                              <span
                                className={`font-mono font-semibold text-xs tabular-nums ${
                                  projectorMode ? 'text-rose-400' : 'text-rose-600'
                                }`}
                              >
                                00:00
                              </span>
                            ) : (
                              <span
                                className={`font-mono text-xs tabular-nums ${
                                  teamRemainingSec <= 120
                                    ? projectorMode
                                      ? 'text-rose-400 font-semibold'
                                      : 'text-rose-600 font-semibold'
                                    : mutedCls
                                }`}
                              >
                                {formatClockEscape(teamRemainingSec)}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {!team.escaped && !teamTimedOut && activeLock && roomCode && hostToken ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  title="Enviar pista gratis sin penalización"
                                  onClick={() =>
                                    send({
                                      type: 'host:reveal_hint_for_team',
                                      roomCode,
                                      hostToken,
                                      teamId: team.id,
                                      lockId: activeLock.lockId,
                                    })
                                  }
                                  className={`min-h-[34px] inline-flex items-center gap-1 rounded-lg border px-2 text-xs font-medium cursor-pointer ${btnSecondaryCls}`}
                                >
                                  <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                                  Pista
                                </button>
                                <button
                                  type="button"
                                  title="Abrir candado actual para este equipo"
                                  onClick={() =>
                                    send({
                                      type: 'host:unlock_next_for_team',
                                      roomCode,
                                      hostToken,
                                      teamId: team.id,
                                    })
                                  }
                                  className={`min-h-[34px] inline-flex items-center gap-1 rounded-lg border px-2 text-xs font-medium cursor-pointer ${btnSecondaryCls}`}
                                >
                                  <Unlock className="w-3.5 h-3.5 text-teal-600" />
                                  Abrir
                                </button>
                              </div>
                            ) : (
                              <span className={`text-xs ${faintCls}`}>—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* FINISHED / DEBRIEF VIEW */}
        {roomState && roomState.phase === 'finished' && (
          <div className="space-y-6">
            <div className={`rounded-2xl border p-6 flex flex-wrap items-center justify-between gap-4 ${cardCls}`}>
              <div>
                <h2 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
                  <ShieldCheck className="w-6 h-6 text-teal-600" aria-hidden="true" />
                  Sesión finalizada · Resumen y podio
                </h2>
                <p className={`text-sm mt-1 ${mutedCls}`}>
                  {roomState.teams.filter((t) => t.escaped).length} de{' '}
                  {roomState.teams.length}{' '}
                  {roomState.teams.length === 1
                    ? 'equipo completó'
                    : 'equipos completaron'}{' '}
                  todos los candados · Duración:{' '}
                  {formatClockEscape(roomState.timer.elapsedSec)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    roomCode &&
                    hostToken &&
                    send({ type: 'host:request_csv', roomCode, hostToken })
                  }
                  className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 cursor-pointer"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    roomCode &&
                    hostToken &&
                    send({ type: 'host:request_report', roomCode, hostToken })
                  }
                  className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border px-4 text-sm font-semibold cursor-pointer ${btnSecondaryCls}`}
                >
                  <FileText className="w-4 h-4" aria-hidden="true" />
                  Informe TXT
                </button>
                <button
                  type="button"
                  onClick={() =>
                    roomCode &&
                    hostToken &&
                    send({ type: 'host:request_pack_json', roomCode, hostToken })
                  }
                  className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border px-4 text-sm font-semibold cursor-pointer ${btnSecondaryCls}`}
                >
                  <FileJson className="w-4 h-4" aria-hidden="true" />
                  Paquete JSON
                </button>
              </div>
            </div>

            {/* Final Ranking */}
            <div className={`rounded-2xl border overflow-hidden ${cardCls}`}>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr
                      className={
                        projectorMode
                          ? 'bg-slate-900/70 text-slate-300 border-b border-slate-700'
                          : 'bg-slate-50 text-slate-600 border-b border-slate-200'
                      }
                    >
                      <th className="py-3 px-4 font-semibold">#</th>
                      <th className="py-3 px-4 font-semibold">Equipo</th>
                      <th className="py-3 px-4 font-semibold">Estado</th>
                      <th className="py-3 px-4 font-semibold text-right">Candados</th>
                      <th className="py-3 px-4 font-semibold text-right">Fallos</th>
                      <th className="py-3 px-4 font-semibold text-right">Pistas</th>
                      <th className="py-3 px-4 font-semibold text-right">Penal.</th>
                      <th className="py-3 px-4 font-semibold text-right">Tiempo efectivo</th>
                      <th className="py-3 px-4 font-semibold text-right">Puntos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-700/70">
                    {roomState.ranking.map((team, idx) => (
                      <tr key={team.id}>
                        <td className="py-3 px-4 font-mono font-bold tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-4 font-semibold">{team.nombre}</td>
                        <td className="py-3 px-4">
                          {team.escaped ? (
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${
                                projectorMode ? 'text-emerald-300' : 'text-emerald-700'
                              }`}
                            >
                              <Trophy className="w-4 h-4" />
                              Escapó
                            </span>
                          ) : (
                            <span className={mutedCls}>Tiempo agotado</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {team.solvedCount}/{team.totalLocks}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {team.failedAttempts}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {team.hintsUsed}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums ${
                            team.totalPenaltySec > 0
                              ? projectorMode
                                ? 'text-rose-300 font-semibold'
                                : 'text-rose-600 font-semibold'
                              : ''
                          }`}
                        >
                          {formatPenaltyLabel(team.totalPenaltySec)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                          {formatClockEscape(team.effectiveTimeSec)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold tabular-nums">
                          {team.score}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Lock Breakdown */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {roomState.lockSummaries.map((ls) => (
                <div key={ls.lockId} className={`rounded-2xl border p-4 space-y-2 ${cardCls}`}>
                  <div className={`text-xs font-medium ${faintCls}`}>
                    Candado {ls.index + 1} · {lockTypeLabel(ls.type)} · {ls.subject}
                  </div>
                  <h3 className="font-bold text-base">{ls.title}</h3>
                  <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums pt-1">
                    <span className={projectorMode ? 'text-emerald-300' : 'text-emerald-700'}>
                      {ls.solvedBy}/{ls.totalTeams} resuelto
                    </span>
                    <span className={mutedCls}>
                      {pluralizeEs(ls.totalWrongAttempts, 'fallo', 'fallos')}
                    </span>
                    <span className={mutedCls}>
                      {pluralizeEs(ls.totalHintsUsed, 'pista', 'pistas')}
                    </span>
                  </div>
                  <div className={`text-xs ${faintCls}`}>
                    Tiempo medio: {ls.avgSolvedSec !== null ? formatClockEscape(ls.avgSolvedSec) : '—'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Private Solutions Drawer (always visible when finished, toggleable before) */}
        {roomState && (showSolutions || roomState.phase === 'finished') && solutions.length > 0 && (
          <div className={`rounded-2xl border p-5 space-y-4 ${cardCls}`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-base">
                Soluciones y explicaciones
              </h3>
              {roomState.phase !== 'finished' && (
                <button
                  type="button"
                  onClick={() => setShowSolutions(false)}
                  className={`text-xs font-semibold cursor-pointer ${mutedCls}`}
                >
                  Ocultar
                </button>
              )}
            </div>
            <div className="space-y-3">
              {solutions.map((sol) => (
                <div
                  key={sol.lockId}
                  className={`rounded-xl border p-3.5 text-sm ${
                    projectorMode
                      ? 'bg-slate-900/60 border-slate-700'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className={`text-xs font-medium ${faintCls}`}>
                    Candado {sol.index + 1} · {lockTypeLabel(sol.type)} · {sol.subject}
                  </div>
                  <div className="font-bold mt-0.5">{sol.title}</div>
                  <div className={`mt-1 font-mono text-xs sm:text-sm ${projectorMode ? 'text-teal-300' : 'text-teal-800'}`}>
                    Clave: {sol.solutionSummary}
                  </div>
                  {sol.explanation && (
                    <p className={`mt-1 text-xs sm:text-sm ${mutedCls}`}>{sol.explanation}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
