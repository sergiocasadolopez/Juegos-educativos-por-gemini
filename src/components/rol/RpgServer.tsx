import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ProjectorToggleButton } from '../ProjectorMode';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  Flag,
  FolderOpen,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Shield,
  Users,
  UserX,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { CLASS_DEFINITIONS } from '../../rol/classes';
import type {
  RpgServerToClientMessage,
  RpgTeacherStateDTO,
  VoteMode,
} from '../../rol/protocol';
import { useRpgSocket } from '../../rol/rpgSocket';
import {
  buildCumulativeHistoryCsv,
  buildResultsJson,
  buildScoresCsv,
  buildScoresFilename,
  loadSavedSessions,
  saveSessionToHistory,
  type SessionResultSnapshot,
} from '../../rol/scoring';
import {
  computeGridLayout,
  getGridCoordinateLabel,
  getPageDisplayLabel,
} from '../../rol/storyFormat';
import { StoryGridMap } from './StoryGridMap';
import type { MapTeamToken } from './StoryMapCanvas';
import { SoundToggleButton } from './SoundToggleButton';
import { SessionTimerBadge } from './SessionTimerBadge';
import { TIMER_PRESET_MINUTES } from '../../rol/sessionExtras';
import { playRpgSound } from '../../rol/soundEngine';

interface NetworkInfo {
  lanIps: string[];
  port: number;
}

function downloadTextFile(
  filename: string,
  content: string,
  mime = 'text/plain;charset=utf-8',
): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function bindRpgHostCookie(roomCode: string, hostToken: string): Promise<void> {
  try {
    await fetch('/api/rpg/session/bind-host', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ roomCode, hostToken }),
    });
  } catch {
    // Active WebSocket remains usable
  }
}

async function clearRpgHostCookie(): Promise<void> {
  try {
    await fetch('/api/rpg/session/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ role: 'host' }),
    });
  } catch {
    // Ignore transient network errors
  }
}

export function RpgServer({ onBack }: { onBack: () => void }) {
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [hostToken, setHostToken] = useState<string | null>(null);
  const [state, setState] = useState<RpgTeacherStateDTO | null>(null);
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [compactLabels, setCompactLabels] = useState(true);
  const [showSecretRoles, setShowSecretRoles] = useState(false);
  const [confirmEarlyFinish, setConfirmEarlyFinish] = useState(false);
  const [uploadingStory, setUploadingStory] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [notice, setNotice] = useState<{
    tone: 'error' | 'info' | 'success';
    text: string;
  } | null>(null);

  const [networkInfo, setNetworkInfo] = useState<NetworkInfo>({ lanIps: [], port: 3000 });
  const [selectedLanIp, setSelectedLanIp] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const [savedSessions, setSavedSessions] = useState<SessionResultSnapshot[]>(() =>
    loadSavedSessions(),
  );
  const [autoDownloadedSessionId, setAutoDownloadedSessionId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const downloadedIdsRef = useRef<Set<string>>(new Set());
  const sendRef = useRef<
    ((msg: import('../../rol/protocol').RpgClientToServerMessage) => boolean) | null
  >(null);
  const initRequestedRef = useRef(false);
  const prevStudentsCountRef = useRef(0);
  const prevPhaseRef = useRef<string>('');
  const prevFeedIdRef = useRef<string | null>(null);

  // Subtle teacher audio cues on joins, alerts, pauses, and completion
  useEffect(() => {
    if (!state) return;
    if (
      state.phase === 'lobby' &&
      prevPhaseRef.current === 'lobby' &&
      state.students.length > prevStudentsCountRef.current
    ) {
      playRpgSound('teacher_join');
    }
    prevStudentsCountRef.current = state.students.length;

    if (prevPhaseRef.current && prevPhaseRef.current !== state.phase) {
      if (state.phase === 'playing' && prevPhaseRef.current === 'lobby') {
        playRpgSound('teacher_start');
      } else if (state.phase === 'paused' || (state.phase === 'playing' && prevPhaseRef.current === 'paused')) {
        playRpgSound('teacher_pause');
      } else if (state.phase === 'finished') {
        playRpgSound('teacher_finish');
      }
    }
    prevPhaseRef.current = state.phase;

    const latest = state.feed[state.feed.length - 1];
    if (latest && latest.id !== prevFeedIdRef.current) {
      if (prevFeedIdRef.current !== null && state.phase === 'playing') {
        if (latest.tone === 'danger') {
          playRpgSound('teacher_alert');
        } else if (latest.tone === 'good' && latest.text.toLowerCase().includes('superó')) {
          playRpgSound('challenge_pass');
        }
      }
      prevFeedIdRef.current = latest.id;
    }
  }, [state]);

  // When all teams finish, save results to localStorage history and auto-download CSV once
  useEffect(() => {
    const snap = state?.resultSnapshot;
    if (state?.phase !== 'finished' || !snap) return;
    if (downloadedIdsRef.current.has(snap.sessionId)) return;
    downloadedIdsRef.current.add(snap.sessionId);
    const updated = saveSessionToHistory(snap);
    setSavedSessions(updated);
    const filename = buildScoresFilename(snap.storyTitle, snap.roomCode, 'csv');
    downloadTextFile(filename, buildScoresCsv(snap), 'text/csv;charset=utf-8');
    setAutoDownloadedSessionId(snap.sessionId);
    setNotice({
      tone: 'success',
      text: `¡Partida finalizada! Resultados descargados automáticamente (${filename}).`,
    });
  }, [state?.phase, state?.resultSnapshot]);

  useEffect(() => {
    let active = true;
    fetch('/api/network-info', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: NetworkInfo | null) => {
        if (!active || !data) return;
        setNetworkInfo(data);
        if (data.lanIps.length > 0) setSelectedLanIp(data.lanIps[0]);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const joinUrl = useMemo(() => {
    if (!roomCode) return '';
    const host = window.location.hostname;
    const isLocal = host === 'localhost' || host === '127.0.0.1';
    const base =
      isLocal && selectedLanIp
        ? `http://${selectedLanIp}:${networkInfo.port}`
        : window.location.origin;
    return `${base}/?modo=rol-cliente&sala=${encodeURIComponent(roomCode)}`;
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

  const handleMessage = useCallback((msg: RpgServerToClientMessage) => {
    switch (msg.type) {
      case 'rpg_host:no_session':
        sendRef.current?.({ type: 'rpg_host:create', voteMode: 'majority' });
        break;
      case 'rpg_host:created':
        setRoomCode(msg.roomCode);
        setHostToken(msg.hostToken);
        setState(msg.state);
        if (msg.resumed) {
          setNotice({
            tone: 'info',
            text: `Sala ${msg.roomCode} recuperada tras recargar.`,
          });
        }
        void bindRpgHostCookie(msg.roomCode, msg.hostToken);
        break;
      case 'rpg_host:state':
        setState(msg.state);
        break;
      case 'rpg_host:report':
        downloadTextFile(msg.filename, msg.content);
        setNotice({ tone: 'success', text: `Informe "${msg.filename}" descargado.` });
        break;
      case 'rpg_error':
        setNotice({ tone: 'error', text: msg.message });
        break;
    }
  }, []);

  const handleReconnect = useCallback(() => {
    sendRef.current?.({ type: 'rpg_host:auto_resume' });
  }, []);

  const { connected, send } = useRpgSocket(handleMessage, handleReconnect);
  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  useEffect(() => {
    if (connected && !initRequestedRef.current) {
      initRequestedRef.current = true;
      send({ type: 'rpg_host:auto_resume' });
    }
  }, [connected, send]);

  const handleUploadStoryFile = async (file: File) => {
    if (!roomCode || !hostToken) return;
    setUploadingStory(true);
    setNotice(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch(`/api/rpg/rooms/${encodeURIComponent(roomCode)}/story`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-host-token': hostToken,
        },
        credentials: 'same-origin',
        body: JSON.stringify({ storyFile: parsed }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; story?: RpgTeacherStateDTO['story'] };
      if (!res.ok) {
        throw new Error(data.error ?? 'No se pudo cargar la historia en el servidor.');
      }
      setNotice({
        tone: 'success',
        text: `Historia "${data.story?.title ?? ''}" cargada correctamente (${data.story?.pageCount ?? 0} salas).`,
      });
    } catch (err) {
      setNotice({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'El archivo seleccionado no es una historia JSON válida.',
      });
    } finally {
      setUploadingStory(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void handleUploadStoryFile(file);
  };

  const handleNewRoom = async () => {
    await clearRpgHostCookie();
    setRoomCode(null);
    setHostToken(null);
    setState(null);
    setSelectedPageId(null);
    setNotice(null);
    send({ type: 'rpg_host:create', voteMode: 'majority' });
  };

  const handleCopyUrl = async () => {
    if (!joinUrl) return;
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Clipboard blocked in some iframe contexts
    }
  };

  const mapTeams: MapTeamToken[] = useMemo(() => {
    if (!state) return [];
    return state.teams.map((t) => ({
      id: t.id,
      name: t.name,
      color: t.color,
      currentPageId: t.currentPageId,
      status: t.status,
    }));
  }, [state]);

  const storyGrid = useMemo(
    () => (state?.story ? computeGridLayout(state.story.data) : null),
    [state?.story],
  );

  const selectedPage = useMemo(() => {
    if (!state?.story || !selectedPageId) return null;
    return state.story.data.pages.find((p) => p.id === selectedPageId) ?? null;
  }, [state?.story, selectedPageId]);

  const fileInputEl = (
    <input
      ref={fileInputRef}
      type="file"
      accept=".json,application/json"
      onChange={handleFileInputChange}
      className="hidden"
    />
  );

  // Loading state before room creation
  if (!state || !roomCode || !hostToken) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
        <header className="bg-white border-b border-[#E2E8F0] px-4 md:px-6 h-16 flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] px-3 inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#0F172A] rounded-lg cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Menú
          </button>
          <span className="text-sm font-bold text-[#0F172A]">Aventura de Rol · Profesor</span>
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline text-xs text-[#64748B]">Conectando…</span>
            <ProjectorToggleButton compactLabel />
          </div>
        </header>
        <div className="flex-1 flex items-center justify-center p-6 text-sm text-[#475569]">
          <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
          Abriendo sala en el servidor…
        </div>
      </div>
    );
  }

  // LOBBY PHASE
  if (state.phase === 'lobby') {
    const canStart = Boolean(state.story) && state.students.length > 0;
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
        {fileInputEl}
        <header className="bg-white border-b border-[#E2E8F0] px-4 md:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[40px] px-3 inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              Menú
            </button>
            <h1 className="text-base font-bold text-[#0F172A] whitespace-nowrap">
              Aventura de Rol · Sala {roomCode}
            </h1>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 whitespace-nowrap ${
                connected ? 'text-[#059669]' : 'text-[#DC2626]'
              }`}
            >
              {connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {connected ? 'Servidor activo' : 'Sin conexión'}
            </span>
            <ProjectorToggleButton />
            <SoundToggleButton />
            <button
              type="button"
              onClick={() => void handleNewRoom()}
              className="min-h-[34px] px-3 border border-[#CBD5E1] rounded-lg bg-white hover:bg-[#F8FAFC] text-[#334155] font-medium cursor-pointer whitespace-nowrap"
            >
              Nueva sala
            </button>
            {savedSessions.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    `historial_rol_${new Date().toISOString().slice(0, 10)}.csv`,
                    buildCumulativeHistoryCsv(savedSessions),
                    'text/csv;charset=utf-8',
                  )
                }
                className="min-h-[34px] px-3 inline-flex items-center gap-1.5 border border-[#CBD5E1] rounded-lg bg-white hover:bg-[#F8FAFC] text-[#334155] font-medium cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Historial ({savedSessions.length})
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 md:px-6 py-8 space-y-6">
          {notice && (
            <div
              className={`p-3 rounded-xl text-sm border flex items-center justify-between gap-3 ${
                notice.tone === 'error'
                  ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                  : notice.tone === 'success'
                    ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
                    : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E40AF]'
              }`}
            >
              <span>{notice.text}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-xs font-semibold underline cursor-pointer shrink-0"
              >
                Cerrar
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Column 1: Story Loader + QR Access */}
            <div className="lg:col-span-5 space-y-6">
              <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-[#0F172A]">
                      1. Historia de la sesión
                    </h2>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Carga un archivo .json con las salas y bifurcaciones.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={uploadingStory}
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[38px] px-3.5 inline-flex items-center gap-1.5 bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-xs font-semibold rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    {uploadingStory
                      ? 'Cargando…'
                      : state.story
                        ? 'Cambiar'
                        : 'Cargar .json'}
                  </button>
                </div>

                {state.story ? (
                  <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] space-y-1.5">
                    <div className="text-sm font-bold text-[#0F172A]">
                      {state.story.title}
                    </div>
                    {state.story.author && (
                      <div className="text-xs text-[#64748B]">
                        Autor: {state.story.author}
                      </div>
                    )}
                    <div className="text-xs font-mono tabular-nums text-[#92400E] pt-1">
                      {state.story.pageCount} salas · {state.story.endingCount} final
                      {state.story.endingCount === 1 ? '' : 'es'} · {state.story.trapCount} punto
                      {state.story.trapCount === 1 ? '' : 's'} de peligro
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-7 px-4 border-2 border-dashed border-[#CBD5E1] hover:border-[#B45309] rounded-xl text-center text-sm text-[#475569] cursor-pointer transition-colors"
                  >
                    Haz clic aquí para seleccionar un archivo de historia (.json)
                  </button>
                )}
              </section>

              <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 space-y-4">
                <h2 className="text-base font-bold text-[#0F172A]">
                  2. Conexión de alumnos
                </h2>
                <div className="flex flex-col sm:flex-row items-center gap-5">
                  {qrDataUrl && (
                    <img
                      src={qrDataUrl}
                      alt={`Código QR para unirse a la sala ${roomCode}`}
                      className="w-36 h-36 border border-[#E2E8F0] rounded-xl p-1 bg-white shrink-0"
                    />
                  )}
                  <div className="flex-1 min-w-0 space-y-2.5 w-full text-center sm:text-left">
                    <div>
                      <div className="text-xs text-[#64748B]">Código de sala</div>
                      <div
                        data-testid="rpg-room-code"
                        className="text-4xl font-bold font-mono tracking-widest text-[#0F172A] tabular-nums"
                      >
                        {roomCode}
                      </div>
                    </div>
                    {networkInfo.lanIps.length > 1 && (
                      <select
                        aria-label="Dirección de red local"
                        value={selectedLanIp}
                        onChange={(e) => setSelectedLanIp(e.target.value)}
                        className="w-full border border-[#CBD5E1] rounded-lg px-2 py-1 text-xs font-mono bg-white"
                      >
                        {networkInfo.lanIps.map((ip) => (
                          <option key={ip} value={ip}>
                            {ip}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={handleCopyUrl}
                      className="min-h-[38px] w-full sm:w-auto px-3.5 inline-flex items-center justify-center gap-1.5 border border-[#CBD5E1] rounded-xl text-xs font-medium text-[#334155] hover:bg-[#F8FAFC] cursor-pointer"
                    >
                      {copiedLink ? (
                        <Check className="w-3.5 h-3.5 text-[#059669]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedLink ? 'Enlace copiado' : 'Copiar enlace de alumno'}
                    </button>
                  </div>
                </div>
                <p className="text-[11px] font-mono text-[#64748B] break-all">
                  {joinUrl}
                </p>
              </section>
            </div>

            {/* Column 2: Lobby Students & Start Controls */}
            <section className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-2xl p-6 flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#0F172A] inline-flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#B45309]" />
                    Alumnos conectados ({state.students.length})
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Al iniciar, se formarán equipos aleatorios de 3 respetando el orden de preferencia.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="text-xs text-[#475569] inline-flex items-center gap-1.5">
                    Tiempo:
                    <select
                      aria-label="Duración global de la partida"
                      value={
                        state.timer.durationSeconds
                          ? Math.round(state.timer.durationSeconds / 60)
                          : 0
                      }
                      onChange={(e) =>
                        send({
                          type: 'rpg_host:set_timer',
                          roomCode,
                          hostToken,
                          durationMinutes: Number(e.target.value),
                        })
                      }
                      className="border border-[#CBD5E1] rounded-lg px-2 py-1.5 text-xs bg-white text-[#0F172A]"
                    >
                      {TIMER_PRESET_MINUTES.map((m) => (
                        <option key={m} value={m}>
                          {m === 0 ? 'Sin límite' : `${m} min`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs text-[#475569] inline-flex items-center gap-1.5">
                    Decisiones:
                    <select
                      aria-label="Regla de votación del equipo"
                      value={state.voteMode}
                      onChange={(e) =>
                        send({
                          type: 'rpg_host:set_vote_mode',
                          roomCode,
                          hostToken,
                          voteMode: e.target.value as VoteMode,
                        })
                      }
                      className="border border-[#CBD5E1] rounded-lg px-2.5 py-1.5 text-xs bg-white text-[#0F172A]"
                    >
                      <option value="majority">Mayoría del equipo</option>
                      <option value="any">Un integrante confirma</option>
                    </select>
                  </label>
                </div>
              </div>

              {state.students.length === 0 ? (
                <div className="py-12 text-center border border-dashed border-[#E2E8F0] rounded-xl text-sm text-[#64748B]">
                  Esperando a que los alumnos se conecten con el código{' '}
                  <span className="font-mono font-bold text-[#0F172A]">{roomCode}</span>…
                </div>
              ) : (
                <ul className="divide-y divide-[#E2E8F0] max-h-[360px] overflow-y-auto border border-[#E2E8F0] rounded-xl">
                  {state.students.map((s) => (
                    <li
                      key={s.id}
                      className="px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#0F172A] truncate">
                          {s.name}
                          {!s.connected && (
                            <span className="ml-2 text-xs font-normal text-[#DC2626]">
                              (desconectado)
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#64748B] mt-0.5">
                          Orden:{' '}
                          {s.preferences
                            .map((p, idx) => `${idx + 1}. ${CLASS_DEFINITIONS[p].name}`)
                            .join(' · ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          send({
                            type: 'rpg_host:kick_student',
                            roomCode,
                            hostToken,
                            studentId: s.id,
                          })
                        }
                        aria-label={`Retirar a ${s.name}`}
                        className="p-2 text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg cursor-pointer"
                      >
                        <UserX className="w-4 h-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0]">
                <span className="text-xs text-[#64748B]">
                  {!state.story
                    ? 'Carga primero un archivo de historia para poder iniciar.'
                    : state.students.length === 0
                      ? 'Necesitas al menos 1 alumno conectado.'
                      : `Listo para formar ${Math.max(1, Math.floor(state.students.length / 3))} equipo${Math.max(1, Math.floor(state.students.length / 3)) === 1 ? '' : 's'}.`}
                </span>
                <button
                  type="button"
                  disabled={!canStart}
                  onClick={() =>
                    send({ type: 'rpg_host:start', roomCode, hostToken })
                  }
                  className="min-h-[46px] px-6 inline-flex items-center justify-center gap-2 bg-[#059669] hover:bg-[#047857] disabled:bg-[#94A3B8] disabled:cursor-not-allowed text-white font-semibold rounded-xl text-sm cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Play className="w-4 h-4" />
                  Iniciar partida
                </button>
              </div>
            </section>
          </div>
        </main>
      </div>
    );
  }

  // PLAYING / PAUSED / FINISHED LIVE MAP VIEW
  const storyData = state.story?.data ?? null;
  const sortedTeams = [...state.teams].sort((a, b) => {
    const score = (s: typeof a.status) => (s === 'ended' ? 2 : s === 'playing' ? 1 : 0);
    if (score(a.status) !== score(b.status)) return score(b.status) - score(a.status);
    if (b.visitedPageIds.length !== a.visitedPageIds.length) {
      return b.visitedPageIds.length - a.visitedPageIds.length;
    }
    return b.hp - a.hp;
  });

  return (
    <div className="h-screen bg-[#F8FAFC] flex flex-col overflow-hidden">
      {/* Top Bar */}
      <header className="bg-white border-b border-[#E2E8F0] px-4 h-16 shrink-0 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[38px] px-2.5 inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Menú</span>
          </button>
          <div className="min-w-0">
            <h1 className="text-sm md:text-base font-bold text-[#0F172A] truncate">
              {state.story?.title ?? 'Aventura de Rol'}
            </h1>
            <p className="text-[11px] text-[#64748B] font-mono tabular-nums truncate">
              Sala {roomCode} · {state.teams.length} equipo{state.teams.length === 1 ? '' : 's'} ·{' '}
              {state.phase === 'paused'
                ? 'En pausa'
                : state.phase === 'finished'
                  ? 'Finalizada'
                  : 'En curso'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <SessionTimerBadge timer={state.timer} compact />
          {state.phase !== 'finished' && state.timer.durationSeconds !== null && (
            <button
              type="button"
              onClick={() =>
                send({
                  type: 'rpg_host:add_time',
                  roomCode,
                  hostToken,
                  extraSeconds: 120,
                })
              }
              title="Añadir 2 minutos al temporizador global"
              className="min-h-[36px] px-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] hover:bg-[#FEF3C7] text-[11px] font-mono font-semibold text-[#92400E] cursor-pointer whitespace-nowrap"
            >
              +2m
            </button>
          )}
          <SoundToggleButton compact />
          <button
            type="button"
            onClick={() => setCompactLabels((v) => !v)}
            className="min-h-[36px] px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#334155] cursor-pointer whitespace-nowrap"
          >
            {compactLabels ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span className="hidden md:inline">
              {compactLabels ? 'Revelar mapa (solo profe)' : 'Ocultar mapa (proyector)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowSecretRoles((v) => !v)}
            className={`min-h-[36px] px-2.5 inline-flex items-center gap-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
              showSecretRoles
                ? 'bg-[#FFF7ED] border-[#FDBA74] text-[#9A3412]'
                : 'bg-white border-[#CBD5E1] text-[#334155] hover:bg-[#F8FAFC]'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">
              {showSecretRoles ? 'Ocultar roles secretos' : 'Ver roles (solo profe)'}
            </span>
          </button>

          {state.phase !== 'finished' && (
            <>
              <button
                type="button"
                onClick={() =>
                  send({ type: 'rpg_host:toggle_pause', roomCode, hostToken })
                }
                className="min-h-[36px] px-3 inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                {state.phase === 'paused' ? (
                  <>
                    <Play className="w-3.5 h-3.5" /> Reanudar
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5" /> Pausar
                  </>
                )}
              </button>
              {confirmEarlyFinish ? (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmEarlyFinish(false);
                      send({ type: 'rpg_host:force_finish', roomCode, hostToken });
                    }}
                    className="min-h-[36px] px-2.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Confirmar cierre
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmEarlyFinish(false)}
                    className="min-h-[36px] px-2 rounded-lg border border-[#CBD5E1] bg-white text-xs font-medium text-[#475569] cursor-pointer whitespace-nowrap"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmEarlyFinish(true)}
                  className="min-h-[36px] px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-[#B91C1C] text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Finalizar</span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() =>
              send({ type: 'rpg_host:request_report', roomCode, hostToken })
            }
            aria-label="Descargar informe TXT"
            className="min-h-[36px] px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#334155] cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Informe</span>
          </button>

          <ProjectorToggleButton />
          <button
            type="button"
            onClick={() =>
              send({ type: 'rpg_host:reset_lobby', roomCode, hostToken })
            }
            aria-label="Volver a la sala de espera"
            className="min-h-[36px] px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#334155] cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {notice && (
        <div
          className={`px-4 py-1.5 text-xs flex items-center justify-between border-b shrink-0 ${
            notice.tone === 'error'
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
              : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="underline font-medium cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Main Split: Live Map + Right Sidebar */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* Live Room Map (Grid, hidden by default on projector) */}
        <div className="flex-1 relative min-h-[340px] lg:min-h-0 border-b lg:border-b-0 lg:border-r border-[#E2E8F0]">
          {storyData ? (
            <StoryGridMap
              story={storyData}
              selectedPageId={selectedPageId}
              onSelectPage={setSelectedPageId}
              teams={mapTeams}
              hiddenMode={compactLabels}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-sm text-[#64748B]">
              Mapa no disponible.
            </div>
          )}

          {state.phase === 'finished' && state.resultSnapshot && (
            <div className="absolute inset-4 z-20 flex items-start justify-center overflow-y-auto pointer-events-none">
              <div className="pointer-events-auto w-full max-w-3xl bg-white/98 backdrop-blur border border-[#CBD5E1] rounded-2xl shadow-lg p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-[#0F172A]">
                      Resultados y puntuaciones por alumno
                    </h2>
                    <p className="text-xs text-[#475569] mt-0.5">
                      {autoDownloadedSessionId === state.resultSnapshot.sessionId
                        ? 'El archivo CSV se ha descargado automáticamente y guardado en el registro del navegador.'
                        : 'Todos los equipos han terminado la exploración.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        downloadTextFile(
                          buildScoresFilename(
                            state.resultSnapshot!.storyTitle,
                            state.resultSnapshot!.roomCode,
                            'csv',
                          ),
                          buildScoresCsv(state.resultSnapshot!),
                          'text/csv;charset=utf-8',
                        )
                      }
                      className="min-h-[34px] px-3 inline-flex items-center gap-1.5 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" /> CSV (Excel)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadTextFile(
                          buildScoresFilename(
                            state.resultSnapshot!.storyTitle,
                            state.resultSnapshot!.roomCode,
                            'json',
                          ),
                          buildResultsJson(state.resultSnapshot!),
                          'application/json;charset=utf-8',
                        )
                      }
                      className="min-h-[34px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#334155] cursor-pointer whitespace-nowrap"
                    >
                      JSON
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        send({ type: 'rpg_host:request_report', roomCode, hostToken })
                      }
                      className="min-h-[34px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#334155] cursor-pointer whitespace-nowrap"
                    >
                      Informe TXT
                    </button>
                    {savedSessions.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(
                            `historial_rol_${new Date().toISOString().slice(0, 10)}.csv`,
                            buildCumulativeHistoryCsv(savedSessions),
                            'text/csv;charset=utf-8',
                          )
                        }
                        className="min-h-[34px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#334155] cursor-pointer whitespace-nowrap"
                      >
                        Historial ({savedSessions.length})
                      </button>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto border border-[#E2E8F0] rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                      <tr>
                        <th className="py-2 px-3 font-semibold">#</th>
                        <th className="py-2 px-3 font-semibold">Alumno</th>
                        <th className="py-2 px-3 font-semibold">Equipo</th>
                        <th className="py-2 px-3 font-semibold">Clase</th>
                        <th className="py-2 px-3 font-semibold">Desenlace</th>
                        <th className="py-2 px-2 font-semibold text-right">Pruebas</th>
                        <th className="py-2 px-2 font-semibold text-right">Silencio</th>
                        <th className="py-2 px-3 font-semibold text-right">PV</th>
                        <th className="py-2 px-3 font-semibold text-right">Puntos</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {state.resultSnapshot.students.map((st, i) => (
                        <tr key={st.studentId} className="hover:bg-[#F8FAFC]">
                          <td className="py-2 px-3 font-mono tabular-nums text-[#64748B]">
                            {i + 1}
                          </td>
                          <td className="py-2 px-3 font-semibold text-[#0F172A]">
                            {st.studentName}
                          </td>
                          <td className="py-2 px-3 text-[#475569]">{st.teamName}</td>
                          <td className="py-2 px-3 text-[#475569]">
                            {st.isHiddenRole && !showSecretRoles ? '—' : st.roleLabel}
                          </td>
                          <td
                            className={`py-2 px-3 font-medium ${
                              st.endingType === 'good'
                                ? 'text-[#059669]'
                                : st.endingType === 'bad' || st.endingType === 'defeated'
                                  ? 'text-[#DC2626]'
                                  : 'text-[#475569]'
                            }`}
                          >
                            {st.endingLabel}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-[#475569]">
                            +{st.challengesPassed ?? 0}/-{st.challengesFailed ?? 0}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-[#475569]">
                            +{st.silencePassed ?? 0}/-{st.silenceFailed ?? 0}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-[#475569]">
                            {st.hp}/{st.maxHp}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold tabular-nums text-[#0F172A]">
                            {st.score}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Sidebar: Teams, Room Inspector & Feed */}
        <aside className="w-full lg:w-[390px] xl:w-[420px] shrink-0 bg-white flex flex-col min-h-0 overflow-hidden">
          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {/* Teams */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#0F172A]">
                  Equipos en tiempo real ({sortedTeams.length})
                </h2>
                {showSecretRoles && state.rogueCount > 0 && (
                  <span className="text-[11px] font-medium text-[#9A3412]">
                    {state.rogueCount} rol{state.rogueCount === 1 ? '' : 'es'} oculto{state.rogueCount === 1 ? '' : 's'}
                  </span>
                )}
              </div>

              <div className="space-y-2.5">
                {sortedTeams.map((team, idx) => {
                  const pct = Math.max(0, Math.min(100, (team.hp / Math.max(1, team.maxHp)) * 100));
                  const statusLabel =
                    team.status === 'ended'
                      ? 'Final alcanzado'
                      : team.status === 'defeated'
                        ? 'Derrotado'
                        : 'En curso';
                  return (
                    <div
                      key={team.id}
                      className="p-3.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-6 h-6 rounded-full text-white text-[10px] font-mono font-bold flex items-center justify-center shrink-0"
                            style={{ backgroundColor: team.color }}
                          >
                            E{idx + 1}
                          </span>
                          <span className="text-sm font-bold text-[#0F172A] truncate">
                            {team.name}
                          </span>
                        </div>
                        <span
                          className={`text-[11px] font-semibold shrink-0 ${
                            team.status === 'ended'
                              ? 'text-[#059669]'
                              : team.status === 'defeated'
                                ? 'text-[#DC2626]'
                                : 'text-[#475569]'
                          }`}
                        >
                          {statusLabel}
                        </span>
                      </div>

                      <div className="text-xs text-[#334155]">
                        Casilla actual:{' '}
                        <button
                          type="button"
                          onClick={() => setSelectedPageId(team.currentPageId)}
                          className="font-semibold text-[#B45309] hover:underline cursor-pointer"
                        >
                          {compactLabels
                            ? `Casilla ${getGridCoordinateLabel(storyGrid?.positions[team.currentPageId])}`
                            : `${getGridCoordinateLabel(storyGrid?.positions[team.currentPageId])} · ${team.currentPageLabel}`}
                        </button>
                      </div>

                      {/* HP Bar */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#475569]">
                          <span>
                            Salud: {team.hp}/{team.maxHp} PV
                            {team.shieldActive ? ' · Escudo activo' : ''}
                          </span>
                          <span>{team.visitedPageIds.length} salas</span>
                        </div>
                        <div className="h-1.5 w-full bg-[#E2E8F0] rounded-full overflow-hidden">
                          <div
                            className="h-full transition-all duration-300"
                            style={{
                              width: `${pct}%`,
                              backgroundColor:
                                pct > 50 ? '#059669' : pct > 25 ? '#D97706' : '#DC2626',
                            }}
                          />
                        </div>
                      </div>

                      {/* Members + silence penalty attack button per student */}
                      <div className="space-y-1.5 pt-1 border-t border-[#E2E8F0]">
                        <div className="text-[10px] font-semibold text-[#64748B]">
                          Integrantes (sanción por hablar · prueba rápida):
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {team.members.map((m) => {
                            const hideRole = m.isHiddenRole && !showSecretRoles;
                            const label = hideRole
                              ? m.name
                              : `${m.name} (${CLASS_DEFINITIONS[m.roleClass].name}${m.isHiddenRole ? ' · oculto' : ''})`;
                            const activePenalty = Boolean(m.activeSilenceTitle);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                disabled={
                                  state.phase !== 'playing' ||
                                  team.status !== 'playing' ||
                                  activePenalty
                                }
                                onClick={() => {
                                  playRpgSound('teacher_alert');
                                  send({
                                    type: 'rpg_host:silence_attack',
                                    roomCode,
                                    hostToken,
                                    teamId: team.id,
                                    studentId: m.id,
                                  });
                                }}
                                aria-label={`Atacar por hablar a ${m.name}`}
                                title={
                                  activePenalty
                                    ? `Prueba activa: ${m.activeSilenceTitle}`
                                    : 'Enviar minijuego rápido por hablar en voz alta (-10 PV si falla)'
                                }
                                className={`min-h-[26px] px-2 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 transition-colors ${
                                  activePenalty
                                    ? 'bg-[#FEF2F2] border-[#FCA5A5] text-[#DC2626] cursor-default'
                                    : state.phase !== 'playing' || team.status !== 'playing'
                                      ? 'bg-[#F1F5F9] border-[#E2E8F0] text-[#94A3B8] cursor-not-allowed'
                                      : `bg-white border-[#FECACA] hover:bg-[#FEF2F2] text-[#B91C1C] cursor-pointer ${m.connected ? '' : 'opacity-60'}`
                                }`}
                              >
                                <VolumeX className="w-3 h-3 shrink-0" />
                                <span>{label}</span>
                                {activePenalty ? ' (en prueba)' : ''}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Teacher quick override controls */}
                      {storyData && (
                        <div className="flex items-center gap-1.5 pt-1">
                          <select
                            aria-label={`Mover ${team.name} a otra sala`}
                            value={team.currentPageId}
                            onChange={(e) =>
                              send({
                                type: 'rpg_host:move_team',
                                roomCode,
                                hostToken,
                                teamId: team.id,
                                pageId: e.target.value,
                              })
                            }
                            className="flex-1 min-w-0 border border-[#CBD5E1] rounded-lg px-2 py-1 text-[11px] bg-white text-[#334155]"
                          >
                            {storyData.pages.map((p, pi) => (
                              <option key={p.id} value={p.id}>
                                {getGridCoordinateLabel(storyGrid?.positions[p.id])}
                                {compactLabels ? '' : ` · ${getPageDisplayLabel(p, pi)}`}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              send({
                                type: 'rpg_host:adjust_hp',
                                roomCode,
                                hostToken,
                                teamId: team.id,
                                delta: -10,
                              })
                            }
                            className="px-2 py-1 border border-[#FECACA] text-[#B91C1C] bg-white hover:bg-[#FEF2F2] rounded-lg text-[11px] font-mono cursor-pointer"
                          >
                            -10
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              send({
                                type: 'rpg_host:adjust_hp',
                                roomCode,
                                hostToken,
                                teamId: team.id,
                                delta: 10,
                              })
                            }
                            className="px-2 py-1 border border-[#BBF7D0] text-[#15803D] bg-white hover:bg-[#F0FDF4] rounded-lg text-[11px] font-mono cursor-pointer"
                          >
                            +10
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Selected Room Preview (only when teacher reveals map to avoid spoiling projector) */}
            {selectedPage && !compactLabels && (
              <section className="pt-4 border-t border-[#E2E8F0] space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-[#0F172A]">
                    Vista rápida de sala
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSelectedPageId(null)}
                    className="text-[11px] text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                  >
                    Cerrar
                  </button>
                </div>
                <div className="p-3 rounded-xl border border-[#E2E8F0] bg-white space-y-2">
                  <div className="text-sm font-bold text-[#0F172A]">
                    {getPageDisplayLabel(selectedPage)}
                  </div>
                  {selectedPage.hasPicture && (
                    <img
                      src={`/api/rpg/rooms/${encodeURIComponent(roomCode)}/image/${encodeURIComponent(selectedPage.id)}`}
                      alt={getPageDisplayLabel(selectedPage)}
                      referrerPolicy="no-referrer"
                      className="w-full h-32 object-cover rounded-lg bg-[#F1F5F9]"
                    />
                  )}
                  <p className="text-xs text-[#475569] leading-relaxed max-h-28 overflow-y-auto whitespace-pre-line">
                    {selectedPage.text || '(Sin texto narrativo)'}
                  </p>
                </div>
              </section>
            )}

            {/* Activity Feed */}
            <section className="pt-4 border-t border-[#E2E8F0] space-y-2">
              <h3 className="text-xs font-bold text-[#0F172A]">Actividad reciente</h3>
              {state.feed.length === 0 ? (
                <p className="text-xs text-[#64748B]">Aún no hay movimientos registrados.</p>
              ) : (
                <ul className="space-y-1.5 max-h-48 overflow-y-auto">
                  {[...state.feed].reverse().slice(0, 20).map((item) => (
                    <li
                      key={item.id}
                      className="text-[11px] text-[#334155] leading-snug border-b border-[#F1F5F9] pb-1.5"
                    >
                      {item.teamName && (
                        <span
                          className="font-semibold mr-1"
                          style={{ color: item.teamColor ?? '#0F172A' }}
                        >
                          [{item.teamName}]
                        </span>
                      )}
                      {item.text}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </aside>
      </div>
    </div>
  );
}
