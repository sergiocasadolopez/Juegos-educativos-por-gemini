import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  Lock,
  Newspaper,
  RefreshCw,
  Send,
} from 'lucide-react';
import * as config from '../inmobiliario/config';
import type {
  RoomStateDTO,
  ServerToClientMessage,
} from '../inmobiliario/protocol';
import { fmtEur } from '../inmobiliario/simulador';
import { useClassroomSocket } from '../inmobiliario/useClassroomSocket';
import { ProjectorToggleButton } from './ProjectorMode';

function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function getInitialRoomCodeFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return (params.get('sala') ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

async function bindClientSessionCookie(
  roomCode: string,
  clientToken: string,
): Promise<void> {
  try {
    await fetch('/api/session/bind-client', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ roomCode, clientToken }),
    });
  } catch {
    // Non-fatal: active WebSocket session still works
  }
}

async function clearClientSessionCookie(): Promise<void> {
  try {
    await fetch('/api/session/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ role: 'client' }),
    });
  } catch {
    // Ignore transient network errors
  }
}

export function RealEstateClient({ onBack }: { onBack: () => void }) {
  const [roomCodeInput, setRoomCodeInput] = useState(getInitialRoomCodeFromUrl);
  const [companyNameInput, setCompanyNameInput] = useState('');
  const [checkingResume, setCheckingResume] = useState(true);

  const [session, setSession] = useState<{
    roomCode: string;
    clientToken: string;
    companyId: string;
    companyName: string;
  } | null>(null);
  const [roomState, setRoomState] = useState<RoomStateDTO | null>(null);

  const [bInput, setBInput] = useState('0');
  const [mInput, setMInput] = useState('0');
  const [aInput, setAInput] = useState('0');
  const [confirmedMsg, setConfirmedMsg] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{
    tipo: 'error' | 'info' | 'success';
    texto: string;
  } | null>(null);

  const lastTurnSeenRef = useRef<number>(0);
  const autoResumeTriedRef = useRef(false);
  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const handleMessage = useCallback((msg: ServerToClientMessage) => {
    switch (msg.type) {
      case 'client:joined':
        setCheckingResume(false);
        setSession({
          roomCode: msg.roomCode,
          clientToken: msg.clientToken,
          companyId: msg.companyId,
          companyName: msg.companyName,
        });
        setRoomState(msg.state);
        setBInput(String(msg.draft.b));
        setMInput(String(msg.draft.m));
        setAInput(String(msg.draft.a));
        lastTurnSeenRef.current = msg.state.market?.turno_actual ?? 0;
        if (msg.resumed) {
          setAviso({
            tipo: 'info',
            texto: `Sesión recuperada (${msg.companyName}).`,
          });
        } else {
          setAviso(null);
        }
        void bindClientSessionCookie(msg.roomCode, msg.clientToken);
        break;
      case 'client:no_session':
        setCheckingResume(false);
        break;
      case 'room:state':
        setRoomState(msg.state);
        if (
          msg.state.market &&
          msg.state.market.turno_actual > lastTurnSeenRef.current
        ) {
          lastTurnSeenRef.current = msg.state.market.turno_actual;
          setBInput('0');
          setMInput('0');
          setAInput('0');
          setConfirmedMsg(null);
        }
        break;
      case 'timer:tick':
        setRoomState((prev) => (prev ? { ...prev, timer: msg.timer } : prev));
        break;
      case 'client:submit_ack':
        setConfirmedMsg(
          `Decisión guardada: ${msg.draft.b}B · ${msg.draft.m}M · ${msg.draft.a}A` +
            (msg.estimatedLoan > 0
              ? ` (préstamo est.: ${fmtEur(msg.estimatedLoan)} €)`
              : ''),
        );
        setAviso(null);
        break;
      case 'kicked':
        void clearClientSessionCookie();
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

  const sendRef = useRef<
    ((msg: import('../inmobiliario/protocol').ClientToServerMessage) => boolean) | null
  >(null);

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

  const { connected, send } = useClassroomSocket(handleMessage, handleReconnect);
  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  useEffect(() => {
    if (connected && !autoResumeTriedRef.current && !session) {
      autoResumeTriedRef.current = true;
      send({ type: 'client:auto_resume' });
    }
  }, [connected, session, send]);

  // Avoid keeping the loading view stuck if the server responds slowly
  useEffect(() => {
    if (!checkingResume) return;
    const id = window.setTimeout(() => setCheckingResume(false), 2500);
    return () => window.clearTimeout(id);
  }, [checkingResume]);

  const handleLeaveAndBack = async () => {
    await clearClientSessionCookie();
    onBack();
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    setAviso(null);
    const code = roomCodeInput.trim().toUpperCase();
    const name = companyNameInput.trim();
    if (!code) {
      setAviso({ tipo: 'error', texto: 'Introduce el código de la sala.' });
      return;
    }
    if (name.length < 2) {
      setAviso({
        tipo: 'error',
        texto: 'El nombre de la empresa debe tener al menos 2 caracteres.',
      });
      return;
    }
    const ok = send({ type: 'client:join', roomCode: code, companyName: name });
    if (!ok) {
      setAviso({
        tipo: 'error',
        texto: 'Sin conexión con el servidor. Espera unos segundos e inténtalo de nuevo.',
      });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !roomState) return;
    setAviso(null);
    const isInt = (s: string) => /^\d+$/.test(s.trim());
    if (!isInt(bInput) || !isInt(mInput) || !isInt(aInput)) {
      setAviso({
        tipo: 'error',
        texto: 'Introduce números enteros (0 o mayores) en Baja, Media y Alta.',
      });
      return;
    }
    send({
      type: 'client:submit',
      roomCode: session.roomCode,
      clientToken: session.clientToken,
      b: Number.parseInt(bInput.trim(), 10),
      m: Number.parseInt(mInput.trim(), 10),
      a: Number.parseInt(aInput.trim(), 10),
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
            Comprobando si tienes una empresa activa...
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
              <Building2 className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-bold text-[#0F172A]">
              Modo Alumno
            </h1>
            <p className="text-sm text-[#64748B]">
              Únete a la sala del profesor y elige el nombre de tu empresa.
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
              htmlFor="codigo-sala"
              className="block text-xs font-semibold text-[#334155] mb-1.5"
            >
              Código de la sala
            </label>
            <input
              id="codigo-sala"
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
              placeholder="Ej: K7MP"
              className="w-full min-h-[48px] border border-[#CBD5E1] rounded-xl px-3 py-2.5 text-xl font-mono font-bold text-center tracking-[0.2em] uppercase text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
            />
          </div>

          <div>
            <label
              htmlFor="nombre-empresa"
              className="block text-xs font-semibold text-[#334155] mb-1.5"
            >
              Nombre de tu empresa
            </label>
            <input
              id="nombre-empresa"
              type="text"
              maxLength={32}
              autoComplete="organization"
              value={companyNameInput}
              onChange={(e) => setCompanyNameInput(e.target.value)}
              placeholder="Ej: Constructora Norte"
              className="w-full min-h-[48px] border border-[#CBD5E1] rounded-xl px-3.5 py-2.5 text-base text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
            />
          </div>

          <button
            type="submit"
            disabled={!connected}
            className="w-full min-h-[48px] bg-[#0284C7] hover:bg-[#0369A1] disabled:bg-[#CBD5E1] disabled:text-[#64748B] text-white font-semibold py-3 rounded-xl cursor-pointer disabled:cursor-not-allowed transition-colors"
          >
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

  const myCompany = roomState.companies.find((c) => c.id === session.companyId);

  // LOBBY WAITING SCREEN
  if (roomState.phase === 'lobby') {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-4 sm:p-6 relative">
        <div className="fixed top-4 right-4 z-30">
          <ProjectorToggleButton compactLabel />
        </div>
        <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-2xl shadow-sm p-6 md:p-8 text-center flex flex-col gap-4">
          <div className="text-xs font-medium text-[#64748B]">
            Sala <span className="font-mono font-semibold text-[#0284C7]">{session.roomCode}</span>
            {' · '}
            {roomState.companies.length}{' '}
            {roomState.companies.length === 1 ? 'empresa' : 'empresas'}
          </div>
          <div className="flex items-center justify-center gap-2.5">
            <span
              className="w-3.5 h-3.5 rounded-full shrink-0"
              style={{ backgroundColor: myCompany?.color ?? '#0284C7' }}
            />
            <h1 className="text-2xl font-bold text-[#0F172A]">
              {session.companyName}
            </h1>
          </div>
          <div className="bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] rounded-xl p-3.5 text-sm font-medium flex items-center justify-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Esperando a que el profesor inicie la partida...</span>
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
  if (roomState.phase === 'finished') {
    const pos =
      roomState.ranking.findIndex((c) => c.id === session.companyId) + 1;
    return (
      <div className="min-h-screen bg-[#F8FAFC] p-4 sm:p-6 flex flex-col items-center">
        <div className="w-full max-w-2xl flex flex-col gap-4">
          <div className="flex justify-end">
            <ProjectorToggleButton compactLabel />
          </div>
          <div className="bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] font-semibold text-sm text-center py-3 px-4 rounded-xl">
            Simulación finalizada · Clasificación
          </div>

          {myCompany && (
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 text-center shadow-sm">
              <div className="text-xs uppercase tracking-wider text-[#64748B] font-semibold">
                Tu resultado final
              </div>
              <div className="text-2xl font-bold text-[#0F172A] mt-1">
                #{pos} {myCompany.nombre}
              </div>
              <div
                className={`text-3xl font-mono font-bold mt-2 tabular-nums ${
                  myCompany.dinero < 0 ? 'text-[#DC2626]' : 'text-[#059669]'
                }`}
              >
                {fmtEur(myCompany.dinero)} €
              </div>
              <div className="text-xs font-mono text-[#64748B] mt-2">
                Construidas {myCompany.total_construidas} · Vendidas{' '}
                {myCompany.total_vendidas} · Rent. media{' '}
                {myCompany.rentabilidad_media.toFixed(1)}%
              </div>
            </div>
          )}

          <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569] text-xs uppercase tracking-wider">
                  <th className="py-2.5 px-3 text-center">Pos</th>
                  <th className="py-2.5 px-3 text-left">Empresa</th>
                  <th className="py-2.5 px-3 text-right">Capital final</th>
                  <th className="py-2.5 px-3 text-center">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {roomState.ranking.map((emp, i) => (
                  <tr
                    key={emp.id}
                    className={
                      emp.id === session.companyId ? 'bg-[#F0F9FF] font-semibold' : ''
                    }
                  >
                    <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[#64748B]">
                      {i + 1}
                    </td>
                    <td className="py-2.5 px-3 text-[#0F172A]">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: emp.color }}
                        />
                        <span>{emp.nombre}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#0F172A]">
                      {fmtEur(emp.dinero)} €
                    </td>
                    <td
                      className={`py-2.5 px-3 text-center text-xs font-semibold ${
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

  // PLAYING / RESOLVING VIEW
  const market = roomState.market!;
  const locked =
    roomState.timer.locked ||
    roomState.phase === 'resolving' ||
    Boolean(myCompany?.quebrada);
  const isUrgent10s =
    roomState.phase === 'playing' &&
    !locked &&
    !roomState.timer.paused &&
    roomState.timer.remainingSec <= 10;
  const ratioTimer =
    roomState.timer.remainingSec / Math.max(1, roomState.timer.durationSec);

  const bNum = /^\d+$/.test(bInput.trim()) ? Number.parseInt(bInput.trim(), 10) : 0;
  const mNum = /^\d+$/.test(mInput.trim()) ? Number.parseInt(mInput.trim(), 10) : 0;
  const aNum = /^\d+$/.test(aInput.trim()) ? Number.parseInt(aInput.trim(), 10) : 0;
  const totalUnits = bNum + mNum + aNum;
  const blockFactor =
    1 +
    Math.floor(totalUnits / config.TAMANO_BLOQUE_CONSTRUCCION) *
      config.RECARGO_CONSTRUCCION_POR_BLOQUE;
  const estimatedCost =
    (bNum * market.costes_actuales.Baja +
      mNum * market.costes_actuales.Media +
      aNum * market.costes_actuales.Alta) *
    blockFactor;
  const available = Math.max(0, myCompany?.dinero ?? 0);
  const estimatedLoan = Math.max(0, estimatedCost - available);

  return (
    <div className="min-h-screen bg-[#F8FAFC] p-3.5 sm:p-5 flex flex-col items-center">
      <div className="w-full max-w-2xl flex flex-col gap-3.5">
        {/* Header */}
        <header className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs text-[#64748B] font-medium whitespace-nowrap truncate">
              Sala <span className="font-mono">{session.roomCode}</span> · Año{' '}
              {market.ano_actual} · Turno {market.turno_actual + 1}/
              {market.max_turnos}
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: myCompany?.color ?? '#0284C7' }}
              />
              <h1 className="text-lg font-bold text-[#0F172A] truncate">
                {session.companyName}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ProjectorToggleButton />
            <div className="text-right shrink-0">
            <div
              className={`inline-flex items-center gap-1.5 text-2xl font-mono font-bold tabular-nums ${
                isUrgent10s || roomState.timer.locked
                  ? 'text-[#DC2626]'
                  : roomState.timer.remainingSec <= 30
                    ? 'text-[#D97706]'
                    : 'text-[#0F172A]'
              }`}
            >
              <Clock className="w-4 h-4" />
              {formatClock(roomState.timer.remainingSec)}
            </div>
            <div className="w-28 h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden ml-auto mt-1">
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
            </div>
          </div>
        </header>

        {/* Shared Class News + Essential Market Summary */}
        <div className="bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] font-semibold text-xs sm:text-sm px-3.5 py-2.5 rounded-xl flex items-center justify-center gap-2 text-center">
          <Newspaper className="w-4 h-4 shrink-0 text-[#D97706]" />
          <span>{market.evento_anunciado[0].toUpperCase()}</span>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl px-4 py-3 text-xs text-[#334155] shadow-sm flex flex-col gap-1 font-mono tabular-nums">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Pob: <strong>{fmtEur(market.poblacion)}</strong> · PA:{' '}
              <strong>{market.poder_adquisitivo.toFixed(2)}</strong> · IPC:{' '}
              <strong>{market.ipc_actual.toFixed(1)}</strong>
            </span>
            <span className="font-bold text-[#059669]">
              Demanda neta: {fmtEur(market.demanda_neta)}
            </span>
          </div>
          <div className="text-[#475569]">
            Costes/u: B {fmtEur(market.costes_actuales.Baja)} € · M{' '}
            {fmtEur(market.costes_actuales.Media)} € · A{' '}
            {fmtEur(market.costes_actuales.Alta)} €
          </div>
        </div>

        {/* Final 10s visual warning */}
        {isUrgent10s && (
          <div className="urgent-pulse bg-[#FEF2F2] border border-[#FCA5A5] text-[#B91C1C] font-semibold text-xs sm:text-sm px-4 py-2 rounded-xl flex items-center justify-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Quedan {roomState.timer.remainingSec} s para enviar.</span>
          </div>
        )}

        {/* Lock / Resolving Banner */}
        {(roomState.timer.locked || roomState.phase === 'resolving') && (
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
                ? 'Todos los equipos han confirmado — resolviendo turno...'
                : roomState.resolvingReason === 'manual'
                  ? 'Resolviendo turno...'
                  : roomState.phase === 'resolving'
                    ? 'Tiempo agotado — resolviendo turno...'
                    : 'Tiempo agotado — esperando al profesor...'}
            </span>
          </div>
        )}

        {aviso && (
          <div className={`text-sm px-3.5 py-2.5 rounded-xl border ${noticeClass}`}>
            {aviso.texto}
          </div>
        )}

        {confirmedMsg && !roomState.timer.locked && (
          <div className="bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] text-sm font-medium px-3.5 py-2.5 rounded-xl flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{confirmedMsg}</span>
          </div>
        )}

        {/* My Company Card & Decision Form */}
        {myCompany && (
          <form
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
                    myCompany.dinero < 0 ? 'text-[#DC2626]' : 'text-[#059669]'
                  }`}
                >
                  {fmtEur(myCompany.dinero)} €
                </div>
              </div>
              <div className="text-right text-xs text-[#334155]">
                <div className="font-mono tabular-nums">
                  <span className="font-sans text-[#64748B]">Stock: </span>
                  {myCompany.stock_b}B · {myCompany.stock_m}M ·{' '}
                  {myCompany.stock_a}A
                </div>
                {myCompany.turnos_negativo > 0 && !myCompany.quebrada && (
                  <div className="text-[#DC2626] font-semibold mt-0.5 inline-flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Negativo ({myCompany.turnos_negativo}/
                    {config.TURNOS_NEGATIVO_QUIEBRA})
                  </div>
                )}
              </div>
            </div>

            {myCompany.quebrada ? (
              <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] rounded-xl p-4 text-center font-semibold text-sm">
                Tu empresa ha quebrado y ya no puede construir más viviendas.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="input-baja"
                      className="block text-xs font-semibold text-[#334155] mb-1.5 text-center"
                    >
                      Baja
                    </label>
                    <input
                      id="input-baja"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      disabled={locked}
                      value={bInput}
                      onChange={(e) => setBInput(e.target.value)}
                      className="w-full min-h-[48px] border border-[#CBD5E1] rounded-xl px-2 py-2 text-center text-lg font-mono font-bold text-[#0F172A] tabular-nums disabled:bg-[#F1F5F9] disabled:text-[#94A3B8] focus:outline-none focus:border-[#0284C7]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="input-media"
                      className="block text-xs font-semibold text-[#334155] mb-1.5 text-center"
                    >
                      Media
                    </label>
                    <input
                      id="input-media"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      disabled={locked}
                      value={mInput}
                      onChange={(e) => setMInput(e.target.value)}
                      className="w-full min-h-[48px] border border-[#CBD5E1] rounded-xl px-2 py-2 text-center text-lg font-mono font-bold text-[#0F172A] tabular-nums disabled:bg-[#F1F5F9] disabled:text-[#94A3B8] focus:outline-none focus:border-[#0284C7]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="input-alta"
                      className="block text-xs font-semibold text-[#334155] mb-1.5 text-center"
                    >
                      Alta
                    </label>
                    <input
                      id="input-alta"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      disabled={locked}
                      value={aInput}
                      onChange={(e) => setAInput(e.target.value)}
                      className="w-full min-h-[48px] border border-[#CBD5E1] rounded-xl px-2 py-2 text-center text-lg font-mono font-bold text-[#0F172A] tabular-nums disabled:bg-[#F1F5F9] disabled:text-[#94A3B8] focus:outline-none focus:border-[#0284C7]"
                    />
                  </div>
                </div>

                <div className="text-xs font-mono text-[#475569] text-center tabular-nums">
                  Coste estimado:{' '}
                  <strong className="text-[#0F172A]">
                    {fmtEur(estimatedCost)} €
                  </strong>
                  {estimatedLoan > 0 && (
                    <span className="text-[#0284C7] font-semibold">
                      {' '}
                      · Préstamo est.: {fmtEur(estimatedLoan)} €
                    </span>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={locked}
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 bg-[#059669] hover:bg-[#047857] disabled:bg-[#CBD5E1] disabled:text-[#64748B] text-white font-semibold py-3 rounded-xl text-sm cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  <Send className="w-4 h-4" />
                  {myCompany.submitted
                    ? 'Actualizar decisión del turno'
                    : 'Confirmar decisión del turno'}
                </button>
              </>
            )}
          </form>
        )}

        {/* Last turn summary */}
        {roomState.lastTurn && (
          <section className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-sm text-xs text-[#334155] flex flex-col gap-1.5">
            <div className="font-semibold text-[#0F172A]">
              Último turno resuelto (Año {roomState.lastTurn.anio})
            </div>
            <div className="font-mono tabular-nums text-[#475569]">
              Precios: B {fmtEur(roomState.lastTurn.precio_venta_b)} € · M{' '}
              {fmtEur(roomState.lastTurn.precio_venta_m)} € · A{' '}
              {fmtEur(roomState.lastTurn.precio_venta_a)} €
            </div>
            <div className="font-mono tabular-nums text-[#475569]">
              Mercado: Demanda {fmtEur(roomState.lastTurn.demanda_neta)} · Oferta{' '}
              {fmtEur(roomState.lastTurn.oferta_total)} · Ventas{' '}
              {fmtEur(roomState.lastTurn.ventas_total)}
            </div>
            {myCompany?.last_turn && (
              <>
                <div className="pt-2 mt-1 border-t border-[#E2E8F0] font-semibold text-[#0F172A] font-mono tabular-nums">
                  Vendidas:{' '}
                  {myCompany.last_turn.vendidas_b +
                    myCompany.last_turn.vendidas_m +
                    myCompany.last_turn.vendidas_a}{' '}
                  ({myCompany.last_turn.vendidas_b}B/
                  {myCompany.last_turn.vendidas_m}M/
                  {myCompany.last_turn.vendidas_a}A) · Beneficio:{' '}
                  <span
                    className={
                      myCompany.last_turn.beneficio_neto >= 0
                        ? 'text-[#059669]'
                        : 'text-[#DC2626]'
                    }
                  >
                    {fmtEur(myCompany.last_turn.beneficio_neto)} €
                  </span>{' '}
                  ({myCompany.last_turn.rentabilidad_pct.toFixed(1)}%)
                </div>
                {myCompany.last_turn.feedback_line && (
                  <p className="text-xs font-medium text-[#0284C7] pt-0.5">
                    {myCompany.last_turn.feedback_line}
                  </p>
                )}
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
