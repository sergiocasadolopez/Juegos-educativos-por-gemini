import { useCallback, useEffect, useRef, useState } from 'react';
import { ProjectorToggleButton } from '../ProjectorMode';
import {
  ArrowLeft,
  CheckCircle2,
  Send,
  Timer,
} from 'lucide-react';
import {
  formatClockOrden,
  formatYearEs,
  roundTypeLabel,
  validateSubmission,
} from '../../orden/ordenLogic';
import { useOrdenSocket } from '../../orden/ordenSocket';
import type {
  OrdenPublicRound,
  OrdenRoomStateDTO,
  OrdenServerToClientMessage,
  OrdenSubmissionPayload,
} from '../../orden/protocol';
import {
  ClassifyBoard,
  ConnectBoard,
  OrderBoard,
  StudentDebriefComparison,
} from './OrdenMechanics';
import { TimelineBoard } from './OrdenTimelineBoard';

interface OrdenClientProps {
  onBack: () => void;
}

function getInitialRoomFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return (params.get('sala') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function initialDraftForRound(round: OrdenPublicRound): OrdenSubmissionPayload {
  if (round.type === 'order') {
    return { type: 'order', orderedIds: round.items.map((i) => i.id) };
  }
  if (round.type === 'classify') {
    return { type: 'classify', assignments: {} };
  }
  if (round.type === 'timeline') {
    return { type: 'timeline', placements: {} };
  }
  return { type: 'connect', links: {} };
}

export function OrdenClient({ onBack }: OrdenClientProps) {
  const [roomInput, setRoomInput] = useState(getInitialRoomFromUrl);
  const [teamNameInput, setTeamNameInput] = useState('');
  const [roomState, setRoomState] = useState<OrdenRoomStateDTO | null>(null);
  const [clientToken, setClientToken] = useState<string | null>(null);
  const [teamId, setTeamId] = useState<string | null>(null);
  const [teamName, setTeamName] = useState<string>('');
  const [draft, setDraft] = useState<OrdenSubmissionPayload | null>(null);
  const [draftRoundIdx, setDraftRoundIdx] = useState<number>(-1);
  const [submittedNotice, setSubmittedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoResumedRef = useRef(false);

  const bindClientCookie = useCallback(async (code: string, token: string) => {
    try {
      await fetch('/api/orden/session/bind-client', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomCode: code, clientToken: token }),
      });
    } catch {
      // Non-fatal
    }
  }, []);

  const syncDraftIfNewRound = useCallback(
    (state: OrdenRoomStateDTO, serverDraft?: OrdenSubmissionPayload | null) => {
      if (state.phase === 'playing' && state.currentRound) {
        if (serverDraft && serverDraft.type === state.currentRound.type) {
          setDraft(serverDraft);
          setDraftRoundIdx(state.currentRoundIdx);
          return;
        }
        setDraftRoundIdx((prevIdx) => {
          if (prevIdx !== state.currentRoundIdx) {
            setDraft(initialDraftForRound(state.currentRound!));
            setSubmittedNotice(false);
          }
          return state.currentRoundIdx;
        });
      }
    },
    [],
  );

  const handleServerMessage = useCallback(
    (msg: OrdenServerToClientMessage) => {
      switch (msg.type) {
        case 'client:joined':
          setClientToken(msg.clientToken);
          setTeamId(msg.teamId);
          setTeamName(msg.teamName);
          setRoomState(msg.state);
          setError(null);
          syncDraftIfNewRound(msg.state, msg.draft);
          void bindClientCookie(msg.roomCode, msg.clientToken);
          break;
        case 'client:no_session':
          break;
        case 'room:state':
          setRoomState(msg.state);
          syncDraftIfNewRound(msg.state);
          break;
        case 'timer:tick':
          setRoomState((prev) => (prev ? { ...prev, timer: msg.timer } : prev));
          break;
        case 'client:submit_ack':
          setSubmittedNotice(true);
          setError(null);
          break;
        case 'kicked':
          setRoomState(null);
          setClientToken(null);
          setTeamId(null);
          setError(msg.reason);
          break;
        case 'error':
          setError(msg.message);
          break;
      }
    },
    [bindClientCookie, syncDraftIfNewRound],
  );

  const { connected, send } = useOrdenSocket(handleServerMessage, () => {
    if (roomState && clientToken) {
      send({
        type: 'client:resume',
        roomCode: roomState.roomCode,
        clientToken,
      });
    } else {
      send({ type: 'client:auto_resume' });
    }
  });

  useEffect(() => {
    if (connected && !autoResumedRef.current) {
      autoResumedRef.current = true;
      send({ type: 'client:auto_resume' });
    }
  }, [connected, send]);

  const myTeam = roomState?.teams.find((t) => t.id === teamId) ?? null;
  const currentRound = roomState?.currentRound ?? null;

  const isDraftReady = () => {
    if (!currentRound || !draft) return false;
    if (currentRound.type === 'order' && draft.type === 'order') {
      return draft.orderedIds.length === currentRound.items.length;
    }
    if (currentRound.type === 'classify' && draft.type === 'classify') {
      return Object.keys(draft.assignments).length === currentRound.items.length;
    }
    if (currentRound.type === 'connect' && draft.type === 'connect') {
      return Object.keys(draft.links).length === currentRound.leftItems.length;
    }
    if (currentRound.type === 'timeline' && draft.type === 'timeline') {
      return currentRound.items.every((item) => {
        const val = draft.placements[item.id];
        return (
          typeof val === 'number' &&
          Number.isFinite(val) &&
          val >= currentRound.startYear &&
          val <= currentRound.endYear
        );
      });
    }
    return false;
  };

  const progressText = () => {
    if (!currentRound || !draft) return '';
    if (currentRound.type === 'order') return 'Lista completa';
    if (currentRound.type === 'classify' && draft.type === 'classify') {
      return `${Object.keys(draft.assignments).length}/${currentRound.items.length} clasificadas`;
    }
    if (currentRound.type === 'connect' && draft.type === 'connect') {
      return `${Object.keys(draft.links).length}/${currentRound.leftItems.length} unidas`;
    }
    if (currentRound.type === 'timeline' && draft.type === 'timeline') {
      return `${Object.keys(draft.placements).length}/${currentRound.items.length} colocados`;
    }
    return '';
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const code = roomInput.trim().toUpperCase();
    const name = teamNameInput.trim();
    if (code.length < 4) {
      setError('Introduce el código de sala de 4 caracteres.');
      return;
    }
    if (name.length < 2) {
      setError('El nombre de tu equipo debe tener al menos 2 caracteres.');
      return;
    }
    send({ type: 'client:join', roomCode: code, teamName: name });
  };

  const handleSubmit = () => {
    if (!roomState || !clientToken || !currentRound || !draft) return;
    const pseudoCheck =
      currentRound.type === 'order'
        ? validateSubmission(
            {
              ...currentRound,
              items: currentRound.items,
            },
            draft,
          )
        : currentRound.type === 'timeline'
          ? {
              valid: isDraftReady(),
              error: `Coloca todos los eventos entre ${formatYearEs(currentRound.startYear)} y ${formatYearEs(currentRound.endYear)} antes de enviar.`,
            }
          : { valid: isDraftReady(), error: 'Completa todas las tarjetas antes de enviar.' };
    if (!pseudoCheck.valid) {
      setError(pseudoCheck.error ?? 'Completa la respuesta antes de enviar.');
      return;
    }
    setError(null);
    send({
      type: 'client:submit',
      roomCode: roomState.roomCode,
      clientToken,
      roundIdx: roomState.currentRoundIdx,
      submission: draft,
    });
  };

  const myRank = roomState
    ? roomState.ranking.findIndex((t) => t.id === teamId) + 1
    : 0;

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="bg-white border-b border-slate-200 px-4 h-14 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          Menú
        </button>

        <span className="text-sm font-bold text-slate-900 truncate">
          {roomState ? `${teamName} · Sala ${roomState.roomCode}` : 'Línea de Orden · Alumno'}
        </span>

        <div className="flex items-center gap-2 shrink-0">
          {roomState && roomState.phase === 'playing' && (
            <span
              className={`text-sm font-bold font-mono tabular-nums inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                roomState.timer.remainingSec <= 10 ? 'text-rose-600' : 'text-slate-800'
              }`}
            >
              <Timer className="w-4 h-4" />
              {formatClockOrden(roomState.timer.remainingSec)}
            </span>
          )}
          <ProjectorToggleButton compactLabel />
        </div>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-6 pb-24 flex flex-col gap-4">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        {/* JOIN SCREEN */}
        {!roomState && (
          <form
            onSubmit={handleJoin}
            className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col gap-4 mt-4"
          >
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                Entrar a la sala
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Escribe el código proyectado por tu profesor y el nombre de tu equipo.
              </p>
            </div>

            <div>
              <label
                htmlFor="orden-room-code"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Código de sala
              </label>
              <input
                id="orden-room-code"
                type="text"
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                placeholder="ABCD"
                maxLength={6}
                autoComplete="off"
                className="w-full min-h-[48px] rounded-xl border border-slate-300 px-4 text-lg font-mono font-bold tracking-widest uppercase text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="orden-team-name"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Nombre del equipo
              </label>
              <input
                id="orden-team-name"
                type="text"
                value={teamNameInput}
                onChange={(e) => setTeamNameInput(e.target.value)}
                placeholder="Ej. Equipo Alfa"
                maxLength={32}
                autoComplete="off"
                className="w-full min-h-[48px] rounded-xl border border-slate-300 px-4 text-base text-slate-900"
              />
            </div>

            <button
              type="submit"
              disabled={!connected}
              className="min-h-[48px] w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-base cursor-pointer transition-colors"
            >
              {connected ? 'Unirse a la partida' : 'Conectando…'}
            </button>
          </form>
        )}

        {/* LOBBY WAITING */}
        {roomState && roomState.phase === 'lobby' && (
          <section className="bg-white border border-slate-200 rounded-2xl p-6 text-center flex flex-col items-center gap-3 mt-4">
            <p className="text-xs font-medium text-indigo-700">
              {roomState.packMeta.subject} · {roomState.packMeta.totalRounds} retos
            </p>
            <h1 className="text-2xl font-bold text-slate-900">{roomState.packMeta.title}</h1>
            <p className="text-sm text-slate-600 max-w-md">
              Ya estás dentro como <strong>{teamName}</strong>. Espera a que el profesor inicie el primer reto.
            </p>
          </section>
        )}

        {/* PLAYING */}
        {roomState &&
          (roomState.phase === 'playing' || roomState.phase === 'resolving') &&
          currentRound &&
          draft &&
          draftRoundIdx === roomState.currentRoundIdx && (
            <div className="flex flex-col gap-4">
              <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                <p className="text-xs font-medium text-indigo-700">
                  Reto {roomState.currentRoundIdx + 1} de {roomState.packMeta.totalRounds} · {roundTypeLabel(currentRound.type)}
                </p>
                <h1 className="text-xl font-bold text-slate-900 mt-1">
                  {currentRound.title}
                </h1>
                <p className="text-sm text-slate-600 mt-1">{currentRound.prompt}</p>
              </section>

              {(myTeam?.submitted || submittedNotice) && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600 shrink-0" />
                  <span>
                    Respuesta enviada. Puedes modificarla y reenviar hasta que el profesor cierre el reto.
                  </span>
                </div>
              )}

              {currentRound.type === 'order' && draft.type === 'order' && (
                <OrderBoard
                  round={currentRound}
                  orderedIds={draft.orderedIds}
                  disabled={roomState.timer.locked}
                  onChange={(orderedIds) => {
                    setDraft({ type: 'order', orderedIds });
                    setSubmittedNotice(false);
                  }}
                />
              )}

              {currentRound.type === 'classify' && draft.type === 'classify' && (
                <ClassifyBoard
                  round={currentRound}
                  assignments={draft.assignments}
                  disabled={roomState.timer.locked}
                  onChange={(assignments) => {
                    setDraft({ type: 'classify', assignments });
                    setSubmittedNotice(false);
                  }}
                />
              )}

              {currentRound.type === 'connect' && draft.type === 'connect' && (
                <ConnectBoard
                  round={currentRound}
                  links={draft.links}
                  disabled={roomState.timer.locked}
                  onChange={(links) => {
                    setDraft({ type: 'connect', links });
                    setSubmittedNotice(false);
                  }}
                />
              )}
              {currentRound.type === 'timeline' && draft.type === 'timeline' && (
                <TimelineBoard
                  round={currentRound}
                  placements={draft.placements}
                  disabled={roomState.timer.locked}
                  onChange={(placements) => {
                    setDraft({ type: 'timeline', placements });
                    setSubmittedNotice(false);
                  }}
                />
              )}
            </div>
          )}

        {/* DEBRIEF */}
        {roomState && roomState.phase === 'debrief' && roomState.currentDebrief && myTeam?.lastResult && (
          <div className="flex flex-col gap-4">
            <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-3">
              <p className="text-xs font-medium text-indigo-700">
                Corrección del reto {roomState.currentDebrief.roundIdx + 1} · Pausa pedagógica
              </p>
              <div className="flex items-end justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900 tabular-nums">
                    {myTeam.lastResult.score} pts ({myTeam.lastResult.exactMatches}/{myTeam.lastResult.totalItems})
                  </h1>
                  <p className="text-sm text-slate-600 mt-1">{myTeam.lastResult.feedbackLine}</p>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <p className="text-xs text-slate-500">Clase</p>
                  <p className="text-lg font-bold text-slate-900">
                    {roomState.currentDebrief.overlay.avgScore} %
                  </p>
                </div>
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
              <h2 className="text-sm font-semibold text-slate-800">
                Tu respuesta frente a la solución
              </h2>
              <StudentDebriefComparison
                overlay={roomState.currentDebrief.overlay}
                itemResults={myTeam.lastResult.itemResults}
                submission={myTeam.lastResult.submission}
              />
            </section>

            {roomState.currentDebrief.explanation && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-950 leading-relaxed">
                <strong>Explicación: </strong>
                {roomState.currentDebrief.explanation}
              </div>
            )}
          </div>
        )}

        {/* FINISHED */}
        {roomState && roomState.phase === 'finished' && myTeam && (
          <section className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col gap-5">
            <div className="text-center">
              <p className="text-xs font-medium text-indigo-700">Sesión finalizada</p>
              <h1 className="text-3xl font-bold text-slate-900 mt-1 tabular-nums">
                Puesto {myRank} · {myTeam.totalScore} pts
              </h1>
              <p className="text-sm text-slate-600 mt-1 tabular-nums">
                Media de acierto: {myTeam.avgScore} % · Rondas perfectas: {myTeam.perfectRounds}
              </p>
            </div>

            <ul className="flex flex-col gap-2">
              {myTeam.history.map((h) => (
                <li
                  key={h.roundId}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {h.roundIdx + 1}. {h.roundTitle}
                    </p>
                    <p className="text-xs text-slate-500">{roundTypeLabel(h.roundType)}</p>
                  </div>
                  <span className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                    {h.score} %
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      {/* Compact Sticky Bottom Submit Bar (Mobile-Ergonomic, <= 15% height) */}
      {roomState && roomState.phase === 'playing' && currentRound && draft && (
        <div className="fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 px-4 py-2.5 z-20">
          <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-600 tabular-nums truncate">
              {progressText()}
            </span>
            <button
              type="button"
              disabled={roomState.timer.locked || !isDraftReady()}
              onClick={handleSubmit}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-semibold px-5 text-sm cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <Send className="w-4 h-4" />
              {myTeam?.submitted || submittedNotice ? 'Actualizar envío' : 'Enviar respuesta'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
