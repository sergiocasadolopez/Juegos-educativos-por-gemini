import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ProjectorToggleButton } from '../ProjectorMode';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  Megaphone,
  Trophy,
  Users,
} from 'lucide-react';
import {
  computeDisplayedTeamRemainingSec,
  formatClockEscape,
  formatPenaltyLabel,
  pluralizeEs,
} from '../../escape/escapeLogic';
import { useEscapeSocket } from '../../escape/escapeSocket';
import type {
  EscapeClientLockBundle,
  EscapeLockAttemptFeedback,
  EscapeLockSubmission,
  EscapeRoomStateDTO,
  EscapeServerToClientMessage,
  EscapeTimerDTO,
} from '../../escape/protocol';
import { EscapeLockBoard } from './EscapeLockBoard';

interface EscapeClientProps {
  initialRoomCode?: string;
  onBack: () => void;
}

export function EscapeClient({ initialRoomCode = '', onBack }: EscapeClientProps) {
  const [roomInput, setRoomInput] = useState(initialRoomCode.toUpperCase());
  const [teamInput, setTeamInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [kickedReason, setKickedReason] = useState<string | null>(null);

  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [clientToken, setClientToken] = useState<string | null>(null);
  const [teamId, setTeamId] = useState<string | null>(null);
  const [teamName, setTeamName] = useState<string | null>(null);
  const [roomState, setRoomState] = useState<EscapeRoomStateDTO | null>(null);
  const [bundle, setBundle] = useState<EscapeClientLockBundle>({
    locks: [],
    unlockedExplanations: {},
  });
  const [viewingLockIdx, setViewingLockIdx] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);
  const [canSubmit, setCanSubmit] = useState(false);
  const [localFeedback, setLocalFeedback] = useState<
    Record<string, EscapeLockAttemptFeedback>
  >({});
  const [penaltyFlash, setPenaltyFlash] = useState<{ amount: number; id: number } | null>(
    null,
  );

  const autoResumedRef = useRef(false);
  const submissionRef = useRef<(() => EscapeLockSubmission | null) | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  const triggerPenaltyFlash = useCallback((amount: number) => {
    if (amount <= 0) return;
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    setPenaltyFlash({ amount, id: Date.now() });
    flashTimerRef.current = window.setTimeout(() => {
      setPenaltyFlash(null);
      flashTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  const myTeam = useMemo(() => {
    if (!roomState || !teamId) return null;
    return roomState.teams.find((t) => t.id === teamId) ?? null;
  }, [roomState, teamId]);

  const handleServerMessage = useCallback((msg: EscapeServerToClientMessage) => {
    switch (msg.type) {
      case 'error':
        setErrorMsg(msg.message);
        setSubmitting(false);
        break;
      case 'kicked':
        setKickedReason(msg.reason);
        setRoomCode(null);
        setClientToken(null);
        setTeamId(null);
        setRoomState(null);
        break;
      case 'client:no_session':
        break;
      case 'client:joined':
        setRoomCode(msg.roomCode);
        setClientToken(msg.clientToken);
        setTeamId(msg.teamId);
        setTeamName(msg.teamName);
        setRoomState(msg.state);
        setBundle(msg.bundle);
        setErrorMsg(null);
        setKickedReason(null);
        fetch('/api/escape/session/bind-client', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            roomCode: msg.roomCode,
            clientToken: msg.clientToken,
          }),
        }).catch(() => {});
        break;
      case 'client:bundle':
        setBundle(msg.bundle);
        break;
      case 'client:attempt_result':
        setSubmitting(false);
        setLocalFeedback((prev) => ({ ...prev, [msg.lockId]: msg.feedback }));
        if (!msg.feedback.ok && msg.feedback.penaltyAddedSec) {
          triggerPenaltyFlash(msg.feedback.penaltyAddedSec);
        }
        break;
      case 'client:hint_revealed':
        if (msg.penaltyAddedSec > 0) {
          triggerPenaltyFlash(msg.penaltyAddedSec);
        }
        break;
      case 'room:state':
        setRoomState(msg.state);
        break;
      case 'timer:tick':
        setRoomState((prev) =>
          prev ? { ...prev, timer: msg.timer as EscapeTimerDTO } : prev,
        );
        break;
    }
  }, [triggerPenaltyFlash]);

  const handleReconnect = useCallback(() => {
    if (roomCode && clientToken) {
      send({ type: 'client:resume', roomCode, clientToken });
    } else {
      send({ type: 'client:auto_resume' });
    }
  }, [roomCode, clientToken]); // eslint-disable-line react-hooks/exhaustive-deps

  const { connected, send } = useEscapeSocket(handleServerMessage, handleReconnect);

  useEffect(() => {
    if (connected && !autoResumedRef.current && !initialRoomCode) {
      autoResumedRef.current = true;
      send({ type: 'client:auto_resume' });
    }
  }, [connected, initialRoomCode, send]);

  // Automatically jump to the newest unlocked lock when team solves the current one
  useEffect(() => {
    if (!myTeam) return;
    if (myTeam.currentLockIdx < bundle.locks.length) {
      setViewingLockIdx(myTeam.currentLockIdx);
    }
  }, [myTeam?.currentLockIdx, bundle.locks.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const code = roomInput.trim().toUpperCase();
    const name = teamInput.trim();
    if (code.length < 4) {
      setErrorMsg('Introduce el código de sala de 4 caracteres.');
      return;
    }
    if (name.length < 2) {
      setErrorMsg('Escribe el nombre de tu equipo (mínimo 2 caracteres).');
      return;
    }
    send({ type: 'client:join', roomCode: code, teamName: name });
  };

  const handleAttemptLock = (lockId: string, submission: EscapeLockSubmission) => {
    if (!roomCode || !clientToken || submitting) return;
    setErrorMsg(null);
    setSubmitting(true);
    send({
      type: 'client:attempt_lock',
      roomCode,
      clientToken,
      lockId,
      submission,
    });
  };

  const handleRequestHint = (lockId: string) => {
    if (!roomCode || !clientToken) return;
    setErrorMsg(null);
    send({ type: 'client:request_hint', roomCode, clientToken, lockId });
  };

  const handleLeave = () => {
    fetch('/api/escape/session/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'client' }),
    }).catch(() => {});
    setRoomCode(null);
    setClientToken(null);
    setTeamId(null);
    setRoomState(null);
    setLocalFeedback({});
  };

  const activeLock = bundle.locks[viewingLockIdx] ?? null;
  const activeLockState =
    activeLock && myTeam
      ? myTeam.lockStates.find((ls) => ls.lockId === activeLock.id) ?? null
      : null;

  const displayedRemainingSec =
    roomState && myTeam
      ? computeDisplayedTeamRemainingSec(myTeam, roomState.timer.remainingSec)
      : roomState
        ? roomState.timer.remainingSec
        : 0;
  const isTeamTimedOut = Boolean(
    myTeam && !myTeam.escaped && (myTeam.timedOut || (roomState?.phase === 'playing' && displayedRemainingSec <= 0)),
  );
  const isViewingCurrentUnsolved = Boolean(
    myTeam &&
      activeLock &&
      !myTeam.escaped &&
      !isTeamTimedOut &&
      viewingLockIdx === myTeam.currentLockIdx,
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      {/* Compact Header */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-2xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={roomState ? handleLeave : onBack}
            className="min-h-[40px] inline-flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            {roomState ? 'Salir' : 'Inicio'}
          </button>

          {roomState && (
            <div className="flex items-center gap-2.5">
              {roomState.phase === 'playing' && (
                <>
                  {penaltyFlash && (
                    <span
                      key={penaltyFlash.id}
                      role="status"
                      aria-live="polite"
                      className="font-mono text-sm font-extrabold tabular-nums text-rose-600 animate-pulse"
                    >
                      -{penaltyFlash.amount}s
                    </span>
                  )}
                  <span
                    data-testid="escape-client-timer"
                    aria-label="Tiempo restante del equipo"
                    className={`inline-flex items-center gap-1.5 font-mono text-base font-bold tabular-nums transition-colors ${
                      displayedRemainingSec <= 120 || penaltyFlash
                        ? 'text-rose-600'
                        : 'text-teal-700'
                    }`}
                  >
                    <Clock className="w-4 h-4" aria-hidden="true" />
                    {formatClockEscape(displayedRemainingSec)}
                  </span>
                </>
              )}
              <span className="text-xs font-medium text-slate-500 truncate max-w-[140px]">
                {teamName}
              </span>
            </div>
          )}
          <ProjectorToggleButton />
        </div>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-5 pb-28 sm:pb-8 space-y-4">
        {kickedReason && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {kickedReason}
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900">
            {errorMsg}
          </div>
        )}

        {/* JOIN SCREEN */}
        {!roomState && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5 mt-6">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight">
                Entrar a la Sala de Escape
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Introduce el código que proyecta el profesor y el nombre de vuestro equipo.
              </p>
            </div>

            <form onSubmit={handleJoin} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="escape-join-code" className="block text-sm font-semibold">
                  Código de sala
                </label>
                <input
                  id="escape-join-code"
                  type="text"
                  autoCapitalize="characters"
                  autoComplete="off"
                  value={roomInput}
                  onChange={(e) => setRoomInput(e.target.value.toUpperCase().slice(0, 6))}
                  placeholder="Ej.: K4M9"
                  className="w-full min-h-[52px] rounded-xl border border-slate-300 bg-slate-50 px-4 font-mono text-2xl font-bold tracking-[0.22em] text-center uppercase outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="escape-join-team" className="block text-sm font-semibold">
                  Nombre del equipo
                </label>
                <input
                  id="escape-join-team"
                  type="text"
                  maxLength={32}
                  value={teamInput}
                  onChange={(e) => setTeamInput(e.target.value)}
                  placeholder="Ej.: Equipo Curie"
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-slate-50 px-4 text-base outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                />
              </div>

              <button
                type="submit"
                disabled={!connected}
                className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 text-base font-bold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer transition"
              >
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                {connected ? 'Entrar a la sala' : 'Conectando...'}
              </button>
            </form>
          </div>
        )}

        {/* LOBBY WAITING */}
        {roomState && roomState.phase === 'lobby' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm text-center space-y-4 mt-6">
            <Users className="w-10 h-10 text-teal-600 mx-auto" aria-hidden="true" />
            <h1 className="text-xl font-bold">¡Equipo conectado!</h1>
            <p className="text-sm text-slate-600">
              Estáis en la sala <span className="font-mono font-bold">{roomState.roomCode}</span> ·{' '}
              {roomState.packMeta.title}. Esperad a que el profesor inicie la cuenta atrás.
            </p>
            <div className="text-xs font-mono text-slate-500 pt-2">
              {pluralizeEs(roomState.packMeta.totalLocks, 'candado', 'candados')} · Duración{' '}
              {formatClockEscape(roomState.timer.durationSec)}
            </div>
          </div>
        )}

        {/* ACTIVE TEACHER NOTICE */}
        {roomState && roomState.notice && (
          <div
            role="status"
            className="rounded-xl border border-teal-300 bg-teal-50 px-4 py-3 text-sm text-teal-950 flex items-start gap-2.5"
          >
            <Megaphone className="w-4 h-4 mt-0.5 shrink-0 text-teal-700" aria-hidden="true" />
            <div>
              <span className="font-bold">Aviso del profesor: </span>
              {roomState.notice.text}
            </div>
          </div>
        )}

        {/* PLAYING SCREEN */}
        {roomState && roomState.phase === 'playing' && myTeam && !myTeam.escaped && !isTeamTimedOut && (
          <>
            {/* Lock Chain Progress Strip */}
            <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm">
              <div className="flex items-center justify-between text-xs text-slate-600 mb-2 px-1">
                <span className="font-semibold">
                  Progreso: {myTeam.solvedCount}/{myTeam.totalLocks} candados
                </span>
                <span
                  className={`font-mono tabular-nums ${
                    myTeam.totalPenaltySec > 0 ? 'font-semibold text-rose-600' : ''
                  }`}
                >
                  {myTeam.totalPenaltySec > 0
                    ? `${formatPenaltyLabel(myTeam.totalPenaltySec)} penal.`
                    : 'Sin penalización'}
                </span>
              </div>
              <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                {bundle.locks.map((lk, idx) => {
                  const st = myTeam.lockStates[idx];
                  const solved = Boolean(st?.solved);
                  const unlocked = solved || idx === myTeam.currentLockIdx;
                  const active = idx === viewingLockIdx;
                  return (
                    <button
                      key={lk.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => unlocked && setViewingLockIdx(idx)}
                      className={`min-h-[44px] rounded-xl border text-xs font-mono font-bold flex flex-col items-center justify-center transition ${
                        active
                          ? 'border-teal-600 bg-teal-700 text-white'
                          : solved
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 cursor-pointer'
                            : unlocked
                              ? 'border-teal-300 bg-teal-50 text-teal-900 cursor-pointer'
                              : 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1">
                        {solved ? (
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : unlocked ? (
                          <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Lock className="w-3 h-3" aria-hidden="true" />
                        )}
                        {idx + 1}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {roomState.timer.paused && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-medium text-amber-900">
                El profesor ha pausado el tiempo momentáneamente.
              </div>
            )}

            {activeLock && activeLockState && (
              <EscapeLockBoard
                lock={activeLock}
                lockIndex={viewingLockIdx}
                totalLocks={bundle.locks.length}
                solved={activeLockState.solved}
                attempts={activeLockState.attempts}
                wrongAttempts={activeLockState.wrongAttempts}
                penaltySec={activeLockState.penaltySec}
                lastFeedback={
                  localFeedback[activeLock.id] ?? activeLockState.lastFeedback
                }
                unlockedExplanation={bundle.unlockedExplanations[activeLock.id]}
                submitting={submitting}
                submissionRef={submissionRef}
                onCanSubmitChange={setCanSubmit}
                onSubmit={(sub) => handleAttemptLock(activeLock.id, sub)}
                onRequestHint={() => handleRequestHint(activeLock.id)}
              />
            )}
          </>
        )}

        {/* ESCAPED / TIMED OUT / FINISHED SUMMARY */}
        {roomState && myTeam && (myTeam.escaped || isTeamTimedOut || roomState.phase === 'finished') && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5 mt-2">
            <div className="text-center space-y-2">
              {myTeam.escaped ? (
                <Trophy className="w-12 h-12 text-teal-600 mx-auto" aria-hidden="true" />
              ) : (
                <Clock className="w-12 h-12 text-rose-500 mx-auto" aria-hidden="true" />
              )}
              <h1 className="text-2xl font-extrabold tracking-tight">
                {myTeam.escaped ? '¡Sala completada!' : 'Tiempo agotado'}
              </h1>
              <p className="text-sm text-slate-600">
                {myTeam.escaped
                  ? 'Habéis abierto todos los candados antes del final.'
                  : roomState.phase === 'playing'
                    ? `Habéis resuelto ${myTeam.solvedCount} de ${myTeam.totalLocks} candados. Esperad a que termine el resto de equipos.`
                    : `Habéis resuelto ${myTeam.solvedCount} de ${myTeam.totalLocks} candados.`}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Tiempo restante</div>
                <div className="font-mono text-lg font-bold tabular-nums mt-0.5">
                  {formatClockEscape(displayedRemainingSec)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Penalización</div>
                <div
                  className={`font-mono text-lg font-bold tabular-nums mt-0.5 ${
                    myTeam.totalPenaltySec > 0 ? 'text-rose-600' : ''
                  }`}
                >
                  {formatPenaltyLabel(myTeam.totalPenaltySec)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Pistas / Fallos</div>
                <div className="font-mono text-lg font-bold tabular-nums mt-0.5">
                  {myTeam.hintsUsed} / {myTeam.failedAttempts}
                </div>
              </div>
              <div className="rounded-xl bg-teal-50 border border-teal-200 p-3">
                <div className="text-xs text-teal-800">Puntuación</div>
                <div className="font-mono text-lg font-bold tabular-nums text-teal-900 mt-0.5">
                  {myTeam.score}
                </div>
              </div>
            </div>

            {roomState.phase === 'finished' && roomState.solutionReview && (
              <div className="space-y-2.5 pt-2 border-t border-slate-200">
                <h2 className="font-bold text-sm text-slate-800">
                  Repaso de soluciones
                </h2>
                {roomState.solutionReview.map((sol) => (
                  <div
                    key={sol.lockId}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm"
                  >
                    <div className="font-semibold">
                      {sol.index + 1}. {sol.title}
                    </div>
                    <div className="font-mono text-xs text-teal-800 mt-0.5">
                      {sol.solutionSummary}
                    </div>
                    {sol.explanation && (
                      <p className="text-xs text-slate-600 mt-1">{sol.explanation}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Mobile Sticky Bottom Submit Bar (<= 15% viewport height) */}
      {roomState &&
        roomState.phase === 'playing' &&
        isViewingCurrentUnsolved &&
        activeLock && (
          <div className="sm:hidden fixed bottom-0 inset-x-0 z-20 bg-white/95 backdrop-blur-sm border-t border-slate-200 px-4 py-3">
            <button
              type="button"
              disabled={submitting || !canSubmit}
              onClick={() => {
                const sub = submissionRef.current?.();
                if (sub) handleAttemptLock(activeLock.id, sub);
              }}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 text-base font-bold text-white hover:bg-teal-800 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <KeyRound className="w-4 h-4" aria-hidden="true" />
              {submitting ? 'Comprobando...' : 'Abrir candado'}
            </button>
          </div>
        )}
    </div>
  );
}
