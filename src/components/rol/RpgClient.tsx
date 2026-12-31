import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ProjectorToggleButton } from '../ProjectorMode';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Compass,
  EyeOff,
  Heart,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Shield,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import classCaballeroImg from '../../assets/images/class_caballero_1798040292092.jpg';
import classMagoImg from '../../assets/images/class_mago_1798040291194.jpg';
import classPicaroImg from '../../assets/images/class_picaro_1798040291215.jpg';
import classSanadorImg from '../../assets/images/class_sanador_1798040291247.jpg';
import {
  CLASS_DEFINITIONS,
  getPublicClassCatalog,
  type PowerId,
  type PublicRoleClass,
  type RoleClass,
} from '../../rol/classes';
import type {
  RpgServerToClientMessage,
  RpgStudentStateDTO,
} from '../../rol/protocol';
import { useRpgSocket } from '../../rol/rpgSocket';
import { playRpgSound } from '../../rol/soundEngine';
import { SessionTimerBadge } from './SessionTimerBadge';
import { SilencePenaltyGame } from './SilencePenaltyGame';
import { SoundToggleButton } from './SoundToggleButton';
import { StudentMiniMap } from './StudentMiniMap';
import { TeamChatPanel } from './TeamChatPanel';

const CLASS_ART: Record<RoleClass, string> = {
  caballero: classCaballeroImg,
  mago: classMagoImg,
  sanador: classSanadorImg,
  picaro: classPicaroImg,
};

function getInitialRoomCodeFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return (params.get('sala') ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

async function bindRpgClientCookie(
  roomCode: string,
  clientToken: string,
): Promise<void> {
  try {
    await fetch('/api/rpg/session/bind-client', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ roomCode, clientToken }),
    });
  } catch {
    // Active socket remains usable
  }
}

async function clearRpgClientCookie(): Promise<void> {
  try {
    await fetch('/api/rpg/session/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ role: 'client' }),
    });
  } catch {
    // Ignore transient network errors
  }
}

function getPowerIcon(powerId: PowerId) {
  switch (powerId) {
    case 'escudo':
      return <Shield className="w-4 h-4 shrink-0" />;
    case 'vision_runica':
      return <Sparkles className="w-4 h-4 shrink-0" />;
    case 'plegaria':
      return <Heart className="w-4 h-4 shrink-0" />;
    case 'sombra_sigilosa':
      return <RotateCcw className="w-4 h-4 shrink-0" />;
    case 'ganzua':
      return <KeyRound className="w-4 h-4 shrink-0" />;
  }
}

export function RpgClient({ onBack }: { onBack: () => void }) {
  const [roomCodeInput, setRoomCodeInput] = useState(getInitialRoomCodeFromUrl);
  const [studentNameInput, setStudentNameInput] = useState('');
  const [preferences, setPreferences] = useState<[PublicRoleClass, PublicRoleClass, PublicRoleClass]>([
    'caballero',
    'mago',
    'sanador',
  ]);
  const [checkingResume, setCheckingResume] = useState(true);
  const [secretBannerOpen, setSecretBannerOpen] = useState(true);
  const [roomImageFailed, setRoomImageFailed] = useState(false);

  const [session, setSession] = useState<{
    roomCode: string;
    clientToken: string;
    studentId: string;
  } | null>(null);
  const [state, setState] = useState<RpgStudentStateDTO | null>(null);
  const [toast, setToast] = useState<{
    tone: 'neutral' | 'good' | 'warning' | 'danger';
    text: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const autoResumeTriedRef = useRef(false);
  const sessionRef = useRef(session);
  const sendRef = useRef<
    ((msg: import('../../rol/protocol').RpgClientToServerMessage) => boolean) | null
  >(null);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const currentPageId = state?.team?.currentPage.id ?? '';
  const prevPageIdRef = useRef<string>('');
  const prevChallengeIdRef = useRef<string | null>(null);
  const prevChallengeResRef = useRef<string>('');
  const prevChatLenRef = useRef<number>(0);
  const prevPenaltyIdRef = useRef<string | null>(null);
  const prevStatusRef = useRef<string>('');

  useEffect(() => {
    setRoomImageFailed(false);
  }, [currentPageId]);

  useEffect(() => {
    const team = state?.team;
    if (!team) return;
    if (prevPageIdRef.current && prevPageIdRef.current !== team.currentPage.id) {
      playRpgSound('move');
    }
    prevPageIdRef.current = team.currentPage.id;

    const chTitle = team.activeChallenge?.title ?? null;
    if (chTitle && chTitle !== prevChallengeIdRef.current) {
      playRpgSound('challenge_start');
    }
    prevChallengeIdRef.current = chTitle;

    const resKey = team.lastChallengeResult
      ? `${team.lastChallengeResult.pageId}:${team.lastChallengeResult.passed}:${team.lastChallengeResult.hpDelta}`
      : '';
    if (resKey && resKey !== prevChallengeResRef.current && prevChallengeResRef.current !== '') {
      playRpgSound(team.lastChallengeResult!.passed ? 'challenge_pass' : 'challenge_fail');
    }
    prevChallengeResRef.current = resKey || 'none';

    if (team.chatMessages.length > prevChatLenRef.current) {
      const latest = team.chatMessages[team.chatMessages.length - 1];
      if (latest && latest.senderId !== state?.studentId) {
        playRpgSound('chat_receive');
      }
    }
    prevChatLenRef.current = team.chatMessages.length;

    const penaltyId = state?.activeSilencePenalty?.id ?? null;
    if (penaltyId && penaltyId !== prevPenaltyIdRef.current) {
      playRpgSound('teacher_alert');
    }
    prevPenaltyIdRef.current = penaltyId;

    if (prevStatusRef.current === 'playing' && team.status !== 'playing') {
      playRpgSound(team.status === 'ended' ? 'ending_good' : 'defeat');
    }
    prevStatusRef.current = team.status;
  }, [state]);

  const handleMessage = useCallback((msg: RpgServerToClientMessage) => {
    switch (msg.type) {
      case 'rpg_client:no_session':
        setCheckingResume(false);
        break;
      case 'rpg_client:joined':
        setCheckingResume(false);
        setErrorMsg(null);
        setSession({
          roomCode: msg.roomCode,
          clientToken: msg.clientToken,
          studentId: msg.studentId,
        });
        setState(msg.state);
        void bindRpgClientCookie(msg.roomCode, msg.clientToken);
        break;
      case 'rpg_client:state':
        setState(msg.state);
        break;
      case 'rpg_client:toast':
        setToast({ tone: msg.tone, text: msg.message });
        break;
      case 'rpg_kicked':
        void clearRpgClientCookie();
        setSession(null);
        setState(null);
        setErrorMsg(msg.reason);
        break;
      case 'rpg_error':
        setCheckingResume(false);
        setErrorMsg(msg.message);
        break;
    }
  }, []);

  const handleReconnect = useCallback(() => {
    const cur = sessionRef.current;
    if (cur) {
      sendRef.current?.({
        type: 'rpg_client:resume',
        roomCode: cur.roomCode,
        clientToken: cur.clientToken,
      });
    } else {
      sendRef.current?.({ type: 'rpg_client:auto_resume' });
    }
  }, []);

  const { connected, send } = useRpgSocket(handleMessage, handleReconnect);
  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  useEffect(() => {
    if (connected && !autoResumeTriedRef.current) {
      autoResumeTriedRef.current = true;
      send({ type: 'rpg_client:auto_resume' });
    }
  }, [connected, send]);

  const movePreference = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target > 2) return;
    setPreferences((prev) => {
      const next = [...prev] as [PublicRoleClass, PublicRoleClass, PublicRoleClass];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const code = roomCodeInput.trim().toUpperCase();
    const name = studentNameInput.trim();
    if (!code) {
      setErrorMsg('Introduce el código de sala que te indicó el profesor.');
      return;
    }
    if (name.length < 2) {
      setErrorMsg('Escribe tu nombre (al menos 2 caracteres).');
      return;
    }
    send({
      type: 'rpg_client:join',
      roomCode: code,
      studentName: name,
      preferences,
    });
  };

  const handleLeave = async () => {
    await clearRpgClientCookie();
    setSession(null);
    setState(null);
    setErrorMsg(null);
    setToast(null);
  };

  const publicCatalog = getPublicClassCatalog();

  // JOIN SCREEN (strictly ONLY the 3 public classes — NO mention of hidden role!)
  if (!session || !state) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
        <header className="bg-white border-b border-[#E2E8F0] px-4 h-16 flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] px-3 inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#0F172A] rounded-lg cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Menú
          </button>
          <span className="text-sm font-bold text-[#0F172A]">Aventura de Rol · Alumno</span>
          <ProjectorToggleButton compactLabel />
        </header>

        <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-8">
          {checkingResume && !errorMsg ? (
            <div className="py-20 text-center text-sm text-[#475569] flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin" />
              Conectando con el aula…
            </div>
          ) : (
            <form
              onSubmit={handleJoin}
              className="bg-white border border-[#E2E8F0] rounded-2xl p-6 md:p-8 shadow-sm space-y-6"
            >
              <div>
                <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">
                  Únete a la expedición
                </h1>
                <p className="text-sm text-[#475569] mt-1">
                  Indica el código de la sala, tu nombre y el orden en que prefieres las tres clases.
                </p>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="rpg-room-code-input"
                    className="block text-xs font-semibold text-[#334155] mb-1.5"
                  >
                    Código de sala
                  </label>
                  <input
                    id="rpg-room-code-input"
                    type="text"
                    maxLength={6}
                    value={roomCodeInput}
                    onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                    placeholder="Ej.: AB12"
                    className="w-full border border-[#CBD5E1] rounded-xl px-3.5 py-2.5 text-base font-mono tracking-widest uppercase text-[#0F172A] bg-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="rpg-student-name-input"
                    className="block text-xs font-semibold text-[#334155] mb-1.5"
                  >
                    Tu nombre
                  </label>
                  <input
                    id="rpg-student-name-input"
                    type="text"
                    maxLength={28}
                    value={studentNameInput}
                    onChange={(e) => setStudentNameInput(e.target.value)}
                    placeholder="Ej.: Lucía"
                    className="w-full border border-[#CBD5E1] rounded-xl px-3.5 py-2.5 text-base text-[#0F172A] bg-white"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A]">
                    Orden de preferencia de clases
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Usa las flechas para ordenar tus opciones de la 1ª (tu favorita) a la 3ª. El profesor formará los equipos al comenzar.
                  </p>
                </div>

                <div className="space-y-3" data-testid="class-preference-list">
                  {preferences.map((clsId, idx) => {
                    const cls = CLASS_DEFINITIONS[clsId];
                    return (
                      <div
                        key={clsId}
                        className="p-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] flex items-start gap-3.5"
                      >
                        <div className="flex flex-col items-center gap-1 shrink-0 pt-0.5">
                          <span
                            className="w-7 h-7 rounded-full text-white text-xs font-bold font-mono flex items-center justify-center"
                            style={{ backgroundColor: cls.accent }}
                          >
                            {idx + 1}ª
                          </span>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => movePreference(idx, -1)}
                            aria-label={`Subir preferencia de ${cls.name}`}
                            className="p-1 rounded hover:bg-[#E2E8F0] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5 text-[#334155]" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === 2}
                            onClick={() => movePreference(idx, 1)}
                            aria-label={`Bajar preferencia de ${cls.name}`}
                            className="p-1 rounded hover:bg-[#E2E8F0] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5 text-[#334155]" />
                          </button>
                        </div>

                        <img
                          src={CLASS_ART[clsId]}
                          alt={`Emblema de ${cls.name}`}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 sm:w-16 sm:h-16 rounded-xl object-cover border border-[#E2E8F0] shrink-0 bg-white"
                        />

                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-[#0F172A]">
                              {cls.name}
                            </span>
                            <span className="text-xs text-[#64748B]">· {cls.shortLabel}</span>
                          </div>
                          <ul className="text-xs text-[#334155] space-y-0.5 leading-snug">
                            <li>
                              <strong className="text-[#047857]">Ventaja:</strong>{' '}
                              {cls.advantages[0]}
                            </li>
                            <li>
                              <strong className="text-[#B45309]">Desventaja:</strong>{' '}
                              {cls.disadvantages[0]}
                            </li>
                          </ul>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {/* Guarantee catalog reference is used cleanly */}
                <p className="text-[11px] text-[#64748B]">
                  Clases disponibles: {publicCatalog.map((c) => c.name).join(', ')}.
                </p>
              </div>

              <button
                type="submit"
                disabled={!connected}
                className="min-h-[48px] w-full bg-[#B45309] hover:bg-[#92400E] disabled:bg-[#94A3B8] text-white font-semibold py-3 px-6 rounded-xl text-sm cursor-pointer transition-colors"
              >
                {connected ? 'Entrar en la sala' : 'Conectando con el servidor…'}
              </button>
            </form>
          )}
        </main>
      </div>
    );
  }

  // WAITING LOBBY (Zero mention of any hidden role!)
  if (state.phase === 'lobby' || !state.team) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
        <header className="bg-white border-b border-[#E2E8F0] px-4 h-16 flex items-center justify-between">
          <span className="text-sm font-bold text-[#0F172A]">Sala {state.roomCode}</span>
          <div className="flex items-center gap-3">
            <ProjectorToggleButton compactLabel />
            <button
              type="button"
              onClick={() => void handleLeave()}
              className="text-xs font-medium text-[#64748B] hover:text-[#DC2626] cursor-pointer"
            >
              Salir
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-2xl p-8 text-center space-y-5 shadow-sm">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#0F172A]">
                ¡Estás dentro, {state.studentName}!
              </h1>
              <p className="text-sm text-[#475569] mt-1.5">
                Esperando a que el profesor inicie la partida y asigne los equipos.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-left space-y-1.5 text-xs text-[#334155]">
              <div className="font-semibold text-[#0F172A]">Tu orden de preferencia:</div>
              <div>
                {state.preferences
                  .map((p, idx) => `${idx + 1}. ${CLASS_DEFINITIONS[p].name}`)
                  .join(' · ')}
              </div>
              <div className="text-[#64748B] pt-1">
                Alumnos conectados en sala: <span className="font-mono font-bold">{state.waitingCount}</span>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // ACTIVE PLAY OR FINISHED SCREEN
  const { team } = state;
  const page = team.currentPage;
  const myRole = state.myRoleClass ? CLASS_DEFINITIONS[state.myRoleClass] : null;
  const myVote = team.votes[state.studentId] ?? null;
  const hpPct = Math.max(0, Math.min(100, (team.hp / Math.max(1, team.maxHp)) * 100));
  const isFinished = team.status === 'ended' || team.status === 'defeated';

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Sticky top bar keeping <= 15% mobile height */}
      <header className="bg-white border-b border-[#E2E8F0] px-4 py-2.5 sticky top-0 z-20">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-7 h-7 rounded-full text-white text-[11px] font-bold flex items-center justify-center shrink-0"
              style={{ backgroundColor: team.color }}
            >
              {team.name.slice(0, 1)}
            </span>
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#0F172A] truncate">{team.name}</div>
              <div className="text-[11px] text-[#64748B] truncate">
                {myRole ? myRole.name : ''} · Sala {state.roomCode}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <SessionTimerBadge timer={state.timer} compact />
            <div className="text-right">
              <div className="text-xs font-mono tabular-nums font-bold text-[#0F172A]">
                {team.hp}/{team.maxHp} PV
              </div>
              <div className="w-20 h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden mt-0.5">
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${hpPct}%`,
                    backgroundColor:
                      hpPct > 50 ? '#059669' : hpPct > 25 ? '#D97706' : '#DC2626',
                  }}
                />
              </div>
            </div>
            {team.shieldActive && (
              <span
                title="Escudo de Hierro activo"
                className="w-7 h-7 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF] flex items-center justify-center"
              >
                <Shield className="w-4 h-4" />
              </span>
            )}
            <ProjectorToggleButton />
            <SoundToggleButton compact />
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-5 space-y-5">
        {/* Silence Penalty Mini-Game Overlay (only shown to the penalized student) */}
        {state.activeSilencePenalty && (
          <SilencePenaltyGame
            overlay
            penalty={state.activeSilencePenalty}
            onComplete={(passed) => {
              playRpgSound(passed ? 'silence_pass' : 'silence_fail');
              send({
                type: 'rpg_client:silence_result',
                roomCode: session.roomCode,
                clientToken: session.clientToken,
                penaltyId: state.activeSilencePenalty!.id,
                passed,
              });
            }}
          />
        )}

        {/* Private Hidden Role Reveal for Rogue */}
        {state.isHiddenRole && state.myRoleClass === 'picaro' && (
          <section
            data-testid="secret-role-banner"
            className="bg-[#FFF7ED] border border-[#FDBA74] rounded-2xl p-4 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src={CLASS_ART.picaro}
                  alt="Emblema del rol oculto Pícaro"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-cover border border-[#FDBA74] shrink-0"
                />
                <div>
                  <h2 className="text-sm font-bold text-[#9A3412]">
                    Rol secreto asignado: Pícaro
                  </h2>
                  <p className="text-xs text-[#7C2D12]">
                    Nadie conocía la existencia de este rol antes de comenzar.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSecretBannerOpen((v) => !v)}
                className="text-xs font-medium text-[#9A3412] underline cursor-pointer shrink-0"
              >
                {secretBannerOpen ? 'Ocultar' : 'Ver detalles'}
              </button>
            </div>
            {secretBannerOpen && (
              <div className="text-xs text-[#7C2D12] space-y-1 pt-1 border-t border-[#FED7AA]">
                <div>
                  <strong>Ventajas:</strong> Sombra Sigilosa (retrocede una sala para escapar de trampas) y Ganzúa Maestra (descarta una opción peligrosa).
                </div>
                <div>
                  <strong>Desventajas:</strong> Las curaciones directas del Sanador recuperan algo menos de salud, y fallar tras usar Ganzúa cuesta 5 PV extra.
                </div>
              </div>
            )}
          </section>
        )}

        {/* Pause / Error / Toast notifications */}
        {state.phase === 'paused' && (
          <div className="p-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-sm font-medium text-[#92400E] text-center">
            La partida está en pausa por el profesor.
          </div>
        )}
        {errorMsg && (
          <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)} className="underline cursor-pointer">
              Cerrar
            </button>
          </div>
        )}
        {toast && (
          <div
            className={`p-3 rounded-xl text-xs border flex items-center justify-between gap-2 ${
              toast.tone === 'danger'
                ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                : toast.tone === 'good'
                  ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
                  : toast.tone === 'warning'
                    ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                    : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E40AF]'
            }`}
          >
            <span>{toast.text}</span>
            <button type="button" onClick={() => setToast(null)} className="underline cursor-pointer shrink-0">
              OK
            </button>
          </div>
        )}

        {/* Current Room Card */}
        <article className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-sm">
          {page.hasPicture && !roomImageFailed ? (
            <img
              src={`/api/rpg/rooms/${encodeURIComponent(state.roomCode)}/image/${encodeURIComponent(page.id)}`}
              alt={page.title || 'Ilustración de la sala actual'}
              referrerPolicy="no-referrer"
              onError={() => setRoomImageFailed(true)}
              className="w-full max-h-80 object-cover bg-[#F1F5F9]"
            />
          ) : (
            <div className="h-20 bg-gradient-to-r from-[#FEF3C7]/60 via-[#F8FAFC] to-[#E2E8F0]/50 flex items-center px-6 gap-3 text-[#B45309]">
              <Compass className="w-5 h-5 opacity-80" />
              <span className="text-xs font-medium text-[#64748B]">
                {state.storyTitle}
              </span>
            </div>
          )}

          <div className="p-6 space-y-4">
            {isFinished && (
              <div
                className={`p-3.5 rounded-xl border text-sm font-bold flex items-center gap-2 ${
                  team.status === 'ended'
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                    : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                }`}
              >
                <Trophy className="w-4 h-4 shrink-0" />
                {team.status === 'ended'
                  ? '¡Aventura finalizada! Habéis llegado a un desenlace.'
                  : 'Vuestro equipo se quedó sin puntos de vida.'}
              </div>
            )}

            {page.title && (
              <h1 className="text-xl md:text-2xl font-bold text-[#0F172A] tracking-tight">
                {page.title}
              </h1>
            )}

            <p className="text-sm md:text-base text-[#334155] leading-relaxed whitespace-pre-line">
              {page.text || 'Observad el entorno y decidid qué camino tomará el equipo.'}
            </p>

            {/* Last Challenge Feedback */}
            {team.lastChallengeResult && !team.activeChallenge && (
              <div
                className={`p-3.5 rounded-xl border text-xs leading-relaxed ${
                  team.lastChallengeResult.passed
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                    : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                }`}
              >
                <strong className="block mb-0.5">
                  {team.lastChallengeResult.passed
                    ? `Prueba superada: ${team.lastChallengeResult.title}`
                    : `Prueba fallada: ${team.lastChallengeResult.title}`}
                </strong>
                {team.lastChallengeResult.message}
              </div>
            )}

            {/* Arcane Hints from Mage */}
            {team.hints.length > 0 && (
              <div className="p-3.5 rounded-xl bg-[#F5F3FF] border border-[#DDD6FE] space-y-1">
                <div className="text-xs font-bold text-[#6D28D9]">
                  Pista de Visión Rúnica
                </div>
                {team.hints.map((h, hi) => (
                  <p key={hi} className="text-xs text-[#4C1D95] leading-snug">
                    {h}
                  </p>
                ))}
              </div>
            )}

            {/* Active Aptitude Challenge */}
            {!isFinished && team.activeChallenge && (
              <div
                data-testid="active-challenge-panel"
                className="pt-3 border-t border-[#E2E8F0] space-y-3"
              >
                <div className="p-4 rounded-xl bg-[#FFF7ED] border border-[#FDBA74] space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#9A3412]">
                      Prueba de aptitud · {team.activeChallenge.subject}
                    </span>
                    <span className="font-mono text-[#B45309]">
                      Fallo: {team.activeChallenge.failureHpDelta} PV
                    </span>
                  </div>
                  <div className="text-sm font-bold text-[#0F172A]">
                    {team.activeChallenge.title}
                  </div>
                  <p className="text-sm text-[#334155] leading-relaxed">
                    {team.activeChallenge.question}
                  </p>
                </div>

                <div className="flex items-center justify-between text-xs text-[#64748B]">
                  <span className="font-semibold text-[#0F172A]">
                    Votad la respuesta correcta:
                  </span>
                  <span>
                    {state.voteMode === 'any'
                      ? 'Un clic responde'
                      : `Se necesitan ${team.votesNeeded} voto${team.votesNeeded === 1 ? '' : 's'}`}
                  </span>
                </div>

                <div className="space-y-2">
                  {team.activeChallenge.options.map((optText, optIdx) => {
                    const eliminated =
                      team.eliminatedChallengeOptionIndices.includes(optIdx);
                    const voters = team.members.filter(
                      (m) => team.challengeVotes[m.id] === optIdx,
                    );
                    const isMine = team.challengeVotes[state.studentId] === optIdx;
                    return (
                      <button
                        key={optIdx}
                        type="button"
                        disabled={eliminated || state.phase !== 'playing'}
                        onClick={() => {
                          playRpgSound('vote');
                          send({
                            type: 'rpg_client:answer_challenge',
                            roomCode: session.roomCode,
                            clientToken: session.clientToken,
                            optionIndex: optIdx,
                          });
                        }}
                        className={`w-full min-h-[46px] text-left px-4 py-2.5 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                          eliminated
                            ? 'bg-[#F8FAFC] border-[#E2E8F0] text-[#94A3B8] line-through cursor-not-allowed'
                            : isMine
                              ? 'bg-[#FFF7ED] border-[#EA580C] text-[#0F172A] cursor-pointer'
                              : 'bg-white border-[#CBD5E1] hover:border-[#EA580C] hover:bg-[#FFF7ED]/50 text-[#0F172A] cursor-pointer'
                        }`}
                      >
                        <span className="text-sm font-semibold">{optText}</span>
                        <span className="text-xs font-mono shrink-0 flex items-center gap-1.5 text-[#475569]">
                          {eliminated ? (
                            <span className="text-[#9A3412]">Descartada</span>
                          ) : (
                            <>
                              {isMine && <Check className="w-4 h-4 text-[#EA580C]" />}
                              {voters.length > 0 && (
                                <span>
                                  {voters.length}/{team.votesNeeded}
                                </span>
                              )}
                            </>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Choices / Adjacent Grid Movement */}
            {!isFinished && !team.activeChallenge && team.movementOptions.length > 0 && (
              <div className="pt-3 border-t border-[#E2E8F0] space-y-2.5">
                <div className="flex items-center justify-between text-xs text-[#64748B]">
                  <span className="font-semibold text-[#0F172A]">
                    ¿Hacia qué sala adyacente avanza el equipo?
                  </span>
                  <span>
                    {state.voteMode === 'any'
                      ? 'Un clic avanza al equipo'
                      : `Se necesitan ${team.votesNeeded} voto${team.votesNeeded === 1 ? '' : 's'} para avanzar`}
                  </span>
                </div>

                {team.movementOptions.map((ch) => {
                  const eliminated = team.eliminatedChoiceIds.includes(ch.id);
                  const voters = team.members.filter(
                    (m) => team.votes[m.id] === ch.id,
                  );
                  const isMine = myVote === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      disabled={eliminated || state.phase !== 'playing'}
                      onClick={() => {
                        playRpgSound('vote');
                        send({
                          type: 'rpg_client:vote',
                          roomCode: session.roomCode,
                          clientToken: session.clientToken,
                          choiceId: ch.id,
                        });
                      }}
                      className={`w-full min-h-[48px] text-left px-4 py-3 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                        eliminated
                          ? 'bg-[#F8FAFC] border-[#E2E8F0] text-[#94A3B8] line-through cursor-not-allowed'
                          : isMine
                            ? 'bg-[#FFFBEB] border-[#B45309] text-[#0F172A] cursor-pointer'
                            : 'bg-white border-[#CBD5E1] hover:border-[#B45309] hover:bg-[#FFFBEB]/40 text-[#0F172A] cursor-pointer'
                      }`}
                    >
                      <span className="text-sm font-semibold">{ch.text}</span>
                      <span className="text-xs font-mono shrink-0 flex items-center gap-1.5 text-[#475569]">
                        {eliminated ? (
                          <span className="inline-flex items-center gap-1 text-[#9A3412]">
                            <EyeOff className="w-3.5 h-3.5" />
                            Descartada
                          </span>
                        ) : (
                          <>
                            {isMine && <Check className="w-4 h-4 text-[#B45309]" />}
                            {voters.length > 0 && (
                              <span>
                                {voters.length}/{team.votesNeeded}
                              </span>
                            )}
                          </>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </article>

        {/* My Class Powers & Teammates */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {myRole && !isFinished && (
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-3">
                <img
                  src={CLASS_ART[myRole.id]}
                  alt={myRole.name}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-lg object-cover border border-[#E2E8F0]"
                />
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A]">
                    Tus poderes · {myRole.name}
                  </h2>
                  <p className="text-[11px] text-[#64748B]">
                    Úsalos estratégicamente con tu equipo.
                  </p>
                </div>
              </div>
              <div className="space-y-2">
                {myRole.powers.map((pow) => {
                  const left = team.powersRemaining[pow.id] ?? 0;
                  const disabled =
                    left <= 0 ||
                    state.phase !== 'playing' ||
                    (pow.id === 'sombra_sigilosa' && !team.canGoBack) ||
                    (pow.id === 'escudo' && team.shieldActive) ||
                    (pow.id === 'plegaria' && team.hp >= team.maxHp);
                  return (
                    <button
                      key={pow.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        playRpgSound('power');
                        send({
                          type: 'rpg_client:use_power',
                          roomCode: session.roomCode,
                          clientToken: session.clientToken,
                          powerId: pow.id,
                        });
                      }}
                      className="w-full text-left p-3 rounded-xl border border-[#E2E8F0] hover:border-[#B45309] disabled:opacity-50 disabled:cursor-not-allowed bg-[#F8FAFC] flex items-start gap-2.5 cursor-pointer transition-colors"
                    >
                      <span style={{ color: myRole.accent }} className="mt-0.5">
                        {getPowerIcon(pow.id)}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#0F172A]">
                            {pow.name}
                          </span>
                          <span className="text-[11px] font-mono text-[#64748B] shrink-0">
                            {left} uso{left === 1 ? '' : 's'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#475569] mt-0.5 leading-snug">
                          {pow.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 space-y-3">
            <h2 className="text-sm font-bold text-[#0F172A]">Integrantes del equipo</h2>
            <ul className="space-y-2">
              {team.members.map((m) => {
                const cls =
                  m.roleClass === 'oculto' ? null : CLASS_DEFINITIONS[m.roleClass];
                return (
                  <li
                    key={m.id}
                    className="flex items-center justify-between text-xs border-b border-[#F1F5F9] last:border-b-0 pb-1.5 last:pb-0"
                  >
                    <span className="font-semibold text-[#0F172A]">
                      {m.name}
                      {m.id === state.studentId ? ' (tú)' : ''}
                      {!m.connected && (
                        <span className="ml-1 font-normal text-[#DC2626]">· offline</span>
                      )}
                    </span>
                    <span
                      className="font-medium"
                      style={{ color: cls?.accent ?? '#64748B' }}
                    >
                      {cls?.name ?? 'Desconocido'}
                    </span>
                  </li>
                );
              })}
            </ul>
            <div className="pt-2 border-t border-[#E2E8F0] text-[11px] text-[#64748B]">
              Salas descubiertas: <span className="font-mono font-bold">{team.visitedTrail.length}</span> · Trampas: <span className="font-mono font-bold">{team.trapsTriggered}</span>
            </div>
          </div>
        </section>

        {/* Team Chat (strictly private to team members) */}
        <section>
          <TeamChatPanel
            teamName={team.name}
            messages={team.chatMessages}
            currentStudentId={state.studentId}
            disabled={state.phase === 'paused'}
            onSendMessage={(text) => {
              playRpgSound('chat_send');
              send({
                type: 'rpg_client:chat',
                roomCode: session.roomCode,
                clientToken: session.clientToken,
                text,
              });
            }}
          />
        </section>

        {/* Fog-of-war personal mini-map + Visited Trail */}
        <section className="space-y-3">
          {team.fogMap && (
            <StudentMiniMap fogMap={team.fogMap} teamColor={team.color} />
          )}
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 space-y-2">
            <h2 className="text-xs font-bold text-[#0F172A]">Recorrido del equipo</h2>
            <p className="text-xs text-[#475569] leading-relaxed">
              {team.visitedTrail.map((item) => item.label).join(' → ')}
            </p>
          </div>
        </section>

        {/* Ranking when finished */}
        {isFinished && state.ranking.length > 0 && (
          <section className="bg-white border border-[#E2E8F0] rounded-2xl p-4 space-y-2.5">
            <h2 className="text-sm font-bold text-[#0F172A]">Clasificación actual</h2>
            <ul className="divide-y divide-[#E2E8F0]">
              {state.ranking.map((r, idx) => (
                <li
                  key={r.teamId}
                  className="py-2 flex items-center justify-between text-xs gap-2"
                >
                  <span className="font-semibold text-[#0F172A] truncate">
                    {idx + 1}. {r.teamName}
                  </span>
                  <span className="font-mono tabular-nums text-[#475569] shrink-0">
                    {r.hp}/{r.maxHp} PV · {r.visitedCount} salas
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
