import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Monitor,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Timer,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import QRCode from 'qrcode';
import { DEFAULT_ORDEN_PACKS } from '../../orden/defaultPacks';
import {
  formatClockOrden,
  ORDEN_DEFAULT_TIMER_SEC,
  roundTypeLabel,
  roundTypeShortLabel,
} from '../../orden/ordenLogic';
import { useOrdenSocket } from '../../orden/ordenSocket';
import {
  importPackFromCsv,
  parsePackJson,
  validateAndNormalizePack,
} from '../../orden/packFormat';
import type {
  OrdenPack,
  OrdenRoomStateDTO,
  OrdenServerToClientMessage,
} from '../../orden/protocol';
import { downloadTextFile } from './OrdenMechanics';
import { OrdenOverlayView } from './OrdenOverlayView';
import { TimelinePreview } from './OrdenTimelineBoard';

interface OrdenServerProps {
  onBack: () => void;
}

const PROJECTOR_KEY = 'je_orden_projector';

export function OrdenServer({ onBack }: OrdenServerProps) {
  const [selectedPackId, setSelectedPackId] = useState(DEFAULT_ORDEN_PACKS[0].id);
  const [customPack, setCustomPack] = useState<OrdenPack | null>(null);
  const [durationSec, setDurationSec] = useState(ORDEN_DEFAULT_TIMER_SEC);
  const [pauseAfterRound, setPauseAfterRound] = useState(true);
  const [autoResolveAllSubmitted, setAutoResolveAllSubmitted] = useState(true);
  const [roomState, setRoomState] = useState<OrdenRoomStateDTO | null>(null);
  const [hostToken, setHostToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [lanIps, setLanIps] = useState<string[]>([]);
  const [selectedIp, setSelectedIp] = useState<string>('');
  const [port, setPort] = useState(3000);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [projector, setProjector] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(PROJECTOR_KEY) === '1';
    } catch {
      return false;
    }
  });
  const autoResumedRef = useRef(false);

  const toggleProjector = () => {
    setProjector((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(PROJECTOR_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    fetch('/api/network-info')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data || !Array.isArray(data.lanIps)) return;
        setLanIps(data.lanIps);
        if (typeof data.port === 'number') setPort(data.port);
        if (data.lanIps.length > 0) setSelectedIp(data.lanIps[0]);
      })
      .catch(() => {
        // Ignore network info failure
      });
  }, []);

  const bindHostCookie = useCallback(async (code: string, token: string) => {
    try {
      await fetch('/api/orden/session/bind-host', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomCode: code, hostToken: token }),
      });
    } catch {
      // Non-fatal
    }
  }, []);

  const handleServerMessage = useCallback(
    (msg: OrdenServerToClientMessage) => {
      switch (msg.type) {
        case 'host:created':
          setHostToken(msg.hostToken);
          setRoomState(msg.state);
          setError(null);
          void bindHostCookie(msg.roomCode, msg.hostToken);
          break;
        case 'host:no_session':
          break;
        case 'room:state':
          setRoomState(msg.state);
          break;
        case 'timer:tick':
          setRoomState((prev) => (prev ? { ...prev, timer: msg.timer } : prev));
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
        case 'error':
          setError(msg.message);
          break;
      }
    },
    [bindHostCookie],
  );

  const { connected, send } = useOrdenSocket(handleServerMessage, () => {
    send({ type: 'host:auto_resume' });
  });

  useEffect(() => {
    if (connected && !autoResumedRef.current) {
      autoResumedRef.current = true;
      send({ type: 'host:auto_resume' });
    }
  }, [connected, send]);

  const joinUrl = useMemo(() => {
    if (!roomState) return '';
    const host =
      selectedIp &&
      (window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1')
        ? `${selectedIp}:${port}`
        : window.location.host;
    const proto = window.location.protocol === 'https:' ? 'https:' : 'http:';
    return `${proto}//${host}/?modo=orden-cliente&sala=${roomState.roomCode}`;
  }, [roomState, selectedIp, port]);

  useEffect(() => {
    if (!joinUrl) {
      setQrDataUrl(null);
      return;
    }
    let active = true;
    QRCode.toDataURL(joinUrl, { width: 200, margin: 1 })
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

  const handleImportPackFile = async (file: File) => {
    setError(null);
    const text = await file.text();
    const res = file.name.toLowerCase().endsWith('.csv')
      ? importPackFromCsv(text, { title: file.name.replace(/\.csv$/i, '') })
      : parsePackJson(text);
    if (!res.valid || !res.pack) {
      setError(res.errors[0] ?? 'El archivo no tiene un formato válido.');
      return;
    }
    setCustomPack(res.pack);
    if (roomState && hostToken && roomState.phase === 'lobby') {
      send({
        type: 'host:set_pack',
        roomCode: roomState.roomCode,
        hostToken,
        pack: res.pack,
      });
    }
  };

  const handleCreateRoom = () => {
    setError(null);
    const packToUse = customPack
      ? customPack
      : DEFAULT_ORDEN_PACKS.find((p) => p.id === selectedPackId);
    if (packToUse) {
      const check = validateAndNormalizePack(packToUse);
      if (!check.valid || !check.pack) {
        setError(check.errors[0] ?? 'Paquete inválido.');
        return;
      }
      send({
        type: 'host:create',
        pack: check.pack,
        durationSec,
        pauseAfterRound,
        autoResolveAllSubmitted,
        autoAdvance: true,
      });
    } else {
      send({
        type: 'host:create',
        packId: selectedPackId,
        durationSec,
        pauseAfterRound,
        autoResolveAllSubmitted,
        autoAdvance: true,
      });
    }
  };

  const handleCloseRoom = async () => {
    try {
      await fetch('/api/orden/session/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'host' }),
      });
    } catch {
      // Ignore
    }
    setRoomState(null);
    setHostToken(null);
    setError(null);
  };

  const handleCopyUrl = async () => {
    if (!joinUrl) return;
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const submittedCount = roomState
    ? roomState.teams.filter((t) => t.submitted).length
    : 0;
  const shellClass = projector
    ? 'min-h-screen bg-[#0F172A] text-white flex flex-col'
    : 'min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col';
  const headerClass = projector
    ? 'bg-[#0F172A] border-b border-slate-700 px-4 md:px-8 h-16 flex items-center justify-between gap-4'
    : 'bg-white border-b border-slate-200 px-4 md:px-8 h-16 flex items-center justify-between gap-4';
  const cardClass = projector
    ? 'bg-slate-900 border border-slate-700 rounded-2xl p-5'
    : 'bg-white border border-slate-200 rounded-2xl p-5';

  return (
    <div className={shellClass}>
      <header className={headerClass}>
        <button
          type="button"
          onClick={onBack}
          className={`inline-flex items-center gap-2 text-sm font-medium cursor-pointer whitespace-nowrap shrink-0 ${
            projector ? 'text-slate-200 hover:text-white' : 'text-slate-700 hover:text-slate-900'
          }`}
        >
          <ArrowLeft className="w-4 h-4" />
          Menú
        </button>

        <span className={`text-sm font-bold truncate ${projector ? 'text-white' : 'text-slate-900'}`}>
          Línea de Orden y Conexiones · Profesor
        </span>

        <button
          type="button"
          onClick={toggleProjector}
          className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
            projector
              ? 'bg-indigo-600 border-indigo-400 text-white hover:bg-indigo-500'
              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Monitor className="w-3.5 h-3.5" />
          {projector ? 'Proyector activo' : 'Modo proyector'}
        </button>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 md:px-8 py-6 md:py-8 flex flex-col gap-6">
        {error && (
          <div
            role="alert"
            className={`rounded-xl border px-4 py-3 text-sm ${
              projector
                ? 'bg-rose-950/70 border-rose-500 text-rose-100'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {error}
          </div>
        )}

        {/* SETUP SCREEN (before room created) */}
        {!roomState && (
          <div className="flex flex-col gap-6">
            <div>
              <h1 className={`text-2xl md:text-3xl font-bold tracking-tight ${projector ? 'text-white' : 'text-slate-900'}`}>
                Crear sala para la clase
              </h1>
              <p className={`text-sm mt-1.5 ${projector ? 'text-slate-300' : 'text-slate-600'}`}>
                Elige uno de los paquetes incluidos o importa un archivo propio (JSON o CSV).
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {DEFAULT_ORDEN_PACKS.map((p) => {
                const selected = !customPack && selectedPackId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setCustomPack(null);
                      setSelectedPackId(p.id);
                    }}
                    className={`text-left rounded-2xl border p-5 cursor-pointer transition-colors ${
                      selected
                        ? projector
                          ? 'bg-indigo-950 border-indigo-400 text-white'
                          : 'bg-indigo-50/70 border-indigo-500 text-slate-900'
                        : projector
                          ? 'bg-slate-900 border-slate-700 hover:border-slate-500 text-white'
                          : 'bg-white border-slate-200 hover:border-slate-300 text-slate-900'
                    }`}
                  >
                    <p className={`text-xs font-medium ${projector ? 'text-indigo-300' : 'text-indigo-700'}`}>
                      {p.subject} · {p.rounds.length} retos{p.level ? ` · ${p.level}` : ''}
                    </p>
                    <h2 className="text-lg font-bold mt-1">{p.title}</h2>
                    <p className={`text-sm mt-1.5 leading-relaxed ${projector ? 'text-slate-300' : 'text-slate-600'}`}>
                      {p.description}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className={cardClass}>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold">
                    {customPack ? `Paquete cargado: ${customPack.title}` : 'Usar un paquete propio'}
                  </h2>
                  <p className={`text-xs mt-1 ${projector ? 'text-slate-300' : 'text-slate-500'}`}>
                    {customPack
                      ? `${customPack.subject} · ${customPack.rounds.length} retos listos para proyectar.`
                      : 'Admite archivos JSON del creador o CSV exportados desde Excel/Sheets.'}
                  </p>
                </div>
                <label className={`min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border px-4 text-sm font-medium cursor-pointer shrink-0 whitespace-nowrap transition-colors ${
                  projector
                    ? 'bg-slate-800 border-slate-600 hover:bg-slate-700 text-white'
                    : 'bg-slate-50 border-slate-300 hover:bg-slate-100 text-slate-800'
                }`}>
                  <Upload className="w-4 h-4" />
                  Importar .json / .csv
                  <input
                    type="file"
                    accept=".json,.csv"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleImportPackFile(file);
                    }}
                  />
                </label>
              </div>
            </div>

            <div className={`${cardClass} grid grid-cols-1 md:grid-cols-3 gap-4 items-end`}>
              <div>
                <label
                  htmlFor="orden-duration"
                  className={`block text-xs font-semibold mb-1.5 ${projector ? 'text-slate-300' : 'text-slate-700'}`}
                >
                  Tiempo por reto (segundos)
                </label>
                <input
                  id="orden-duration"
                  type="number"
                  min={15}
                  max={1800}
                  value={durationSec}
                  onChange={(e) => setDurationSec(Number(e.target.value) || 90)}
                  className={`w-full min-h-[42px] rounded-xl border px-3 text-sm tabular-nums ${
                    projector
                      ? 'bg-slate-800 border-slate-600 text-white'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="flex flex-col gap-2 text-sm">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pauseAfterRound}
                    onChange={(e) => setPauseAfterRound(e.target.checked)}
                    className="w-4 h-4 accent-indigo-600"
                  />
                  Pausa pedagógica tras cada reto
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoResolveAllSubmitted}
                    onChange={(e) => setAutoResolveAllSubmitted(e.target.checked)}
                    className="w-4 h-4 accent-indigo-600"
                  />
                  Cerrar cuando respondan todos
                </label>
              </div>

              <button
                type="button"
                disabled={!connected}
                onClick={handleCreateRoom}
                className="min-h-[46px] w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-sm cursor-pointer transition-colors"
              >
                {connected ? 'Crear sala en vivo' : 'Conectando…'}
              </button>
            </div>
          </div>
        )}

        {/* LOBBY */}
        {roomState && roomState.phase === 'lobby' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <section className={`${cardClass} lg:col-span-5 flex flex-col items-center text-center gap-4`}>
              <p className={`text-xs font-medium ${projector ? 'text-indigo-300' : 'text-indigo-700'}`}>
                Escanea el código o introduce la sala
              </p>
              <div className="text-5xl font-bold tracking-[0.2em] font-mono tabular-nums">
                {roomState.roomCode}
              </div>

              <div className="bg-white p-3 rounded-2xl border border-slate-200 min-w-[208px] min-h-[208px] flex items-center justify-center">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`Código QR para unirse a la sala ${roomState.roomCode}`}
                    className="w-48 h-48"
                  />
                ) : (
                  <span className="text-xs text-slate-400">Generando QR…</span>
                )}
              </div>

              <div className="w-full flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={joinUrl}
                    aria-label="Enlace para alumnos"
                    className={`flex-1 min-w-0 min-h-[40px] rounded-lg border px-3 text-xs font-mono ${
                      projector
                        ? 'bg-slate-800 border-slate-600 text-slate-200'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copiado' : 'Copiar'}
                  </button>
                </div>

                {lanIps.length > 1 && (
                  <select
                    aria-label="Seleccionar IP de red local"
                    value={selectedIp}
                    onChange={(e) => setSelectedIp(e.target.value)}
                    className={`w-full min-h-[38px] rounded-lg border px-2.5 text-xs ${
                      projector
                        ? 'bg-slate-800 border-slate-600 text-white'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    {lanIps.map((ip) => (
                      <option key={ip} value={ip}>
                        Red local: {ip}:{port}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </section>

            <section className={`${cardClass} lg:col-span-7 flex flex-col gap-5`}>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-current/10">
                <div>
                  <p className={`text-xs font-medium ${projector ? 'text-slate-400' : 'text-slate-500'}`}>
                    {roomState.packMeta.subject} · {roomState.packMeta.totalRounds} retos ({roomState.packMeta.roundTypes.map(roundTypeShortLabel).join(' · ')})
                  </p>
                  <h1 className="text-xl font-bold mt-1">{roomState.packMeta.title}</h1>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCloseRoom()}
                  className={`text-xs font-medium cursor-pointer whitespace-nowrap ${
                    projector ? 'text-slate-300 hover:text-white' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Cambiar paquete
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-semibold inline-flex items-center gap-2">
                    <Users className="w-4 h-4" />
                    Equipos conectados ({roomState.teams.length})
                  </h2>
                  <span className={`text-xs tabular-nums ${projector ? 'text-slate-400' : 'text-slate-500'}`}>
                    {formatClockOrden(roomState.timer.durationSec)} por reto
                  </span>
                </div>

                {roomState.teams.length === 0 ? (
                  <p className={`text-sm py-6 text-center rounded-xl border border-dashed ${
                    projector ? 'border-slate-700 text-slate-400' : 'border-slate-200 text-slate-500'
                  }`}>
                    Esperando a que se unan los equipos desde sus dispositivos…
                  </p>
                ) : (
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {roomState.teams.map((team) => (
                      <li
                        key={team.id}
                        className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                          projector
                            ? 'bg-slate-800 border-slate-600 text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-900'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-3 h-3 rounded-sm shrink-0"
                            style={{ backgroundColor: team.color }}
                            aria-hidden="true"
                          />
                          <span className="text-sm font-semibold truncate">{team.nombre}</span>
                        </div>
                        <button
                          type="button"
                          aria-label={`Retirar a ${team.nombre}`}
                          onClick={() =>
                            hostToken &&
                            send({
                              type: 'host:kick',
                              roomCode: roomState.roomCode,
                              hostToken,
                              teamId: team.id,
                            })
                          }
                          className={`p-1.5 rounded-lg cursor-pointer ${
                            projector
                              ? 'text-slate-400 hover:text-rose-300 hover:bg-slate-700'
                              : 'text-slate-400 hover:text-rose-600 hover:bg-white'
                          }`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <button
                type="button"
                disabled={roomState.teams.length === 0}
                onClick={() =>
                  hostToken &&
                  send({
                    type: 'host:start',
                    roomCode: roomState.roomCode,
                    hostToken,
                  })
                }
                className="min-h-[48px] w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-semibold text-base cursor-pointer transition-colors"
              >
                Iniciar sesión ({roomState.teams.length}{' '}
                {roomState.teams.length === 1 ? 'equipo' : 'equipos'})
              </button>
            </section>
          </div>
        )}

        {/* PLAYING / RESOLVING */}
        {roomState &&
          (roomState.phase === 'playing' || roomState.phase === 'resolving') &&
          roomState.currentRound && (
            <div className="flex flex-col gap-5">
              <div className={`${cardClass} flex flex-col lg:flex-row lg:items-center justify-between gap-4`}>
                <div>
                  <p className={`text-xs font-medium ${projector ? 'text-indigo-300' : 'text-indigo-700'}`}>
                    Reto {roomState.currentRoundIdx + 1} de {roomState.packMeta.totalRounds} · {roundTypeLabel(roomState.currentRound.type)} · {roomState.currentRound.subject} · Sala {roomState.roomCode}
                  </p>
                  <h1 className={`font-bold tracking-tight mt-1 ${projector ? 'text-3xl' : 'text-2xl'}`}>
                    {roomState.currentRound.title}
                  </h1>
                  <p className={`mt-1 ${projector ? 'text-base text-slate-300' : 'text-sm text-slate-600'}`}>
                    {roomState.currentRound.prompt}
                  </p>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right tabular-nums">
                    <p className={`text-xs ${projector ? 'text-slate-400' : 'text-slate-500'}`}>Tiempo</p>
                    <p
                      className={`text-3xl font-bold font-mono inline-flex items-center gap-1.5 ${
                        roomState.timer.remainingSec <= 10
                          ? projector
                            ? 'text-rose-300'
                            : 'text-rose-600'
                          : ''
                      }`}
                    >
                      <Timer className="w-5 h-5" />
                      {formatClockOrden(roomState.timer.remainingSec)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Cards Preview for Projector */}
              <section className={cardClass}>
                <h2 className={`text-sm font-semibold mb-3 ${projector ? 'text-slate-300' : 'text-slate-600'}`}>
                  Elementos en pantalla
                </h2>
                {roomState.currentRound.type === 'order' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {roomState.currentRound.items.map((item) => (
                      <div
                        key={item.id}
                        className={`rounded-xl border p-3.5 ${
                          projector
                            ? 'bg-slate-800 border-slate-600 text-white text-base font-medium'
                            : 'bg-slate-50 border-slate-200 text-slate-900 text-sm font-medium'
                        }`}
                      >
                        {item.label}
                      </div>
                    ))}
                  </div>
                )}

                {roomState.currentRound.type === 'classify' && (
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap gap-2 text-xs font-semibold">
                      <span className={projector ? 'text-slate-400' : 'text-slate-500'}>Categorías:</span>
                      <span>
                        {roomState.currentRound.categories.map((c) => c.label).join(' · ')}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {roomState.currentRound.items.map((item) => (
                        <div
                          key={item.id}
                          className={`rounded-xl border p-3.5 ${
                            projector
                              ? 'bg-slate-800 border-slate-600 text-white text-base font-medium'
                              : 'bg-slate-50 border-slate-200 text-slate-900 text-sm font-medium'
                          }`}
                        >
                          {item.label}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {roomState.currentRound.type === 'connect' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <p className={`text-xs font-semibold mb-2 ${projector ? 'text-slate-400' : 'text-slate-500'}`}>
                        {roomState.currentRound.leftLabel || 'Columna A'}
                      </p>
                      <ul className="flex flex-col gap-2">
                        {roomState.currentRound.leftItems.map((item) => (
                          <li
                            key={item.id}
                            className={`rounded-xl border p-3 text-sm font-medium ${
                              projector
                                ? 'bg-slate-800 border-slate-600 text-white'
                                : 'bg-slate-50 border-slate-200 text-slate-900'
                            }`}
                          >
                            {item.label}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className={`text-xs font-semibold mb-2 ${projector ? 'text-slate-400' : 'text-slate-500'}`}>
                        {roomState.currentRound.rightLabel || 'Columna B'}
                      </p>
                      <ul className="flex flex-col gap-2">
                        {roomState.currentRound.rightItems.map((item) => (
                          <li
                            key={item.id}
                            className={`rounded-xl border p-3 text-sm font-medium ${
                              projector
                                ? 'bg-slate-800 border-slate-600 text-white'
                                : 'bg-slate-50 border-slate-200 text-slate-900'
                            }`}
                          >
                            {item.label}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
                {roomState.currentRound.type === 'timeline' && (
                  <TimelinePreview
                    startYear={roomState.currentRound.startYear}
                    endYear={roomState.currentRound.endYear}
                    showDates={roomState.currentRound.showDates}
                    toleranceYears={roomState.currentRound.toleranceYears}
                    items={roomState.currentRound.items}
                    projector={projector}
                  />
                )}
              </section>

              {/* Submission Status & Controls */}
              <div className={`${cardClass} flex flex-col gap-4`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm font-semibold tabular-nums">
                    Respuestas recibidas: {submittedCount} / {roomState.teams.length}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {roomState.currentRound.type === 'timeline' && (
                      <button
                        type="button"
                        onClick={() =>
                          hostToken &&
                          send({
                            type: 'host:toggle_dates',
                            roomCode: roomState.roomCode,
                            hostToken,
                          })
                        }
                        className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                          projector
                            ? 'bg-slate-800 border-slate-600 hover:bg-slate-700 text-white'
                            : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                        }`}
                      >
                        {roomState.currentRound.showDates ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            Ocultar fechas
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            Mostrar fechas
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        hostToken &&
                        send({
                          type: 'host:adjust_timer',
                          roomCode: roomState.roomCode,
                          hostToken,
                          deltaSec: 30,
                        })
                      }
                      aria-label="Añadir 30 segundos"
                      className={`min-h-[40px] inline-flex items-center gap-1 rounded-lg border px-3 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                        projector
                          ? 'bg-slate-800 border-slate-600 hover:bg-slate-700 text-white'
                          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      30 s
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        hostToken &&
                        send({
                          type: 'host:toggle_pause',
                          roomCode: roomState.roomCode,
                          hostToken,
                        })
                      }
                      className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                        projector
                          ? 'bg-slate-800 border-slate-600 hover:bg-slate-700 text-white'
                          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                      }`}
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
                      type="button"
                      onClick={() =>
                        hostToken &&
                        send({
                          type: 'host:advance_now',
                          roomCode: roomState.roomCode,
                          hostToken,
                        })
                      }
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Cerrar reto y ver superposición
                    </button>
                  </div>
                </div>

                <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {roomState.teams.map((team) => (
                    <li
                      key={team.id}
                      className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs font-semibold ${
                        team.submitted
                          ? projector
                            ? 'bg-emerald-950/70 border-emerald-500 text-emerald-100'
                            : 'bg-emerald-50 border-emerald-300 text-emerald-900'
                          : projector
                            ? 'bg-slate-800 border-slate-700 text-slate-300'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      <span className="truncate">{team.nombre}</span>
                      <span className="shrink-0">
                        {team.submitted ? 'Listo' : 'Pensando'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

        {/* DEBRIEF (Class Overlay on Projector) */}
        {roomState && roomState.phase === 'debrief' && roomState.currentDebrief && (
          <div className="flex flex-col gap-5">
            <section className={cardClass}>
              <OrdenOverlayView record={roomState.currentDebrief} projector={projector} />
            </section>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className={`text-sm tabular-nums ${projector ? 'text-slate-300' : 'text-slate-600'}`}>
                Líder provisional:{' '}
                <strong className={projector ? 'text-white' : 'text-slate-900'}>
                  {roomState.ranking[0]?.nombre ?? '—'} ({roomState.ranking[0]?.totalScore ?? 0} pts)
                </strong>
              </p>
              <button
                type="button"
                onClick={() =>
                  hostToken &&
                  send({
                    type: 'host:next_round',
                    roomCode: roomState.roomCode,
                    hostToken,
                  })
                }
                className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-6 text-sm cursor-pointer transition-colors"
              >
                {roomState.currentRoundIdx >= roomState.packMeta.totalRounds - 1
                  ? 'Ver clasificación final'
                  : 'Abrir siguiente reto'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* FINISHED */}
        {roomState && roomState.phase === 'finished' && (
          <div className="flex flex-col gap-6">
            <section className={cardClass}>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-current/10">
                <div>
                  <p className={`text-xs font-medium ${projector ? 'text-indigo-300' : 'text-indigo-700'}`}>
                    Sesión finalizada · {roomState.packMeta.title}
                  </p>
                  <h1 className="text-2xl md:text-3xl font-bold tracking-tight mt-1">
                    Clasificación final
                  </h1>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      hostToken &&
                      send({
                        type: 'host:request_csv',
                        roomCode: roomState.roomCode,
                        hostToken,
                      })
                    }
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    Descargar CSV
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      hostToken &&
                      send({
                        type: 'host:request_report',
                        roomCode: roomState.roomCode,
                        hostToken,
                      })
                    }
                    className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border px-4 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      projector
                        ? 'bg-slate-800 border-slate-600 hover:bg-slate-700 text-white'
                        : 'bg-white border-slate-300 hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <FileText className="w-4 h-4" />
                    Informe TXT
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      hostToken &&
                      send({
                        type: 'host:request_pack_json',
                        roomCode: roomState.roomCode,
                        hostToken,
                      })
                    }
                    className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border px-4 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      projector
                        ? 'bg-slate-800 border-slate-600 hover:bg-slate-700 text-white'
                        : 'bg-white border-slate-300 hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <Download className="w-4 h-4" />
                    Paquete JSON
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto mt-4">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr
                      className={`text-xs font-semibold border-b ${
                        projector ? 'text-slate-300 border-slate-700' : 'text-slate-500 border-slate-200'
                      }`}
                    >
                      <th className="py-2.5 pr-4">#</th>
                      <th className="py-2.5 pr-4">Equipo</th>
                      <th className="py-2.5 px-3 text-right tabular-nums">Puntos</th>
                      <th className="py-2.5 px-3 text-right tabular-nums">Media</th>
                      <th className="py-2.5 pl-3 text-right tabular-nums">Perfectas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roomState.ranking.map((team, idx) => (
                      <tr
                        key={team.id}
                        className={`border-b ${
                          projector ? 'border-slate-700/70' : 'border-slate-100'
                        }`}
                      >
                        <td className="py-3 pr-4 font-bold tabular-nums">{idx + 1}</td>
                        <td className="py-3 pr-4 font-semibold">{team.nombre}</td>
                        <td className="py-3 px-3 text-right font-bold tabular-nums">
                          {team.totalScore}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">{team.avgScore} %</td>
                        <td className="py-3 pl-3 text-right tabular-nums">
                          {team.perfectRounds} / {roomState.roundHistory.length}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-6 flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleCloseRoom()}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-5 text-sm cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Nueva sala
                </button>
              </div>
            </section>

            {roomState.roundHistory.map((h) => (
              <section key={h.roundId} className={cardClass}>
                <OrdenOverlayView record={h} projector={projector} />
              </section>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
