import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Fish,
  Lock,
  Minus,
  Plus,
  RefreshCw,
  Send,
} from 'lucide-react';
import * as config from '../../pesca/config';
import {
  fmtEurPesca,
  fmtIntPesca,
  fmtSignedEurPesca,
  formatClock,
  getEcosystemStatusLabel,
} from '../../pesca/pescaLogic';
import { usePescaSocket } from '../../pesca/pescaSocket';
import { ProjectorToggleButton } from '../ProjectorMode';
import type {
  PescaClientToServerMessage,
  PescaRoomStateDTO,
  PescaServerToClientMessage,
} from '../../pesca/protocol';

function getInitialRoomCodeFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return (params.get('sala') ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

async function bindPescaClientCookie(
  roomCode: string,
  clientToken: string,
): Promise<void> {
  try {
    await fetch('/api/pesca/session/bind-client', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ roomCode, clientToken }),
    });
  } catch {
    // Non-fatal: active WebSocket session still works
  }
}

async function clearPescaClientCookie(): Promise<void> {
  try {
    await fetch('/api/pesca/session/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ role: 'client' }),
    });
  } catch {
    // Ignore transient errors
  }
}

export function FishingClient({ onBack }: { onBack: () => void }) {
  const [roomCodeInput, setRoomCodeInput] = useState(getInitialRoomCodeFromUrl);
  const [teamNameInput, setTeamNameInput] = useState('');
  const [checkingResume, setCheckingResume] = useState(true);

  const [session, setSession] = useState<{
    roomCode: string;
    clientToken: string;
    teamId: string;
    teamName: string;
  } | null>(null);
  const [roomState, setRoomState] = useState<PescaRoomStateDTO | null>(null);

  const [barcosInput, setBarcosInput] = useState('0');
  const [confirmedMsg, setConfirmedMsg] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{
    tipo: 'error' | 'info' | 'success';
    texto: string;
  } | null>(null);

  const lastMesSeenRef = useRef<number>(0);
  const autoResumeTriedRef = useRef(false);
  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const handleMessage = useCallback((msg: PescaServerToClientMessage) => {
    switch (msg.type) {
      case 'client:joined':
        setCheckingResume(false);
        setSession({
          roomCode: msg.roomCode,
          clientToken: msg.clientToken,
          teamId: msg.teamId,
          teamName: msg.teamName,
        });
        setRoomState(msg.state);
        setBarcosInput(String(msg.draftBoats));
        lastMesSeenRef.current = msg.state.ecosystem?.mes_idx ?? 0;
        if (msg.resumed) {
          setAviso({
            tipo: 'info',
            texto: `Sesión recuperada (${msg.teamName}).`,
          });
        } else {
          setAviso(null);
        }
        void bindPescaClientCookie(msg.roomCode, msg.clientToken);
        break;
      case 'client:no_session':
        setCheckingResume(false);
        break;
      case 'room:state':
        setRoomState(msg.state);
        if (
          msg.state.ecosystem &&
          msg.state.ecosystem.mes_idx > lastMesSeenRef.current
        ) {
          lastMesSeenRef.current = msg.state.ecosystem.mes_idx;
          setBarcosInput('0');
          setConfirmedMsg(null);
        }
        break;
      case 'timer:tick':
        setRoomState((prev) => (prev ? { ...prev, timer: msg.timer } : prev));
        break;
      case 'client:submit_ack': {
        const totalEst =
          msg.estimatedCost + msg.estimatedSurcharge + msg.estimatedFixedCost;
        const suffix = msg.esRescate
          ? ' (barco rescate: -50% ing.)'
          : msg.estimatedInterest > 0
            ? ` (interés est.: ${fmtEurPesca(msg.estimatedInterest)} €)`
            : '';
        setConfirmedMsg(
          `Decisión guardada: ${msg.barcos} ${msg.barcos === 1 ? 'barco' : 'barcos'} · Coste est.: ${fmtEurPesca(totalEst)} €${suffix}`,
        );
        setAviso(null);
        break;
      }
      case 'kicked':
        void clearPescaClientCookie();
        setCheckingResume(false);
        setSession(null);
        setRoomState(null);
        setAviso({ tipo: 'error', texto: msg.reason });
        break;
      case 'error':
        setCheckingResume(false);
        setAviso({ tipo: 'error', texto: msg.message });
        break;
    }
  }, []);

  const sendRef = useRef<((msg: PescaClientToServerMessage) => boolean) | null>(
    null,
  );

  const handleReconnect = useCallback(() => {
    const s = sessionRef.current;
    if (s) {
      sendRef.current?.({
        type: 'client:resume',
        roomCode: s.roomCode,
        clientToken: s.clientToken,
      });
    }
  }, []);

  const { connected, send } = usePescaSocket(handleMessage, handleReconnect);
  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  useEffect(() => {
    if (connected && !autoResumeTriedRef.current && !session) {
      autoResumeTriedRef.current = true;
      send({ type: 'client:auto_resume' });
    }
  }, [connected, session, send]);

  useEffect(() => {
    if (!checkingResume) return;
    const id = window.setTimeout(() => setCheckingResume(false), 2500);
    return () => window.clearTimeout(id);
  }, [checkingResume]);

  const handleLeaveAndBack = async () => {
    await clearPescaClientCookie();
    onBack();
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    setAviso(null);
    const code = roomCodeInput.trim().toUpperCase();
    const name = teamNameInput.trim();
    if (!code) {
      setAviso({ tipo: 'error', texto: 'Introduce el código de la sala.' });
      return;
    }
    if (name.length < 2) {
      setAviso({
        tipo: 'error',
        texto: 'El nombre del equipo debe tener al menos 2 caracteres.',
      });
      return;
    }
    const ok = send({ type: 'client:join', roomCode: code, teamName: name });
    if (!ok) {
      setAviso({
        tipo: 'error',
        texto:
          'Sin conexión con el servidor. Espera unos segundos e inténtalo de nuevo.',
      });
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!session || !roomState) return;
    setAviso(null);
    const raw = barcosInput.trim();
    if (!/^\d+$/.test(raw)) {
      setAviso({
        tipo: 'error',
        texto: 'Introduce un número entero válido (0 o mayor) de barcos.',
      });
      return;
    }
    send({
      type: 'client:submit',
      roomCode: session.roomCode,
      clientToken: session.clientToken,
      barcos: Number.parseInt(raw, 10),
    });
  };

  const noticeClass =
    aviso?.tipo === 'error'
      ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
      : aviso?.tipo === 'success'
        ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
        : 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]';

  // CHECKING SESSION ON TAB REFRESH
  if (!session && checkingResume && connected) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-6 relative">
        <div className="fixed top-4 right-4 z-30">
          <ProjectorToggleButton compactLabel />
        </div>
        <div className="w-full max-w-sm bg-white border border-[#E2E8F0] rounded-2xl shadow-sm p-8 text-center flex flex-col items-center gap-3">
          <RefreshCw className="w-6 h-6 text-[#0284C7] animate-spin" />
          <p className="text-sm font-medium text-[#475569]">
            Comprobando si tienes una flota activa...
          </p>
        </div>
      </div>
    );
  }

  // JOIN SCREEN
  if (!session || !roomState) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-4 sm:p-6 relative">
        <div className="fixed top-4 right-4 z-30">
          <ProjectorToggleButton compactLabel />
        </div>
        <form
          onSubmit={handleJoin}
          className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-2xl shadow-sm p-6 md:p-8 flex flex-col gap-5"
        >
          <div className="text-center flex flex-col items-center gap-2">
            <div className="w-11 h-11 rounded-xl bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center">
              <Fish className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-bold text-[#0F172A]">
              Modo Alumno · Pesca
            </h1>
            <p className="text-sm text-[#64748B]">
              Únete a la sala del profesor con el nombre de tu empresa pesquera.
              Si se restauró una partida guardada, usa el mismo nombre exacto.
            </p>
          </div>

          {!connected && (
            <div className="p-2.5 rounded-lg text-xs bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A] text-center">
              Conectando con el servidor...
            </div>
          )}

          {aviso && (
            <div className={`p-3 rounded-lg text-sm border ${noticeClass}`}>
              {aviso.texto}
            </div>
          )}

          <div>
            <label
              htmlFor="pesca-codigo-sala"
              className="block text-xs font-semibold text-[#334155] mb-1.5"
            >
              Código de la sala
            </label>
            <input
              id="pesca-codigo-sala"
              type="text"
              autoComplete="off"
              value={roomCodeInput}
              onChange={(e) =>
                setRoomCodeInput(
                  e.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9]/g, '')
                    .slice(0, 6),
                )
              }
              placeholder="Ej: P4M8"
              className="w-full min-h-[52px] border border-[#CBD5E1] rounded-xl px-3 py-2.5 text-2xl font-mono font-bold text-center tracking-[0.2em] uppercase text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
            />
          </div>

          <div>
            <label
              htmlFor="pesca-nombre-equipo"
              className="block text-xs font-semibold text-[#334155] mb-1.5"
            >
              Nombre de tu flota / equipo
            </label>
            <input
              id="pesca-nombre-equipo"
              type="text"
              maxLength={32}
              autoComplete="organization"
              value={teamNameInput}
              onChange={(e) => setTeamNameInput(e.target.value)}
              placeholder="Ej: Pesquerías del Norte"
              className="w-full min-h-[48px] border border-[#CBD5E1] rounded-xl px-3.5 py-2.5 text-base text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
            />
          </div>

          <button
            type="submit"
            disabled={!connected}
            className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 bg-[#0284C7] hover:bg-[#0369A1] disabled:bg-[#CBD5E1] disabled:text-[#64748B] text-white font-semibold py-3 rounded-xl cursor-pointer disabled:cursor-not-allowed transition-colors"
          >
            <Anchor className="w-4 h-4" />
            Unirse a la simulación
          </button>

          <button
            type="button"
            onClick={onBack}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 bg-white hover:bg-[#F8FAFC] text-[#334155] font-medium py-2.5 rounded-xl border border-[#E2E8F0] text-sm cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Volver al menú principal
          </button>
        </form>
      </div>
    );
  }

  const myTeam = roomState.teams.find((t) => t.id === session.teamId);

  // LOBBY WAITING SCREEN
  if (roomState.phase === 'lobby') {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-4 sm:p-6 relative">
        <div className="fixed top-4 right-4 z-30">
          <ProjectorToggleButton compactLabel />
        </div>
        <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-2xl shadow-sm p-6 md:p-8 text-center flex flex-col gap-4">
          <div className="text-xs font-medium text-[#64748B]">
            Sala{' '}
            <span className="font-mono font-semibold text-[#0284C7]">
              {session.roomCode}
            </span>
            {' · '}
            {roomState.teams.length}{' '}
            {roomState.teams.length === 1 ? 'flota' : 'flotas'}
          </div>
          <div className="flex items-center justify-center gap-2.5">
            <span
              className="w-3.5 h-3.5 rounded-full shrink-0"
              style={{ backgroundColor: myTeam?.color ?? '#0284C7' }}
            />
            <h1 className="text-2xl font-bold text-[#0F172A]">
              {session.teamName}
            </h1>
          </div>
          <div className="text-xs text-[#64748B]">
            Escenario: <strong className="text-[#0F172A]">{roomState.perfil}</strong>
          </div>
          <div className="bg-[#E0F2FE] border border-[#BAE6FD] text-[#0369A1] rounded-xl p-3.5 text-sm font-medium flex items-center justify-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Esperando a que el profesor inicie la temporada...</span>
          </div>
          {aviso && (
            <div className={`px-3 py-2 rounded-lg text-xs border ${noticeClass}`}>
              {aviso.texto}
            </div>
          )}
          <button
            onClick={handleLeaveAndBack}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 bg-white hover:bg-[#F8FAFC] text-[#475569] text-sm font-medium px-4 py-2 rounded-xl border border-[#E2E8F0] cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Salir de la sala
          </button>
        </div>
      </div>
    );
  }

  // FINISHED VIEW
  if (roomState.phase === 'finished' && roomState.ecosystem) {
    const eco = roomState.ecosystem;
    const status = eco.estado_ecosistema_final ?? 'debil';
    const pos = roomState.ranking.findIndex((t) => t.id === session.teamId) + 1;
    return (
      <div className="min-h-screen bg-[#F8FAFC] p-4 sm:p-6 flex flex-col items-center">
        <div className="w-full max-w-2xl flex flex-col gap-4">
          <div className="flex justify-end">
            <ProjectorToggleButton compactLabel />
          </div>
          <div
            className={`border font-semibold text-sm text-center py-3 px-4 rounded-xl ${
              status === 'colapsado'
                ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                : status === 'sostenible'
                  ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                  : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
            }`}
          >
            Temporada finalizada · Ecosistema: {getEcosystemStatusLabel(status)}{' '}
            ({fmtIntPesca(eco.poblacion_final ?? 0)} peces)
          </div>

          {myTeam && (
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 text-center shadow-sm flex flex-col gap-2">
              <div className="text-xs uppercase tracking-wider text-[#64748B] font-semibold">
                Tu resultado final
              </div>
              <div className="text-2xl font-bold text-[#0F172A]">
                #{pos} {myTeam.nombre}
              </div>
              <div
                className={`text-3xl font-mono font-bold tabular-nums ${
                  myTeam.dinero < 0 ? 'text-[#DC2626]' : 'text-[#059669]'
                }`}
              >
                {fmtEurPesca(myTeam.dinero)} €
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E2E8F0] text-xs font-mono">
                <div>
                  <div className="font-sans text-[#64748B]">Capturas</div>
                  <div className="font-bold text-[#0F172A]">
                    {fmtIntPesca(myTeam.total_captura)}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[#64748B]">Sostenibilidad</div>
                  <div className="font-bold text-[#0284C7]">
                    {myTeam.sostenibilidad.indice_sostenibilidad}/100
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[#64748B]">Perfil</div>
                  <div className="font-bold text-[#0F172A] font-sans">
                    {myTeam.sostenibilidad.perfil_estrategia}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569] text-xs uppercase tracking-wider">
                  <th className="py-2.5 px-3 text-center">Pos</th>
                  <th className="py-2.5 px-3 text-left">Equipo</th>
                  <th className="py-2.5 px-3 text-right">Capital</th>
                  <th className="py-2.5 px-3 text-center">Sost.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {roomState.ranking.map((t, i) => (
                  <tr
                    key={t.id}
                    className={
                      t.id === session.teamId ? 'bg-[#F0F9FF] font-semibold' : ''
                    }
                  >
                    <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[#64748B]">
                      {i + 1}
                    </td>
                    <td className="py-2.5 px-3 text-[#0F172A]">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: t.color }}
                        />
                        <span>{t.nombre}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#0F172A] whitespace-nowrap">
                      {fmtEurPesca(t.dinero)} €
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[#0284C7]">
                      {t.sostenibilidad.indice_sostenibilidad}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button
            onClick={handleLeaveAndBack}
            className="self-center min-h-[44px] inline-flex items-center gap-2 bg-[#0284C7] hover:bg-[#0369A1] text-white font-semibold px-6 py-2.5 rounded-xl text-sm cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Volver al menú principal
          </button>
        </div>
      </div>
    );
  }

  // PLAYING / RESOLVING / DEBRIEF VIEW
  const eco = roomState.ecosystem!;
  const isDebrief = roomState.phase === 'debrief';
  const locked =
    isDebrief || roomState.timer.locked || roomState.phase === 'resolving';
  const isUrgent10s =
    roomState.phase === 'playing' &&
    !locked &&
    !roomState.timer.paused &&
    roomState.timer.remainingSec <= 10;
  const ratioTimer =
    roomState.timer.remainingSec / Math.max(1, roomState.timer.durationSec);

  const barcosNum = /^\d+$/.test(barcosInput.trim())
    ? Number.parseInt(barcosInput.trim(), 10)
    : 0;
  const isRescateSelected = Boolean(myTeam?.es_rescate && barcosNum === 1);
  const estAlquiler =
    barcosNum <= 0 || isRescateSelected ? 0 : barcosNum * eco.precio_barco;
  const estExtra =
    barcosNum <= 0 || isRescateSelected
      ? 0
      : Math.max(0, barcosNum - config.BARCOS_REF_POR_EQUIPO) *
        eco.precio_barco *
        eco.recargo_barco_extra;
  const estFijo =
    barcosNum <= 0 || isRescateSelected
      ? config.COSTE_FIJO_AMARRE
      : config.COSTE_FIJO_OPERATIVO;
  const estTotal = estAlquiler + estExtra + estFijo;
  const saldoTras = (myTeam?.dinero ?? 0) - estTotal;
  const estInteres = Math.max(0, -saldoTras) * config.TASA_INTERES_CREDITO;

  const adjustBoats = (delta: number) => {
    const maxAllowed = myTeam?.max_barcos ?? 0;
    const next = Math.max(0, Math.min(maxAllowed, barcosNum + delta));
    setBarcosInput(String(next));
  };

  const quickPresets = myTeam
    ? Array.from(
        new Set(
          [0, 1, 2, 3, myTeam.max_barcos].filter((n) => n <= myTeam.max_barcos),
        ),
      ).sort((a, b) => a - b)
    : [];

  return (
    <div className="min-h-screen bg-[#F8FAFC] p-3.5 sm:p-5 pb-28 flex flex-col items-center">
      <div className="w-full max-w-2xl flex flex-col gap-3.5">
        {/* Header */}
        <header className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs text-[#64748B] font-medium whitespace-nowrap truncate">
              Sala <span className="font-mono">{session.roomCode}</span> ·{' '}
              {isDebrief && roomState.lastMonth
                ? `Resumen ${roomState.lastMonth.mes_nombre}`
                : `${eco.mes_actual} (${eco.mes_idx + 1}/${eco.total_meses})`}
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: myTeam?.color ?? '#0284C7' }}
              />
              <h1 className="text-lg font-bold text-[#0F172A] truncate">
                {session.teamName}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ProjectorToggleButton />
            <div className="text-right shrink-0">
              <div
                className={`inline-flex items-center gap-1.5 text-2xl font-mono font-bold tabular-nums ${
                  isUrgent10s || roomState.timer.locked
                    ? isDebrief
                      ? 'text-[#0284C7]'
                      : 'text-[#DC2626]'
                    : roomState.timer.remainingSec <= 30
                      ? 'text-[#D97706]'
                      : 'text-[#0F172A]'
                }`}
              >
                <Clock className="w-4 h-4" />
                {isDebrief ? 'Pausa' : formatClock(roomState.timer.remainingSec)}
              </div>
              {!isDebrief && (
                <div className="w-28 h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden ml-auto mt-1">
                  <div
                    className={`h-full transition-all duration-300 ${
                      roomState.timer.locked || isUrgent10s
                        ? 'bg-[#DC2626]'
                        : ratioTimer <= 0.25
                          ? 'bg-[#D97706]'
                          : 'bg-[#0284C7]'
                    }`}
                    style={{
                      width: `${Math.max(0, Math.min(100, ratioTimer * 100))}%`,
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Debrief Waiting Banner */}
        {isDebrief && roomState.lastMonth && (
          <div className="bg-[#E0F2FE] border border-[#7DD3FC] text-[#0369A1] font-semibold text-sm px-4 py-3 rounded-xl text-center">
            Pausa para comentar {roomState.lastMonth.mes_nombre} · El profesor
            abrirá {eco.mes_actual} en breve
          </div>
        )}

        {/* Market Strip (in playing) */}
        {!isDebrief && (
          <div className="bg-white border border-[#E2E8F0] rounded-xl px-4 py-3 text-xs text-[#334155] shadow-sm flex flex-col gap-1 font-mono tabular-nums">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Barco:{' '}
                <strong className="text-[#0F172A]">
                  {fmtEurPesca(eco.precio_barco)} €
                </strong>
              </span>
              <span className="font-bold text-[#0284C7]">
                Pescado est.: {fmtEurPesca(eco.precio_pescado_est)} €/ud (dem. x
                {eco.demanda_idx.toFixed(1)})
              </span>
            </div>
            <div className="text-[#475569]">
              Fijo: {config.COSTE_FIJO_OPERATIVO} € · Amarre:{' '}
              {config.COSTE_FIJO_AMARRE} € · Extra &gt;{' '}
              {config.BARCOS_REF_POR_EQUIPO} barcos: +
              {(eco.recargo_barco_extra * 100).toFixed(0)}%
            </div>
          </div>
        )}

        {/* Ecological warning from previous month */}
        {roomState.lastMonth?.alerta_ecologica === 'critica' && (
          <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] font-semibold text-xs px-3.5 py-2 rounded-xl flex items-center justify-center gap-2 text-center">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Alerta ecológica (Efecto Allee): stock en colapso crítico.
            </span>
          </div>
        )}
        {roomState.lastMonth?.alerta_ecologica === 'aviso' && (
          <div className="bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] font-semibold text-xs px-3.5 py-2 rounded-xl flex items-center justify-center gap-2 text-center">
            <AlertTriangle className="w-4 h-4 shrink-0 text-[#D97706]" />
            <span>
              Aviso ecológico: reproducción reducida al{' '}
              {(roomState.lastMonth.factor_allee * 100).toFixed(0)}%.
            </span>
          </div>
        )}

        {/* Final 10s visual warning */}
        {isUrgent10s && (
          <div className="urgent-pulse bg-[#FEF2F2] border border-[#FCA5A5] text-[#B91C1C] font-semibold text-xs sm:text-sm px-4 py-2 rounded-xl flex items-center justify-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Quedan {roomState.timer.remainingSec} s para enviar.</span>
          </div>
        )}

        {/* Lock / Resolving Banner */}
        {!isDebrief && (roomState.timer.locked || roomState.phase === 'resolving') && (
          <div
            className={`border font-semibold text-sm px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 text-center ${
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
              {roomState.resolvingReason === 'all_submitted'
                ? 'Todos los equipos han confirmado — resolviendo mes...'
                : roomState.phase === 'resolving'
                  ? 'Tiempo agotado — resolviendo mes...'
                  : 'Tiempo agotado — esperando al profesor...'}
            </span>
          </div>
        )}

        {aviso && (
          <div className={`text-sm px-3.5 py-2.5 rounded-xl border ${noticeClass}`}>
            {aviso.texto}
          </div>
        )}

        {confirmedMsg && !locked && (
          <div className="bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] text-sm font-medium px-3.5 py-2.5 rounded-xl flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{confirmedMsg}</span>
          </div>
        )}

        {/* Last Month Detailed Personal Card (emphasized in debrief) */}
        {roomState.lastMonth && (isDebrief || myTeam?.last_month) && (
          <section
            className={`border rounded-2xl p-4 shadow-sm flex flex-col gap-2 ${
              isDebrief
                ? 'bg-white border-[#0284C7] ring-1 ring-[#0284C7]/20'
                : 'bg-white border-[#E2E8F0]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-[#0F172A]">
                Resultado de {roomState.lastMonth.mes_nombre}
              </div>
              {myTeam && (
                <span className="text-xs font-mono font-semibold text-[#0284C7]">
                  Sost. {myTeam.sostenibilidad.indice_sostenibilidad}/100
                </span>
              )}
            </div>
            <div className="text-xs font-mono tabular-nums text-[#475569]">
              Clase: {roomState.lastMonth.barcos_totales} barcos ·{' '}
              {fmtIntPesca(roomState.lastMonth.captura_total)} peces · Precio
              real: {fmtEurPesca(roomState.lastMonth.precio_pescado_real)} €/ud
              {' · '}Balance:{' '}
              <span
                className={
                  roomState.lastMonth.balance_biologico >= 0
                    ? 'text-[#059669] font-semibold'
                    : 'text-[#DC2626] font-semibold'
                }
              >
                {roomState.lastMonth.balance_biologico >= 0 ? '+' : ''}
                {Math.round(roomState.lastMonth.balance_biologico).toLocaleString('en-US')}
              </span>
            </div>
            {myTeam?.last_month && (
              <>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E2E8F0] text-center font-mono text-xs">
                  <div>
                    <div className="font-sans text-[#64748B]">Tus barcos</div>
                    <div className="font-bold text-[#0F172A] text-sm">
                      {myTeam.last_month.barcos_alquilados}
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-[#64748B]">Tu captura</div>
                    <div className="font-bold text-[#0F172A] text-sm">
                      {fmtIntPesca(myTeam.last_month.captura_mes)}
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-[#64748B]">Beneficio</div>
                    <div
                      className={`font-bold text-sm ${
                        myTeam.last_month.beneficio_mes >= 0
                          ? 'text-[#059669]'
                          : 'text-[#DC2626]'
                      }`}
                    >
                      {fmtSignedEurPesca(myTeam.last_month.beneficio_mes, 0)}
                    </div>
                  </div>
                </div>
                {myTeam.last_month.feedback_line && (
                  <p className="text-xs font-medium text-[#0284C7] pt-1">
                    {myTeam.last_month.feedback_line}
                  </p>
                )}
              </>
            )}
          </section>
        )}

        {/* Decision Form (when not in debrief) */}
        {!isDebrief && myTeam && (
          <form
            id="pesca-client-form"
            onSubmit={handleSubmit}
            className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm flex flex-col gap-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
              <div>
                <div className="text-xs font-medium text-[#64748B]">
                  Capital disponible
                </div>
                <div
                  className={`text-2xl font-mono font-bold tabular-nums ${
                    myTeam.dinero < 0 ? 'text-[#DC2626]' : 'text-[#059669]'
                  }`}
                >
                  {fmtEurPesca(myTeam.dinero)} €
                </div>
              </div>
              <div className="text-right text-xs text-[#334155]">
                <div
                  className={`font-mono font-semibold tabular-nums ${
                    myTeam.es_rescate ? 'text-[#D97706]' : 'text-[#0F172A]'
                  }`}
                >
                  {myTeam.es_rescate
                    ? 'Modo rescate: 0 o 1 barco'
                    : `Máximo este mes: ${myTeam.max_barcos}`}
                </div>
                <div className="text-[11px] text-[#64748B] font-mono">
                  Sost.: {myTeam.sostenibilidad.indice_sostenibilidad}/100 ·
                  Créd.: {config.LIMITE_CREDITO.toLocaleString('en-US')} €
                </div>
              </div>
            </div>

            {myTeam.es_rescate && (
              <div className="bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] rounded-xl px-3.5 py-2.5 text-xs">
                Has agotado tu crédito. Puedes dejar la flota amarrada (0) o
                salir con 1 barco artesanal subvencionado cediendo el 50% de tus
                ingresos.
              </div>
            )}

            <div className="flex flex-col items-center gap-3">
              <label
                htmlFor="pesca-input-barcos"
                className="text-xs font-semibold text-[#334155]"
              >
                Barcos a alquilar en {eco.mes_actual}
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={locked || barcosNum <= 0}
                  onClick={() => adjustBoats(-1)}
                  aria-label="Restar un barco"
                  className="w-13 h-13 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] active:scale-95 disabled:opacity-40 flex items-center justify-center text-[#0F172A] cursor-pointer disabled:cursor-not-allowed transition-all"
                >
                  <Minus className="w-5 h-5" />
                </button>
                <input
                  id="pesca-input-barcos"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={myTeam.max_barcos}
                  disabled={locked}
                  value={barcosInput}
                  onChange={(e) => setBarcosInput(e.target.value)}
                  className="w-28 min-h-[54px] border border-[#CBD5E1] rounded-xl px-2 py-2 text-center text-2xl font-mono font-bold text-[#0F172A] tabular-nums disabled:bg-[#F1F5F9] disabled:text-[#94A3B8] focus:outline-none focus:border-[#0284C7]"
                />
                <button
                  type="button"
                  disabled={locked || barcosNum >= myTeam.max_barcos}
                  onClick={() => adjustBoats(1)}
                  aria-label="Sumar un barco"
                  className="w-13 h-13 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] active:scale-95 disabled:opacity-40 flex items-center justify-center text-[#0F172A] cursor-pointer disabled:cursor-not-allowed transition-all"
                >
                  <Plus className="w-5 h-5" />
                </button>
              </div>

              {/* Quick preset pills for fast thumb selection on mobile */}
              {quickPresets.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {quickPresets.map((n) => {
                    const isSelected = barcosNum === n;
                    const label =
                      n === myTeam.max_barcos && n > 3 ? `Máx (${n})` : String(n);
                    return (
                      <button
                        key={n}
                        type="button"
                        disabled={locked}
                        onClick={() => setBarcosInput(String(n))}
                        className={`min-h-[38px] px-3.5 rounded-lg border text-xs font-mono font-semibold cursor-pointer disabled:opacity-40 transition-colors ${
                          isSelected
                            ? 'bg-[#0284C7] text-white border-[#0284C7]'
                            : 'bg-[#F8FAFC] text-[#334155] border-[#E2E8F0] hover:bg-[#E2E8F0]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="text-xs font-mono text-[#475569] text-center tabular-nums">
              {isRescateSelected ? (
                <span className="text-[#D97706] font-semibold">
                  Barco rescate · Amarre {fmtEurPesca(estFijo)} € · -50% de
                  ingresos
                </span>
              ) : (
                <>
                  Coste estimado:{' '}
                  <strong className="text-[#0F172A]">
                    {fmtEurPesca(estTotal)} €
                  </strong>
                  {estExtra > 0 && (
                    <span className="text-[#D97706]">
                      {' '}
                      (incl. recargo +{fmtEurPesca(estExtra)} €)
                    </span>
                  )}
                  {estInteres > 0 && (
                    <span className="text-[#0284C7] font-semibold">
                      {' '}
                      · Interés est.: {fmtEurPesca(estInteres)} €
                    </span>
                  )}
                </>
              )}
            </div>
          </form>
        )}

        {/* Personal History Mini-Table */}
        {roomState.monthHistory.length > 0 && myTeam && (
          <section className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-sm">
            <div className="text-xs font-semibold text-[#0F172A] mb-2">
              Tu historial de meses
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono tabular-nums">
                <thead>
                  <tr className="text-[#64748B] border-b border-[#E2E8F0]">
                    <th className="py-1.5 pr-2 text-left font-sans">Mes</th>
                    <th className="py-1.5 px-2 text-center font-sans">Barcos</th>
                    <th className="py-1.5 px-2 text-right font-sans">Captura</th>
                    <th className="py-1.5 pl-2 text-right font-sans">Beneficio</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {roomState.monthHistory
                    .slice()
                    .reverse()
                    .map((m) => {
                      const eq = m.equipos.find(
                        (e) => e.nombre === myTeam.nombre,
                      );
                      if (!eq) return null;
                      return (
                        <tr key={m.mes_idx}>
                          <td className="py-1.5 pr-2 font-sans text-[#0F172A]">
                            {m.mes_nombre.slice(0, 3)}
                          </td>
                          <td className="py-1.5 px-2 text-center text-[#334155]">
                            {eq.barcos}
                          </td>
                          <td className="py-1.5 px-2 text-right text-[#334155]">
                            {fmtIntPesca(eq.captura)}
                          </td>
                          <td
                            className={`py-1.5 pl-2 text-right font-semibold ${
                              eq.beneficio >= 0
                                ? 'text-[#059669]'
                                : 'text-[#DC2626]'
                            }`}
                          >
                            {fmtSignedEurPesca(eq.beneficio, 0)}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      {/* Sticky Bottom Submit Bar for effortless mobile thumb reach */}
      {!isDebrief && myTeam && (
        <div className="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur border-t border-[#E2E8F0] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex justify-center z-20">
          <button
            type="submit"
            form="pesca-client-form"
            disabled={locked}
            className="w-full max-w-2xl min-h-[50px] inline-flex items-center justify-center gap-2 bg-[#0284C7] hover:bg-[#0369A1] disabled:bg-[#CBD5E1] disabled:text-[#64748B] text-white font-semibold py-3 rounded-xl text-sm cursor-pointer disabled:cursor-not-allowed transition-colors shadow-sm"
          >
            <Send className="w-4 h-4" />
            {myTeam.submitted
              ? `Actualizar decisión (${barcosNum} ${barcosNum === 1 ? 'barco' : 'barcos'})`
              : `Confirmar ${barcosNum} ${barcosNum === 1 ? 'barco' : 'barcos'}`}
          </button>
        </div>
      )}
    </div>
  );
}
