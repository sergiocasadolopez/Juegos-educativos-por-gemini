import { useCallback, useEffect, useState } from 'react';
import { ProjectorToggleButton } from '../ProjectorMode';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Gavel,
  Lock,
  MinusCircle,
  Trophy,
  XCircle,
} from 'lucide-react';
import type {
  SubastaClientBundleDTO,
  SubastaLotClientDTO,
  SubastaRoomStateDTO,
  SubastaServerToClientMessage,
  SubastaSubmission,
} from '../../subasta/protocol';
import {
  fmtMoney,
  fmtPct,
  formatClockSubasta,
  lotTierLabel,
  roundTypeLabel,
} from '../../subasta/subastaLogic';
import { useSubastaSocket } from '../../subasta/subastaSocket';
import { SubastaAnswerBoard } from './SubastaAnswerBoard';
import { SubastaLeaderboards } from './SubastaLeaderboards';

interface SubastaClientProps {
  initialRoomCode?: string;
  onBack: () => void;
}

export function SubastaClient({ initialRoomCode = '', onBack }: SubastaClientProps) {
  const [roomCode, setRoomCode] = useState(initialRoomCode.toUpperCase());
  const [teamName, setTeamName] = useState('');
  const [session, setSession] = useState<{
    roomCode: string;
    clientToken: string;
    teamId: string;
    teamName: string;
  } | null>(null);
  const [state, setState] = useState<SubastaRoomStateDTO | null>(null);
  const [bundle, setBundle] = useState<SubastaClientBundleDTO | null>(null);
  const [bidInputs, setBidInputs] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [outbidAlert, setOutbidAlert] = useState<{
    lotId: string;
    lotTitle: string;
    previousBid: number;
    minNextBid: number | null;
  } | null>(null);
  const [checkedAutoResume, setCheckedAutoResume] = useState(false);

  const handleServerMessage = useCallback((msg: SubastaServerToClientMessage) => {
    switch (msg.type) {
      case 'client:no_session':
        setCheckedAutoResume(true);
        return;
      case 'client:joined':
        setCheckedAutoResume(true);
        setSession({
          roomCode: msg.roomCode,
          clientToken: msg.clientToken,
          teamId: msg.teamId,
          teamName: msg.teamName,
        });
        setState(msg.state);
        setBundle(msg.bundle);
        setErrorMsg(null);
        fetch('/api/subasta/session/bind-client', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            roomCode: msg.roomCode,
            clientToken: msg.clientToken,
          }),
        }).catch(() => {});
        return;
      case 'room:state':
        setState(msg.state);
        return;
      case 'client:bundle':
        setBundle(msg.bundle);
        if (msg.bundle.phase !== 'auction') {
          setOutbidAlert(null);
        }
        return;
      case 'timer:tick':
        setState((prev) => (prev ? { ...prev, timer: msg.timer } : prev));
        return;
      case 'client:outbid':
        setOutbidAlert({
          lotId: msg.lotId,
          lotTitle: msg.lotTitle,
          previousBid: msg.previousBid,
          minNextBid: msg.minNextBid,
        });
        setFeedbackMsg(null);
        return;
      case 'client:bid_ack':
        setErrorMsg(null);
        setFeedbackMsg(msg.message);
        if (msg.status === 'winning') {
          setOutbidAlert((prev) => (prev && prev.lotId === msg.lotId ? null : prev));
        }
        return;
      case 'client:submit_ack':
        setErrorMsg(null);
        setFeedbackMsg(msg.message);
        return;
      case 'kicked':
        setSession(null);
        setState(null);
        setBundle(null);
        setErrorMsg(msg.reason);
        fetch('/api/subasta/session/clear', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: 'client' }),
        }).catch(() => {});
        return;
      case 'error':
        setErrorMsg(msg.message);
        setFeedbackMsg(null);
        return;
    }
  }, []);

  const { connected, send } = useSubastaSocket(handleServerMessage, () => {
    if (session) {
      send({
        type: 'client:resume',
        roomCode: session.roomCode,
        clientToken: session.clientToken,
      });
    }
  });

  useEffect(() => {
    if (!connected || checkedAutoResume || session) return;
    if (initialRoomCode) {
      setCheckedAutoResume(true);
      return;
    }
    send({ type: 'client:auto_resume' });
  }, [connected, checkedAutoResume, session, initialRoomCode, send]);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const code = roomCode.trim().toUpperCase();
    const name = teamName.trim();
    if (code.length < 4) {
      setErrorMsg('Introduce el código de sala de 4 caracteres.');
      return;
    }
    if (name.length < 2) {
      setErrorMsg('Escribe un nombre de equipo de al menos 2 caracteres.');
      return;
    }
    send({ type: 'client:join', roomCode: code, teamName: name });
  };

  const handleLeave = () => {
    fetch('/api/subasta/session/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'client' }),
    }).catch(() => {});
    setSession(null);
    setState(null);
    setBundle(null);
    onBack();
  };

  const handlePlaceBid = (lot: SubastaLotClientDTO, explicitAmount?: number) => {
    if (!session) return;
    setErrorMsg(null);
    const raw =
      explicitAmount !== undefined
        ? String(explicitAmount)
        : (bidInputs[lot.id] ?? '');
    const parsed = Math.round(Number(raw.replace(',', '.').trim()));
    if (!Number.isFinite(parsed) || parsed < 0) {
      setErrorMsg('Introduce una cantidad entera válida para pujar.');
      return;
    }
    send({
      type: 'client:place_bid',
      roomCode: session.roomCode,
      clientToken: session.clientToken,
      lotId: lot.id,
      amount: parsed,
    });
    setBidInputs((prev) => ({ ...prev, [lot.id]: String(parsed) }));
  };

  const handleSubmitAnswer = (submission: SubastaSubmission) => {
    if (!session) return;
    setErrorMsg(null);
    send({
      type: 'client:submit_answer',
      roomCode: session.roomCode,
      clientToken: session.clientToken,
      submission,
    });
  };

  const sym = state?.config.currencySymbol ?? '€';
  const myCash = bundle?.myCash ?? state?.config.startingBudget ?? 0;
  const myReserved = bundle?.myReserved ?? 0;
  const myAvailable = bundle?.myAvailableCash ?? myCash;
  const activeRound = bundle?.round;
  const bidInc = state?.config.bidIncrement ?? 50;

  if (!session || !state || !bundle) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
        <header className="bg-white border-b border-[#E2E8F0] px-4 h-14 flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#334155] hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            Volver al menú
          </button>
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline text-xs text-[#64748B] whitespace-nowrap">
              {connected ? 'Conectado' : 'Conectando...'}
            </span>
            <ProjectorToggleButton compactLabel />
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-4">
          <form
            onSubmit={handleJoin}
            className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-sm flex flex-col gap-5"
          >
            <div>
              <p className="text-xs font-medium text-[#9F1239] mb-1">
                Subasta del Conocimiento · Equipo
              </p>
              <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">
                Entrar a la sala
              </h1>
              <p className="text-sm text-[#475569] mt-1">
                Introduce el código proyectado por el profesor y el nombre de tu equipo.
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="sub-room-code" className="text-sm font-medium text-[#334155]">
                Código de sala
              </label>
              <input
                id="sub-room-code"
                type="text"
                maxLength={6}
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                placeholder="Ej. A7K2"
                className="min-h-[48px] px-4 rounded-xl border border-[#CBD5E1] font-mono text-lg tracking-widest uppercase"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="sub-team-name" className="text-sm font-medium text-[#334155]">
                Nombre del equipo
              </label>
              <input
                id="sub-team-name"
                type="text"
                maxLength={32}
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="Ej. Los Estrategas"
                className="min-h-[48px] px-4 rounded-xl border border-[#CBD5E1] text-base"
              />
            </div>

            {errorMsg && (
              <p role="alert" className="text-sm font-medium text-[#BE123C]">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={!connected}
              className="min-h-[48px] w-full bg-[#9F1239] hover:bg-[#881337] text-white font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              Unirse a la subasta
            </button>
          </form>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Compact Sticky Top Bar (<= 15% mobile height) */}
      <header className="sticky top-0 z-20 bg-white border-b border-[#E2E8F0] px-3 sm:px-6 py-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={handleLeave}
            aria-label="Salir de la sala"
            className="w-9 h-9 rounded-lg border border-[#E2E8F0] flex items-center justify-center text-[#334155] hover:bg-[#F1F5F9] cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#0F172A] truncate">
              {session.teamName}
            </p>
            <p className="text-xs text-[#64748B] truncate font-mono tabular-nums">
              {state.roomCode} · Disponible {fmtMoney(myAvailable, sym)}
              {myReserved > 0 ? ` (ret. ${fmtMoney(myReserved, sym)})` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {(state.phase === 'auction' || state.phase === 'solving') && (
            <div
              className={`inline-flex items-center gap-1.5 font-mono text-sm font-bold tabular-nums shrink-0 ${
                state.timer.remainingSec <= 10 ? 'text-[#BE123C] urgent-pulse' : 'text-[#0F172A]'
              }`}
            >
              <Clock className="w-4 h-4" />
              {formatClockSubasta(state.timer.remainingSec)}
            </div>
          )}
          <ProjectorToggleButton />
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 py-5 flex flex-col gap-5">
        {outbidAlert && state.phase === 'auction' && (
          <div
            role="alert"
            className="bg-[#FFFBEB] border border-[#FCD34D] text-[#92400E] rounded-xl px-4 py-3 flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 text-sm">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  Tu puja en «{outbidAlert.lotTitle}» ha sido superada
                </p>
                <p className="text-xs mt-0.5">
                  Tus {fmtMoney(outbidAlert.previousBid, sym)} han vuelto al saldo disponible.
                  {outbidAlert.minNextBid !== null
                    ? ` Puja mínima para recuperar el liderato: ${fmtMoney(outbidAlert.minNextBid, sym)}.`
                    : ' La nueva puja líder es secreta.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOutbidAlert(null)}
              aria-label="Cerrar aviso"
              className="text-xs font-semibold underline shrink-0 cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        )}

        {errorMsg && (
          <p role="alert" className="bg-[#FFF1F2] border border-[#FECDD3] text-[#881337] text-sm font-medium rounded-xl px-4 py-2.5">
            {errorMsg}
          </p>
        )}

        {feedbackMsg && (
          <p className="bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-sm font-medium rounded-xl px-4 py-2.5">
            {feedbackMsg}
          </p>
        )}

        {/* LOBBY */}
        {state.phase === 'lobby' && (
          <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 text-center flex flex-col gap-3">
            <p className="text-xs font-medium text-[#9F1239]">
              En sala de espera · {state.packMeta.subject}
            </p>
            <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">
              {state.packMeta.title}
            </h1>
            <p className="text-sm text-[#475569] max-w-lg mx-auto leading-relaxed">
              {state.packMeta.description}
            </p>
            <div className="pt-3 border-t border-[#E2E8F0] mt-2 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-[#334155] font-mono tabular-nums">
              <span>Saldo inicial: {fmtMoney(state.config.startingBudget, sym)}</span>
              <span>Premio base: {fmtMoney(state.config.rewardDefault, sym)}</span>
              <span>Penalización: {fmtMoney(state.config.penaltyDefault, sym)}</span>
            </div>
            <p className="text-xs text-[#64748B] mt-2">
              Esperando a que el profesor abra la primera ronda de subasta...
            </p>
          </section>
        )}

        {/* AUCTION */}
        {state.phase === 'auction' && activeRound && (
          <section className="flex flex-col gap-5">
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
                <span>
                  Ronda {activeRound.index + 1} de {state.totalRounds} · {activeRound.subject} · {roundTypeLabel(activeRound.type)}
                </span>
                <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                  Premio +{fmtMoney(activeRound.reward, sym)} · Fallo −{fmtMoney(activeRound.penalty, sym)}
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight">
                {activeRound.title}
              </h1>
              <p className="text-sm text-[#334155] leading-relaxed">
                {activeRound.showPromptInAuction && activeRound.prompt
                  ? activeRound.prompt
                  : activeRound.auctionSummary}
              </p>

              <div className="grid grid-cols-3 gap-3 pt-3 border-t border-[#E2E8F0] text-center font-mono tabular-nums">
                <div>
                  <p className="text-[11px] font-sans text-[#64748B]">Saldo total</p>
                  <p className="text-base font-bold text-[#0F172A]">{fmtMoney(myCash, sym)}</p>
                </div>
                <div>
                  <p className="text-[11px] font-sans text-[#64748B]">Comprometido</p>
                  <p className="text-base font-bold text-[#B45309]">{fmtMoney(myReserved, sym)}</p>
                </div>
                <div>
                  <p className="text-[11px] font-sans text-[#64748B]">Disponible</p>
                  <p className="text-base font-bold text-[#059669]">{fmtMoney(myAvailable, sym)}</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {bundle.lots.map((lot) => {
                const statusColor =
                  lot.status === 'winning'
                    ? 'text-[#059669]'
                    : lot.status === 'outbid'
                      ? 'text-[#BE123C]'
                      : 'text-[#64748B]';
                const statusLabel =
                  lot.status === 'winning'
                    ? 'Ganando (ciega)'
                    : lot.status === 'outbid'
                      ? 'Superada'
                      : 'Sin puja tuya';
                const StatusIcon =
                  lot.status === 'winning'
                    ? CheckCircle2
                    : lot.status === 'outbid'
                      ? AlertTriangle
                      : MinusCircle;

                const suggestedBase =
                  lot.minNextBid !== null
                    ? lot.minNextBid
                    : lot.myBid !== null
                      ? lot.myBid + bidInc
                      : lot.startingBid;

                const maxAffordable = myAvailable + (lot.status === 'winning' && lot.myBid ? lot.myBid : 0);

                return (
                  <article
                    key={lot.id}
                    className={`bg-white rounded-2xl border p-5 flex flex-col justify-between gap-4 ${
                      lot.status === 'winning'
                        ? 'border-[#059669]'
                        : lot.status === 'outbid'
                          ? 'border-[#BE123C]'
                          : 'border-[#E2E8F0]'
                    }`}
                  >
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className={`inline-flex items-center gap-1 font-semibold ${statusColor}`}>
                          <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                          {statusLabel}
                        </span>
                        {lot.tier && (
                          <span className="text-[#475569]">
                            {lotTierLabel(lot.tier)}
                          </span>
                        )}
                      </div>
                      <h2 className="text-base font-bold text-[#0F172A]">{lot.title}</h2>
                      <p className="text-sm text-[#475569] leading-relaxed">{lot.teaser}</p>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-[#334155] pt-1">
                        <span>Salida: {fmtMoney(lot.startingBid, sym)}</span>
                        <span>Pujas: {lot.bidCount}</span>
                        {lot.myBid !== null && (
                          <span>Tu última: {fmtMoney(lot.myBid, sym)}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 pt-3 border-t border-[#E2E8F0]">
                      <div className="flex items-center justify-between text-xs text-[#475569]">
                        <span>
                          {lot.minNextBid !== null
                            ? `Mínimo siguiente: ${fmtMoney(lot.minNextBid, sym)}`
                            : 'Precio líder oculto'}
                        </span>
                        <span className="font-mono tabular-nums">
                          Tope: {fmtMoney(maxAffordable, sym)}
                        </span>
                      </div>
                      <div className="flex gap-2">
                        <label htmlFor={`bid-${lot.id}`} className="sr-only">
                          Cantidad de puja para {lot.title}
                        </label>
                        <input
                          id={`bid-${lot.id}`}
                          type="number"
                          min={0}
                          step={bidInc}
                          value={bidInputs[lot.id] ?? ''}
                          onChange={(e) =>
                            setBidInputs((prev) => ({ ...prev, [lot.id]: e.target.value }))
                          }
                          placeholder={String(suggestedBase)}
                          className="min-h-[44px] flex-1 min-w-0 px-3 rounded-xl border border-[#CBD5E1] font-mono text-sm tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => handlePlaceBid(lot)}
                          className="min-h-[44px] px-4 rounded-xl bg-[#9F1239] hover:bg-[#881337] text-white font-semibold text-sm inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Gavel className="w-4 h-4 shrink-0" />
                          Pujar
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[0, bidInc, bidInc * 2].map((extra, idx) => {
                          const target = suggestedBase + extra;
                          const canAfford = target <= maxAffordable;
                          return (
                            <button
                              key={idx}
                              type="button"
                              disabled={!canAfford}
                              onClick={() => handlePlaceBid(lot, target)}
                              className="min-h-[38px] rounded-lg border border-[#E2E8F0] hover:bg-[#F8FAFC] text-xs font-mono font-semibold tabular-nums text-[#334155] cursor-pointer disabled:opacity-40"
                            >
                              {fmtMoney(target, sym)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* SOLVING */}
        {state.phase === 'solving' && activeRound && (
          <section className="flex flex-col gap-5">
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
                <span>
                  Fase de resolución · Ronda {activeRound.index + 1} · {roundTypeLabel(activeRound.type)}
                </span>
                <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                  Premio +{fmtMoney(activeRound.reward, sym)} · Fallo −{fmtMoney(activeRound.penalty, sym)}
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight">
                {activeRound.title}
              </h1>
              <p className="text-base text-[#0F172A] leading-relaxed">
                {activeRound.prompt}
              </p>
            </div>

            {/* Exclusively won lots */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 flex flex-col gap-3">
              <h2 className="text-sm font-bold text-[#0F172A]">
                Lotes ganados por tu equipo
              </h2>
              {bundle.lots.filter((l) => l.wonByMe).length === 0 ? (
                <div className="flex items-start gap-2.5 text-sm text-[#475569]">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#64748B]" />
                  <p>
                    No ganaste ningún lote en la subasta. Puedes resolver el reto usando
                    vuestro propio conocimiento para conseguir el mayor margen posible.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3">
                  {bundle.lots
                    .filter((l) => l.wonByMe)
                    .map((lot) => (
                      <div
                        key={lot.id}
                        className="rounded-xl bg-[#FFF1F2] border border-[#FECDD3] p-4 flex flex-col gap-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-[#881337]">
                          <span className="font-semibold">{lot.title}</span>
                          {lot.soldPrice !== undefined && (
                            <span className="font-mono tabular-nums">
                              Pagado: {fmtMoney(lot.soldPrice, sym)}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-medium text-[#0F172A] leading-relaxed">
                          {lot.content}
                        </p>
                        {lot.imageUrl && (
                          <img
                            src={lot.imageUrl}
                            alt={`Pista visual del lote ${lot.title}`}
                            referrerPolicy="no-referrer"
                            className="mt-2 rounded-lg max-h-60 object-contain border border-[#E2E8F0] bg-white"
                          />
                        )}
                      </div>
                    ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5">
              {bundle.mySubmitted ? (
                <div className="text-center py-6 flex flex-col items-center gap-2">
                  <CheckCircle2 className="w-8 h-8 text-[#059669]" />
                  <h2 className="text-lg font-bold text-[#0F172A]">
                    Respuesta registrada
                  </h2>
                  <p className="text-sm text-[#475569] max-w-md">
                    {bundle.mySubmissionSummary}
                  </p>
                  <p className="text-xs text-[#64748B] mt-1">
                    Puedes esperar a que el resto de equipos envíen o a que el profesor cierre la ronda.
                  </p>
                </div>
              ) : (
                <SubastaAnswerBoard
                  round={activeRound}
                  onSubmit={handleSubmitAnswer}
                />
              )}
            </div>
          </section>
        )}

        {/* GRADING (manual wait) */}
        {state.phase === 'grading' && activeRound && (
          <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 text-center flex flex-col items-center gap-3">
            <Clock className="w-8 h-8 text-[#9F1239]" />
            <h1 className="text-xl font-bold text-[#0F172A]">
              Esperando evaluación del profesor
            </h1>
            <p className="text-sm text-[#475569] max-w-md">
              El profesor está valorando las respuestas presenciales de cada equipo para
              «{activeRound.title}».
            </p>
          </section>
        )}

        {/* REVIEW */}
        {state.phase === 'review' && bundle.roundReview && (
          <section className="flex flex-col gap-5">
            {bundle.myRoundRecord && (
              <div
                className={`rounded-2xl border p-5 flex flex-col gap-3 ${
                  bundle.myRoundRecord.correct
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                    : 'bg-[#FFF1F2] border-[#FECDD3] text-[#881337]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {bundle.myRoundRecord.correct ? (
                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                    ) : (
                      <XCircle className="w-5 h-5 shrink-0" />
                    )}
                    <h1 className="text-lg font-bold">
                      {bundle.myRoundRecord.correct
                        ? 'Solución correcta'
                        : 'Solución incorrecta o sin entregar'}
                    </h1>
                  </div>
                  {bundle.myRoundRecord.manualOverride && (
                    <span className="text-xs font-semibold opacity-90">
                      Ajustado por el profesor
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm font-mono tabular-nums pt-2 border-t border-current/15">
                  <div>
                    <p className="text-[11px] font-sans opacity-80">Gasto en lotes</p>
                    <p className="font-bold">{fmtMoney(bundle.myRoundRecord.spent, sym)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-sans opacity-80">
                      {bundle.myRoundRecord.correct ? 'Premio' : 'Penalización'}
                    </p>
                    <p className="font-bold">
                      {bundle.myRoundRecord.correct
                        ? `+${fmtMoney(bundle.myRoundRecord.rewardApplied, sym)}`
                        : `−${fmtMoney(bundle.myRoundRecord.penaltyApplied, sym)}`}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-sans opacity-80">Beneficio neto</p>
                    <p className="font-bold">{fmtMoney(bundle.myRoundRecord.netProfit, sym)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-sans opacity-80">Rentabilidad</p>
                    <p className="font-bold">{fmtPct(bundle.myRoundRecord.profitabilityPct)}</p>
                  </div>
                </div>
              </div>
            )}

            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 flex flex-col gap-2">
              <p className="text-xs font-medium text-[#64748B]">Solución oficial</p>
              <h2 className="text-lg font-bold text-[#0F172A]">
                {bundle.roundReview.solutionSummary}
              </h2>
              {bundle.roundReview.explanation && (
                <p className="text-sm text-[#475569] leading-relaxed">
                  {bundle.roundReview.explanation}
                </p>
              )}
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 flex flex-col gap-3">
              <h3 className="text-sm font-bold text-[#0F172A]">
                Desvelado de lotes de la ronda
              </h3>
              <div className="grid grid-cols-1 gap-2.5">
                {bundle.roundReview.lots.map((lot) => (
                  <div
                    key={lot.id}
                    className="p-3.5 rounded-xl border border-[#E2E8F0] flex flex-col gap-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#0F172A]">
                        {lot.title} · {lotTierLabel(lot.tier)}
                      </span>
                      <span className="font-mono tabular-nums text-[#475569]">
                        {lot.winnerTeamName
                          ? `${lot.winnerTeamName} (${fmtMoney(lot.currentPrice, sym)})`
                          : 'Sin adjudicar'}
                      </span>
                    </div>
                    <p className="text-sm text-[#334155]">{lot.content}</p>
                  </div>
                ))}
              </div>
            </div>

            <SubastaLeaderboards
              leaderboards={state.leaderboards}
              currencySymbol={sym}
              highlightTeamId={session.teamId}
            />
          </section>
        )}

        {/* FINISHED */}
        {state.phase === 'finished' && (
          <section className="flex flex-col gap-5">
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 text-center flex flex-col items-center gap-2">
              <Trophy className="w-8 h-8 text-[#9F1239]" />
              <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">
                Clasificaciones finales
              </h1>
              <p className="text-sm text-[#475569]">
                Consulta el puesto de tu equipo en las tres listas y en la clasificación global.
              </p>
            </div>

            <SubastaLeaderboards
              leaderboards={state.leaderboards}
              teams={state.teams}
              currencySymbol={sym}
              highlightTeamId={session.teamId}
            />
          </section>
        )}
      </main>
    </div>
  );
}
