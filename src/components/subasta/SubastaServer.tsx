import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileEdit,
  Gavel,
  Monitor,
  Pause,
  Play,
  SkipForward,
  Trash2,
  Trophy,
  Upload,
  XCircle,
} from 'lucide-react';
import { DEFAULT_SUBASTA_PACKS } from '../../subasta/defaultPacks';
import { parseSubastaPackCsv, parseSubastaPackJson } from '../../subasta/packFormat';
import type {
  SubastaHostPrivateDTO,
  SubastaPack,
  SubastaRoomConfigDTO,
  SubastaRoomStateDTO,
  SubastaServerToClientMessage,
} from '../../subasta/protocol';
import {
  fmtMoney,
  fmtPct,
  formatClockSubasta,
  lotTierLabel,
  roundTypeLabel,
  SUBASTA_DEFAULT_CONFIG,
} from '../../subasta/subastaLogic';
import { useSubastaSocket } from '../../subasta/subastaSocket';
import { SubastaLeaderboards } from './SubastaLeaderboards';

interface SubastaServerProps {
  onBack: () => void;
  onOpenEditor: () => void;
}

const CONTRAST_KEY = 'je_subasta_high_contrast';

function downloadText(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function SubastaServer({ onBack, onOpenEditor }: SubastaServerProps) {
  const [hostSession, setHostSession] = useState<{
    roomCode: string;
    hostToken: string;
  } | null>(null);
  const [state, setState] = useState<SubastaRoomStateDTO | null>(null);
  const [privateHost, setPrivateHost] = useState<SubastaHostPrivateDTO | null>(null);
  const [showPrivateDrawer, setShowPrivateDrawer] = useState(false);
  const [highContrast, setHighContrast] = useState(() => {
    try {
      return localStorage.getItem(CONTRAST_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [lanIps, setLanIps] = useState<string[]>([]);
  const [selectedIp, setSelectedIp] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [roundRewardDraft, setRoundRewardDraft] = useState('');
  const [roundPenaltyDraft, setRoundPenaltyDraft] = useState('');
  const [customRewardMap, setCustomRewardMap] = useState<Record<string, string>>({});
  const [selectedEditRoundId, setSelectedEditRoundId] = useState<string>('');
  const [checkedAutoResume, setCheckedAutoResume] = useState(false);

  const toggleHighContrast = () => {
    setHighContrast((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(CONTRAST_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  useEffect(() => {
    fetch('/api/network-info')
      .then((r) => r.json())
      .then((data: { lanIps?: string[] }) => {
        const ips = Array.isArray(data.lanIps) ? data.lanIps : [];
        setLanIps(ips);
        if (ips.length > 0) setSelectedIp(ips[0]);
      })
      .catch(() => {});
  }, []);

  const handleServerMessage = useCallback((msg: SubastaServerToClientMessage) => {
    switch (msg.type) {
      case 'host:no_session':
        setCheckedAutoResume(true);
        return;
      case 'host:created':
        setCheckedAutoResume(true);
        setHostSession({ roomCode: msg.roomCode, hostToken: msg.hostToken });
        setState(msg.state);
        setPrivateHost(msg.privateHost);
        setErrorMsg(null);
        fetch('/api/subasta/session/bind-host', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            roomCode: msg.roomCode,
            hostToken: msg.hostToken,
          }),
        }).catch(() => {});
        return;
      case 'room:state':
        setState(msg.state);
        return;
      case 'host:private':
        setPrivateHost(msg.privateHost);
        return;
      case 'timer:tick':
        setState((prev) => (prev ? { ...prev, timer: msg.timer } : prev));
        return;
      case 'host:csv':
        downloadText(msg.filename, `\uFEFF${msg.content}`, 'text/csv;charset=utf-8');
        return;
      case 'host:report':
        downloadText(msg.filename, msg.content, 'text/plain;charset=utf-8');
        return;
      case 'host:pack_json':
        downloadText(msg.filename, msg.content, 'application/json;charset=utf-8');
        return;
      case 'error':
        setErrorMsg(msg.message);
        return;
    }
  }, []);

  const { connected, send } = useSubastaSocket(handleServerMessage, () => {
    if (hostSession) {
      send({
        type: 'host:set_config',
        roomCode: hostSession.roomCode,
        hostToken: hostSession.hostToken,
        config: {},
      });
    }
  });

  useEffect(() => {
    if (!connected || checkedAutoResume || hostSession) return;
    send({ type: 'host:auto_resume' });
  }, [connected, checkedAutoResume, hostSession, send]);

  useEffect(() => {
    if (connected && checkedAutoResume && !hostSession) {
      send({
        type: 'host:create',
        packId: DEFAULT_SUBASTA_PACKS[0].id,
        config: SUBASTA_DEFAULT_CONFIG,
      });
    }
  }, [connected, checkedAutoResume, hostSession, send]);

  useEffect(() => {
    if (state?.activeRound) {
      setRoundRewardDraft(String(state.activeRound.reward));
      setRoundPenaltyDraft(String(state.activeRound.penalty));
    }
  }, [state?.activeRound?.id, state?.activeRound?.reward, state?.activeRound?.penalty]);

  useEffect(() => {
    if (!state) return;
    if (state.phase === 'review' && state.roundReview) {
      setSelectedEditRoundId(state.roundReview.roundId);
    } else if (state.phase === 'finished' && state.allRoundsReview.length > 0) {
      setSelectedEditRoundId((prev) =>
        state.allRoundsReview.some((r) => r.roundId === prev)
          ? prev
          : state.allRoundsReview[0].roundId,
      );
    }
  }, [state?.phase, state?.roundReview?.roundId, state?.allRoundsReview.length]);

  const joinUrl = (() => {
    if (!hostSession) return '';
    const protocol = window.location.protocol;
    const port = window.location.port ? `:${window.location.port}` : '';
    const host = selectedIp ? `${selectedIp}${port}` : window.location.host;
    return `${protocol}//${host}/?modo=subasta-cliente&sala=${hostSession.roomCode}`;
  })();

  useEffect(() => {
    if (!joinUrl) return;
    QRCode.toDataURL(joinUrl, { width: 220, margin: 1 })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
  }, [joinUrl]);

  const updateConfig = (patch: Partial<SubastaRoomConfigDTO>) => {
    if (!hostSession) return;
    send({
      type: 'host:set_config',
      roomCode: hostSession.roomCode,
      hostToken: hostSession.hostToken,
      config: patch,
    });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !hostSession) return;
    const text = await file.text();
    const res = file.name.toLowerCase().endsWith('.csv')
      ? parseSubastaPackCsv(text, file.name.replace(/\.csv$/i, ''))
      : parseSubastaPackJson(text);
    if (!res.valid || !res.pack) {
      setErrorMsg(res.errors[0] ?? 'No se pudo importar el archivo.');
      return;
    }
    setErrorMsg(null);
    send({
      type: 'host:set_pack',
      roomCode: hostSession.roomCode,
      hostToken: hostSession.hostToken,
      pack: res.pack as SubastaPack,
    });
  };

  const handleCopyUrl = () => {
    if (!joinUrl) return;
    navigator.clipboard?.writeText(joinUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  const handleCloseSession = () => {
    fetch('/api/subasta/session/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'host' }),
    }).catch(() => {});
    onBack();
  };

  const bg = highContrast ? 'bg-[#0F172A] text-white' : 'bg-[#F8FAFC] text-[#0F172A]';
  const card = highContrast
    ? 'bg-[#1E293B] border-[#475569] text-white'
    : 'bg-white border-[#E2E8F0] text-[#0F172A]';
  const muted = highContrast ? 'text-[#CBD5E1]' : 'text-[#475569]';
  const inputCls = highContrast
    ? 'bg-[#0F172A] border-[#64748B] text-white'
    : 'bg-white border-[#CBD5E1] text-[#0F172A]';
  const secondaryBtn = highContrast
    ? 'border-[#64748B] bg-[#1E293B] text-white hover:bg-[#334155]'
    : 'border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F8FAFC]';
  const accentText = highContrast ? 'text-[#FDA4AF]' : 'text-[#9F1239]';
  const sym = state?.config.currencySymbol ?? '€';

  if (!hostSession || !state) {
    return (
      <div className={`min-h-screen flex items-center justify-center p-6 ${bg}`}>
        <div className="text-center flex flex-col items-center gap-3">
          <Gavel className="w-8 h-8 text-[#9F1239]" />
          <p className="text-base font-semibold">Preparando sala de Subasta del Conocimiento...</p>
          {errorMsg && <p className="text-sm text-[#BE123C]">{errorMsg}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen flex flex-col ${bg}`}>
      {/* Header */}
      <header
        className={`border-b px-4 md:px-6 h-16 flex items-center justify-between gap-4 ${
          highContrast ? 'bg-[#0F172A] border-[#334155]' : 'bg-white border-[#E2E8F0]'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={handleCloseSession}
            className={`inline-flex items-center gap-1.5 text-sm font-medium cursor-pointer whitespace-nowrap ${
              highContrast ? 'text-[#E2E8F0] hover:text-white' : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <ArrowLeft className="w-4 h-4" />
            Salir
          </button>
          <span className={`text-sm font-bold truncate ${highContrast ? 'text-white' : 'text-[#0F172A]'}`}>
            Subasta del Conocimiento
          </span>
          <span className={`hidden sm:inline font-mono text-xs tabular-nums ${muted}`}>
            Sala {state.roomCode}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {(state.phase === 'auction' || state.phase === 'solving') && (
            <div
              className={`inline-flex items-center gap-1.5 font-mono text-lg font-bold tabular-nums px-2 ${
                state.timer.remainingSec <= 10 ? 'text-[#BE123C] urgent-pulse' : ''
              }`}
            >
              <Clock className="w-4 h-4" />
              {formatClockSubasta(state.timer.remainingSec)}
            </div>
          )}

          <button
            type="button"
            onClick={toggleHighContrast}
            className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              highContrast
                ? 'border-[#64748B] bg-[#1E293B] text-white'
                : 'border-[#E2E8F0] bg-white text-[#334155] hover:bg-[#F8FAFC]'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            {highContrast ? 'Modo claro' : 'Proyector'}
          </button>

          {privateHost && (state.phase === 'auction' || state.phase === 'solving') && (
            <button
              type="button"
              onClick={() => setShowPrivateDrawer((v) => !v)}
              className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                showPrivateDrawer
                  ? 'border-[#9F1239] bg-[#9F1239] text-white'
                  : highContrast
                    ? 'border-[#64748B] bg-[#1E293B] text-white'
                    : 'border-[#E2E8F0] bg-white text-[#334155] hover:bg-[#F8FAFC]'
              }`}
            >
              {showPrivateDrawer ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              Privado
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 md:px-6 py-6 flex flex-col gap-6">
        {errorMsg && (
          <div role="alert" className="rounded-xl bg-[#FFF1F2] border border-[#FECDD3] text-[#881337] px-4 py-3 text-sm font-medium flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)} className="text-xs underline cursor-pointer">
              Cerrar
            </button>
          </div>
        )}

        {/* LOBBY */}
        {state.phase === 'lobby' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* QR & Teams */}
            <section className={`lg:col-span-5 rounded-2xl border p-6 flex flex-col gap-5 ${card}`}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className={`text-xs font-medium ${muted}`}>Código de sala</p>
                  <p className={`font-mono text-4xl font-bold tracking-widest mt-1 ${accentText}`}>
                    {state.roomCode}
                  </p>
                </div>
                {qrDataUrl && (
                  <img
                    src={qrDataUrl}
                    alt={`Código QR para unirse a la sala ${state.roomCode}`}
                    className="w-28 h-28 rounded-xl border border-[#E2E8F0] bg-white p-1 shrink-0"
                  />
                )}
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    aria-label="Enlace de acceso para alumnos"
                    value={joinUrl}
                    className={`min-h-[40px] flex-1 min-w-0 px-3 rounded-lg border font-mono text-xs ${inputCls}`}
                  />
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className={`min-h-[40px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${secondaryBtn}`}
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-[#059669]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
                {lanIps.length > 1 && (
                  <div className="flex items-center gap-2">
                    <label htmlFor="sub-ip-select" className={`text-xs ${muted}`}>
                      Red local:
                    </label>
                    <select
                      id="sub-ip-select"
                      value={selectedIp}
                      onChange={(e) => setSelectedIp(e.target.value)}
                      className={`text-xs px-2 py-1 rounded border ${inputCls}`}
                    >
                      {lanIps.map((ip) => (
                        <option key={ip} value={ip}>
                          {ip}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-[#E2E8F0]/60 flex flex-col gap-3">
                <h2 className="text-sm font-bold">
                  Equipos conectados ({state.teams.length})
                </h2>
                {state.teams.length === 0 ? (
                  <p className={`text-sm ${muted}`}>
                    Pide a los equipos que escaneen el QR o abran Alumno (Cliente) con el código {state.roomCode}.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {state.teams.map((t) => (
                      <li
                        key={t.id}
                        className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border ${
                          highContrast ? 'border-[#334155] bg-[#0F172A]' : 'border-[#E2E8F0] bg-[#F8FAFC]'
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="text-sm font-semibold">{t.nombre}</span>
                          <span className={`ml-2 text-xs font-mono tabular-nums ${muted}`}>
                            {fmtMoney(t.cash, sym)}
                          </span>
                        </div>
                        <button
                          type="button"
                          aria-label={`Retirar equipo ${t.nombre}`}
                          onClick={() =>
                            send({
                              type: 'host:kick',
                              roomCode: hostSession.roomCode,
                              hostToken: hostSession.hostToken,
                              teamId: t.id,
                            })
                          }
                          className="p-1.5 rounded-lg text-[#BE123C] hover:bg-[#FFF1F2] cursor-pointer"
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
                disabled={state.teams.length === 0}
                onClick={() =>
                  send({
                    type: 'host:start',
                    roomCode: hostSession.roomCode,
                    hostToken: hostSession.hostToken,
                  })
                }
                className="min-h-[48px] w-full bg-[#9F1239] hover:bg-[#881337] text-white font-semibold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Play className="w-4 h-4" />
                Iniciar primera ronda ({state.totalRounds} rondas)
              </button>
            </section>

            {/* Pack & Config */}
            <section className={`lg:col-span-7 rounded-2xl border p-6 flex flex-col gap-5 ${card}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className={`text-xs font-medium ${muted}`}>Paquete de retos</p>
                  <h1 className="text-xl font-bold tracking-tight mt-0.5">
                    {state.packMeta.title}
                  </h1>
                  <p className={`text-sm mt-1 ${muted}`}>
                    {state.packMeta.subject} · {state.totalRounds} rondas · {state.packMeta.description}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${secondaryBtn}`}>
                    <Upload className="w-3.5 h-3.5" />
                    Importar .json/.csv
                    <input
                      type="file"
                      accept=".json,.csv,application/json,text/csv"
                      onChange={handleImportFile}
                      className="sr-only"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={onOpenEditor}
                    className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${secondaryBtn}`}
                  >
                    <FileEdit className="w-3.5 h-3.5" />
                    Creador
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {DEFAULT_SUBASTA_PACKS.map((p) => {
                  const selected = state.packMeta.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        send({
                          type: 'host:set_pack',
                          roomCode: hostSession.roomCode,
                          hostToken: hostSession.hostToken,
                          packId: p.id,
                        })
                      }
                      className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#9F1239] bg-[#FFF1F2] text-[#881337]'
                          : highContrast
                            ? 'border-[#475569] bg-[#0F172A] text-white'
                            : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] hover:border-[#9F1239]/50'
                      }`}
                    >
                      <p className="text-xs font-bold line-clamp-1">{p.title}</p>
                      <p className={`text-[11px] mt-0.5 ${selected ? 'text-[#9F1239]' : muted}`}>
                        {p.subject} · {p.rounds.length} rondas
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-4 border-t border-[#E2E8F0]/60">
                <div className="flex flex-col gap-1">
                  <label htmlFor="cfg-budget" className={`text-xs font-medium ${muted}`}>
                    Presupuesto inicial ({sym})
                  </label>
                  <input
                    id="cfg-budget"
                    type="number"
                    min={100}
                    step={100}
                    value={state.config.startingBudget}
                    onChange={(e) => updateConfig({ startingBudget: Number(e.target.value) })}
                    className={`min-h-[40px] px-3 rounded-lg border font-mono text-sm tabular-nums ${inputCls}`}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="cfg-reward" className={`text-xs font-medium ${muted}`}>
                    Premio por acierto ({sym})
                  </label>
                  <input
                    id="cfg-reward"
                    type="number"
                    min={0}
                    step={50}
                    value={state.config.rewardDefault}
                    onChange={(e) => updateConfig({ rewardDefault: Number(e.target.value) })}
                    className={`min-h-[40px] px-3 rounded-lg border font-mono text-sm tabular-nums ${inputCls}`}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="cfg-penalty" className={`text-xs font-medium ${muted}`}>
                    Penalización fallo ({sym})
                  </label>
                  <input
                    id="cfg-penalty"
                    type="number"
                    min={0}
                    step={50}
                    value={state.config.penaltyDefault}
                    onChange={(e) => updateConfig({ penaltyDefault: Number(e.target.value) })}
                    className={`min-h-[40px] px-3 rounded-lg border font-mono text-sm tabular-nums ${inputCls}`}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="cfg-inc" className={`text-xs font-medium ${muted}`}>
                    Incremento mínimo ({sym})
                  </label>
                  <input
                    id="cfg-inc"
                    type="number"
                    min={1}
                    step={10}
                    value={state.config.bidIncrement}
                    onChange={(e) => updateConfig({ bidIncrement: Number(e.target.value) })}
                    className={`min-h-[40px] px-3 rounded-lg border font-mono text-sm tabular-nums ${inputCls}`}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="cfg-auc-sec" className={`text-xs font-medium ${muted}`}>
                    Tiempo subasta (s)
                  </label>
                  <input
                    id="cfg-auc-sec"
                    type="number"
                    min={20}
                    step={15}
                    value={state.config.auctionDurationSec}
                    onChange={(e) => updateConfig({ auctionDurationSec: Number(e.target.value) })}
                    className={`min-h-[40px] px-3 rounded-lg border font-mono text-sm tabular-nums ${inputCls}`}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="cfg-sol-sec" className={`text-xs font-medium ${muted}`}>
                    Tiempo resolución (s)
                  </label>
                  <input
                    id="cfg-sol-sec"
                    type="number"
                    min={20}
                    step={15}
                    value={state.config.solvingDurationSec}
                    onChange={(e) => updateConfig({ solvingDurationSec: Number(e.target.value) })}
                    className={`min-h-[40px] px-3 rounded-lg border font-mono text-sm tabular-nums ${inputCls}`}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3 pt-2">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <div className="flex items-center gap-2">
                    <label htmlFor="cfg-blind-mode" className={`font-medium ${muted}`}>
                      Modo de puja ciega:
                    </label>
                    <select
                      id="cfg-blind-mode"
                      value={state.config.blindMode}
                      onChange={(e) =>
                        updateConfig({
                          blindMode: e.target.value as SubastaRoomConfigDTO['blindMode'],
                        })
                      }
                      className={`px-2.5 py-1.5 rounded-lg border text-xs ${inputCls}`}
                    >
                      <option value="hide_identity">Ocultar quién puja (ver mínimo)</option>
                      <option value="hide_price_and_identity">Ocultar quién puja y precio líder</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={state.config.showLotTiers}
                      onChange={(e) => updateConfig({ showLotTiers: e.target.checked })}
                    />
                    Mostrar nivel de lote (Directo / Indirecto)
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={state.config.pedagogicalPause}
                      onChange={(e) => updateConfig({ pedagogicalPause: e.target.checked })}
                    />
                    Pausa pedagógica entre rondas
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={state.config.autoCloseAllSubmitted}
                      onChange={(e) => updateConfig({ autoCloseAllSubmitted: e.target.checked })}
                    />
                    Cerrar resolución al entregar todos
                  </label>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* AUCTION */}
        {state.phase === 'auction' && state.activeRound && (
          <div className="flex flex-col gap-5">
            <section className={`rounded-2xl border p-6 flex flex-col gap-4 ${card}`}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-3xl">
                  <p className={`text-xs font-medium ${muted}`}>
                    Subasta abierta a ciegas · Ronda {state.roundIndex + 1} de {state.totalRounds} · {state.activeRound.subject} · {roundTypeLabel(state.activeRound.type)}
                  </p>
                  <h1 className="text-2xl md:text-3xl font-bold tracking-tight mt-1">
                    {state.activeRound.title}
                  </h1>
                  <p className={`text-base mt-2 leading-relaxed ${muted}`}>
                    {state.activeRound.showPromptInAuction && state.activeRound.prompt
                      ? state.activeRound.prompt
                      : state.activeRound.auctionSummary}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      send({
                        type: 'host:toggle_pause',
                        roomCode: hostSession.roomCode,
                        hostToken: hostSession.hostToken,
                      })
                    }
                    className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${secondaryBtn}`}
                  >
                    {state.timer.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                    {state.timer.paused ? 'Reanudar' : 'Pausar'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      send({
                        type: 'host:adjust_timer',
                        roomCode: hostSession.roomCode,
                        hostToken: hostSession.hostToken,
                        deltaSec: 30,
                      })
                    }
                    className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold font-mono cursor-pointer ${secondaryBtn}`}
                  >
                    +30 s
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      send({
                        type: 'host:close_auction',
                        roomCode: hostSession.roomCode,
                        hostToken: hostSession.hostToken,
                      })
                    }
                    className="min-h-[42px] px-4 rounded-xl bg-[#9F1239] hover:bg-[#881337] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Gavel className="w-4 h-4" />
                    Cerrar subasta y resolver
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-4 border-t border-[#E2E8F0]/60 text-xs">
                <div className="flex items-center gap-2">
                  <label htmlFor="live-reward" className={muted}>Premio ronda:</label>
                  <input
                    id="live-reward"
                    type="number"
                    min={0}
                    value={roundRewardDraft}
                    onChange={(e) => setRoundRewardDraft(e.target.value)}
                    className={`w-24 px-2 py-1 rounded border font-mono tabular-nums ${inputCls}`}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <label htmlFor="live-penalty" className={muted}>Penalización:</label>
                  <input
                    id="live-penalty"
                    type="number"
                    min={0}
                    value={roundPenaltyDraft}
                    onChange={(e) => setRoundPenaltyDraft(e.target.value)}
                    className={`w-24 px-2 py-1 rounded border font-mono tabular-nums ${inputCls}`}
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    send({
                      type: 'host:set_round_economy',
                      roomCode: hostSession.roomCode,
                      hostToken: hostSession.hostToken,
                      reward: Number(roundRewardDraft),
                      penalty: Number(roundPenaltyDraft),
                    })
                  }
                  className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${secondaryBtn}`}
                >
                  Aplicar importes
                </button>
              </div>
            </section>

            {/* Blind Projector Lot Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {state.projectorLots.map((lot) => (
                <article key={lot.id} className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 ${card}`}>
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className={muted}>
                        {state.config.showLotTiers ? lotTierLabel(lot.tier) : 'Lote secreto'}
                      </span>
                      <span className={`font-mono tabular-nums font-semibold ${accentText}`}>
                        {lot.bidCount} {lot.bidCount === 1 ? 'puja' : 'pujas'}
                      </span>
                    </div>
                    <h2 className="text-lg font-bold tracking-tight">{lot.title}</h2>
                    <p className={`text-sm leading-relaxed ${muted}`}>{lot.teaser}</p>
                  </div>
                  <div className="pt-3 border-t border-[#E2E8F0]/60 flex items-baseline justify-between font-mono tabular-nums">
                    <span className={`text-xs font-sans ${muted}`}>
                      {state.config.blindMode === 'hide_price_and_identity'
                        ? 'Salida (puja ciega)'
                        : lot.hasBids
                          ? 'Puja más alta (anónima)'
                          : 'Precio de salida'}
                    </span>
                    <span className="text-lg font-bold">
                      {fmtMoney(lot.currentPrice, sym)}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        {/* SOLVING */}
        {state.phase === 'solving' && state.activeRound && (
          <div className="flex flex-col gap-5">
            <section className={`rounded-2xl border p-6 flex flex-col gap-4 ${card}`}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-3xl">
                  <p className={`text-xs font-medium ${muted}`}>
                    Fase de resolución · {state.activeRound.submittedCount}/{state.activeRound.totalTeams} equipos entregados · {roundTypeLabel(state.activeRound.type)}
                  </p>
                  <h1 className="text-2xl md:text-3xl font-bold tracking-tight mt-1">
                    {state.activeRound.title}
                  </h1>
                  <p className="text-lg mt-2 leading-relaxed">
                    {state.activeRound.prompt}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      send({
                        type: 'host:toggle_pause',
                        roomCode: hostSession.roomCode,
                        hostToken: hostSession.hostToken,
                      })
                    }
                    className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${secondaryBtn}`}
                  >
                    {state.timer.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                    {state.timer.paused ? 'Reanudar' : 'Pausar'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      send({
                        type: 'host:adjust_timer',
                        roomCode: hostSession.roomCode,
                        hostToken: hostSession.hostToken,
                        deltaSec: 30,
                      })
                    }
                    className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold font-mono cursor-pointer ${secondaryBtn}`}
                  >
                    +30 s
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      send({
                        type: 'host:close_solving',
                        roomCode: hostSession.roomCode,
                        hostToken: hostSession.hostToken,
                      })
                    }
                    className="min-h-[42px] px-4 rounded-xl bg-[#9F1239] hover:bg-[#881337] text-white text-xs font-semibold cursor-pointer"
                  >
                    {state.activeRound.type === 'manual'
                      ? 'Pasar a evaluación'
                      : 'Cerrar y corregir'}
                  </button>
                </div>
              </div>
            </section>

            <section className={`rounded-2xl border p-5 ${card}`}>
              <h2 className="text-sm font-bold mb-3">Estado de entrega por equipo</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {state.teams.map((t) => (
                  <div
                    key={t.id}
                    className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                      t.currentRoundSubmitted
                        ? 'border-[#059669] bg-[#ECFDF5] text-[#065F46]'
                        : highContrast
                          ? 'border-[#334155] bg-[#0F172A] text-white'
                          : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{t.nombre}</p>
                      <p className="text-xs opacity-80 font-mono tabular-nums">
                        {t.currentRoundWonLotCount} lotes · Gasto {fmtMoney(t.currentRoundSpent, sym)}
                      </p>
                    </div>
                    <span className="text-xs font-semibold whitespace-nowrap">
                      {t.currentRoundSubmitted ? 'Listo' : 'Pensando'}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* PRIVATE HOST DRAWER (does not spoil projector unless opened) */}
        {showPrivateDrawer && privateHost && (state.phase === 'auction' || state.phase === 'solving') && (
          <section className={`rounded-2xl border border-[#9F1239] p-5 flex flex-col gap-3 ${card}`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className={`text-sm font-bold ${accentText}`}>
                Panel privado del profesor (ocúltalo si proyectas)
              </h2>
              <button
                type="button"
                onClick={() => setShowPrivateDrawer(false)}
                className="text-xs font-semibold underline cursor-pointer"
              >
                Ocultar
              </button>
            </div>
            <p className="text-sm">
              <strong>Solución:</strong> {privateHost.solutionSummary}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {privateHost.lots.map((l) => (
                <div
                  key={l.id}
                  className={`p-3 rounded-xl border text-xs ${
                    highContrast ? 'border-[#334155] bg-[#0F172A]' : 'border-[#E2E8F0] bg-[#F8FAFC]'
                  }`}
                >
                  <div className="flex justify-between gap-2 font-semibold">
                    <span>{l.title}</span>
                    <span className="font-mono tabular-nums">
                      {l.leaderTeamName
                        ? `${l.leaderTeamName}: ${fmtMoney(l.leaderBid, sym)}`
                        : 'Sin pujas'}
                    </span>
                  </div>
                  <p className={`mt-1 ${muted}`}>{l.content}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* GRADING (manual round) */}
        {state.phase === 'grading' && state.activeRound && (
          <section className={`rounded-2xl border p-6 flex flex-col gap-5 ${card}`}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className={`text-xs font-medium ${muted}`}>
                  Evaluación manual del profesor · Ronda {state.roundIndex + 1}
                </p>
                <h1 className="text-2xl font-bold tracking-tight mt-1">
                  {state.activeRound.title}
                </h1>
                {privateHost?.rubric && (
                  <p className={`text-sm mt-1 ${muted}`}>
                    <strong>Criterio:</strong> {privateHost.rubric}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  send({
                    type: 'host:finalize_grading',
                    roomCode: hostSession.roomCode,
                    hostToken: hostSession.hostToken,
                  })
                }
                className="min-h-[44px] px-5 rounded-xl bg-[#9F1239] hover:bg-[#881337] text-white text-sm font-semibold cursor-pointer"
              >
                Publicar resultados de la ronda
              </button>
            </div>

            <div className="flex flex-col gap-3">
              {state.teams.map((t) => {
                const customRewardVal = customRewardMap[t.id];
                const parsedCustomReward =
                  customRewardVal !== undefined && customRewardVal.trim() !== ''
                    ? Number(customRewardVal)
                    : undefined;
                return (
                  <div
                    key={t.id}
                    className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      highContrast ? 'border-[#334155] bg-[#0F172A]' : 'border-[#E2E8F0] bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-base">{t.nombre}</p>
                      <p className={`text-xs font-mono tabular-nums ${muted}`}>
                        {t.currentRoundWonLotCount} lotes · Gasto {fmtMoney(t.currentRoundSpent, sym)}
                        {t.currentRoundManualNote ? ` · Nota: «${t.currentRoundManualNote}»` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <input
                        type="number"
                        min={0}
                        aria-label={`Premio personalizado para ${t.nombre}`}
                        value={customRewardMap[t.id] ?? ''}
                        onChange={(e) =>
                          setCustomRewardMap((prev) => ({ ...prev, [t.id]: e.target.value }))
                        }
                        placeholder={`Premio (${state.activeRound!.reward})`}
                        className={`w-28 min-h-[38px] px-2.5 rounded-lg border font-mono text-xs tabular-nums ${inputCls}`}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          send({
                            type: 'host:grade_team',
                            roomCode: hostSession.roomCode,
                            hostToken: hostSession.hostToken,
                            teamId: t.id,
                            correct: true,
                            customReward: parsedCustomReward,
                          })
                        }
                        className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer border ${
                          t.currentRoundGraded && t.currentRoundCorrect
                            ? 'bg-[#059669] border-[#059669] text-white'
                            : highContrast
                              ? 'bg-[#0F172A] border-[#64748B] text-[#6EE7B7] hover:bg-[#1E293B]'
                              : 'bg-white border-[#CBD5E1] text-[#065F46] hover:bg-[#ECFDF5]'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Correcta
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          send({
                            type: 'host:grade_team',
                            roomCode: hostSession.roomCode,
                            hostToken: hostSession.hostToken,
                            teamId: t.id,
                            correct: false,
                          })
                        }
                        className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer border ${
                          t.currentRoundGraded && t.currentRoundCorrect === false
                            ? 'bg-[#BE123C] border-[#BE123C] text-white'
                            : highContrast
                              ? 'bg-[#0F172A] border-[#64748B] text-[#FDA4AF] hover:bg-[#1E293B]'
                              : 'bg-white border-[#CBD5E1] text-[#881337] hover:bg-[#FFF1F2]'
                        }`}
                      >
                        <XCircle className="w-4 h-4" />
                        Incorrecta
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* REVIEW / PEDAGOGICAL PAUSE */}
        {state.phase === 'review' && state.roundReview && (
          <div className="flex flex-col gap-5">
            <section className={`rounded-2xl border p-6 flex flex-wrap items-start justify-between gap-4 ${card}`}>
              <div className="max-w-3xl">
                <p className={`text-xs font-medium ${muted}`}>
                  Pausa pedagógica · Ronda {state.roundIndex + 1} de {state.totalRounds}
                </p>
                <h1 className="text-2xl font-bold tracking-tight mt-1">
                  Solución: {state.roundReview.solutionSummary}
                </h1>
                {state.roundReview.explanation && (
                  <p className={`text-sm mt-2 leading-relaxed ${muted}`}>
                    {state.roundReview.explanation}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  send({
                    type: 'host:next_round',
                    roomCode: hostSession.roomCode,
                    hostToken: hostSession.hostToken,
                  })
                }
                className="min-h-[46px] px-5 rounded-xl bg-[#9F1239] hover:bg-[#881337] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                {state.roundIndex + 1 < state.totalRounds
                  ? 'Siguiente ronda'
                  : 'Ver clasificaciones finales'}
                <SkipForward className="w-4 h-4" />
              </button>
            </section>

            {/* Lot Reveal */}
            <section className={`rounded-2xl border p-5 flex flex-col gap-3 ${card}`}>
              <h2 className="text-sm font-bold">Desvelado de lotes (precio y ganador)</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {state.roundReview.lots.map((lot) => (
                  <div
                    key={lot.id}
                    className={`p-4 rounded-xl border ${
                      highContrast ? 'border-[#334155] bg-[#0F172A]' : 'border-[#E2E8F0] bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold">
                        {lot.title} · {lotTierLabel(lot.tier)}
                      </span>
                      <span className={`font-mono font-semibold tabular-nums ${accentText}`}>
                        {lot.winnerTeamName
                          ? `${lot.winnerTeamName} (${fmtMoney(lot.currentPrice, sym)})`
                          : 'Sin adjudicar'}
                      </span>
                    </div>
                    <p className={`text-sm mt-1.5 ${muted}`}>{lot.content}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Round results table with 1-click teacher override (current & past rounds) */}
            {(() => {
              const reviewRounds =
                state.allRoundsReview.length > 0
                  ? state.allRoundsReview
                  : [state.roundReview];
              const targetReview =
                reviewRounds.find((r) => r.roundId === selectedEditRoundId) ??
                state.roundReview;
              const isCurrent = targetReview.roundId === state.roundReview.roundId;
              return (
                <section className={`rounded-2xl border overflow-hidden ${card}`}>
                  <div className="px-5 py-3.5 border-b border-[#E2E8F0]/60 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold">
                        {isCurrent
                          ? 'Balance y corrección de la ronda'
                          : `Corrección de la ronda ${targetReview.roundIndex + 1}: ${targetReview.title}`}
                      </h2>
                      <p className={`text-xs ${muted}`}>
                        Puedes cambiar cualquier respuesta si debe darse por válida o corregirse manualmente.
                      </p>
                    </div>
                    {reviewRounds.length > 1 && (
                      <select
                        aria-label="Seleccionar ronda para revisar o modificar"
                        value={targetReview.roundId}
                        onChange={(e) => setSelectedEditRoundId(e.target.value)}
                        className={`min-h-[36px] px-3 rounded-lg border text-xs font-medium ${inputCls}`}
                      >
                        {reviewRounds.map((r) => (
                          <option key={r.roundId} value={r.roundId}>
                            Ronda {r.roundIndex + 1} · {r.title}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className={`border-b border-[#E2E8F0]/60 text-xs ${muted}`}>
                          <th className="py-3 px-4">Equipo</th>
                          <th className="py-3 px-4">Respuesta</th>
                          <th className="py-3 px-4 text-right">Gasto</th>
                          <th className="py-3 px-4 text-right">Beneficio</th>
                          <th className="py-3 px-4 text-right">Rent.</th>
                          <th className="py-3 px-4 text-right">Estado / Modificar</th>
                        </tr>
                      </thead>
                      <tbody>
                        {state.teams.map((t) => {
                          const rec = t.history.find((h) => h.roundId === targetReview.roundId);
                          const isCorrect = Boolean(rec?.correct);
                          const rewardKey = `${targetReview.roundId}:${t.id}`;
                          return (
                            <tr key={t.id} className="border-b last:border-b-0 border-[#E2E8F0]/60">
                              <td className="py-3 px-4 font-semibold whitespace-nowrap">{t.nombre}</td>
                              <td className={`py-3 px-4 min-w-[180px] ${muted}`}>
                                <span>{rec?.submissionSummary ?? '—'}</span>
                                {rec?.manualOverride && (
                                  <span className={`block text-[11px] font-semibold mt-0.5 ${accentText}`}>
                                    Ajustado por el profesor
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                {fmtMoney(rec?.spent ?? 0, sym)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                                {fmtMoney(rec?.netProfit ?? 0, sym)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                {fmtPct(rec?.profitabilityPct ?? 0)}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  <span
                                    className={`text-xs font-semibold inline-flex items-center gap-1 ${
                                      isCorrect
                                        ? highContrast ? 'text-[#6EE7B7]' : 'text-[#065F46]'
                                        : highContrast ? 'text-[#FDA4AF]' : 'text-[#881337]'
                                    }`}
                                  >
                                    {isCorrect ? (
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                    ) : (
                                      <XCircle className="w-3.5 h-3.5" />
                                    )}
                                    {isCorrect ? 'Correcta' : 'Incorrecta'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const customVal = customRewardMap[rewardKey];
                                      const parsedReward =
                                        !isCorrect && customVal !== undefined && customVal.trim() !== ''
                                          ? Number(customVal)
                                          : undefined;
                                      send({
                                        type: 'host:grade_team',
                                        roomCode: hostSession.roomCode,
                                        hostToken: hostSession.hostToken,
                                        teamId: t.id,
                                        roundId: targetReview.roundId,
                                        correct: !isCorrect,
                                        customReward: parsedReward,
                                      });
                                    }}
                                    className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border cursor-pointer ${secondaryBtn}`}
                                  >
                                    {isCorrect ? 'Marcar incorrecta' : 'Marcar correcta'}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              );
            })()}
          </div>
        )}

        {/* FINISHED */}
        {state.phase === 'finished' && (
          <div className="flex flex-col gap-6">
            <section className={`rounded-2xl border p-6 flex flex-wrap items-center justify-between gap-4 ${card}`}>
              <div className="flex items-center gap-3">
                <Trophy className="w-8 h-8 text-[#9F1239] shrink-0" />
                <div>
                  <h1 className="text-2xl font-bold tracking-tight">
                    Resultados finales
                  </h1>
                  <p className={`text-sm ${muted}`}>
                    {state.packMeta.title} · {state.teams.length} equipos · {state.totalRounds} rondas
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    send({
                      type: 'host:request_csv',
                      roomCode: hostSession.roomCode,
                      hostToken: hostSession.hostToken,
                    })
                  }
                  className="min-h-[42px] px-4 rounded-xl bg-[#9F1239] hover:bg-[#881337] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Resultados .csv
                </button>
                <button
                  type="button"
                  onClick={() =>
                    send({
                      type: 'host:request_report',
                      roomCode: hostSession.roomCode,
                      hostToken: hostSession.hostToken,
                    })
                  }
                  className={`min-h-[42px] px-4 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${secondaryBtn}`}
                >
                  <Download className="w-4 h-4" />
                  Informe .txt
                </button>
                <button
                  type="button"
                  onClick={() =>
                    send({
                      type: 'host:request_pack_json',
                      roomCode: hostSession.roomCode,
                      hostToken: hostSession.hostToken,
                    })
                  }
                  className={`min-h-[42px] px-4 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${secondaryBtn}`}
                >
                  <Download className="w-4 h-4" />
                  Paquete .json
                </button>
              </div>
            </section>

            <SubastaLeaderboards
              leaderboards={state.leaderboards}
              teams={state.teams}
              currencySymbol={sym}
              highContrast={highContrast}
              showChart
            />

            {state.allRoundsReview.length > 0 && (() => {
              const targetReview =
                state.allRoundsReview.find((r) => r.roundId === selectedEditRoundId) ??
                state.allRoundsReview[0];
              return (
                <section className={`rounded-2xl border overflow-hidden ${card}`}>
                  <div className="px-5 py-3.5 border-b border-[#E2E8F0]/60 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold">
                        Revisar o modificar resultados por ronda
                      </h2>
                      <p className={`text-xs ${muted}`}>
                        Solución esperada: {targetReview.solutionSummary}. Cualquier cambio recalcula al instante las cuatro clasificaciones.
                      </p>
                    </div>
                    <select
                      aria-label="Seleccionar ronda para modificar resultado final"
                      value={targetReview.roundId}
                      onChange={(e) => setSelectedEditRoundId(e.target.value)}
                      className={`min-h-[38px] px-3 rounded-lg border text-xs font-medium ${inputCls}`}
                    >
                      {state.allRoundsReview.map((r) => (
                        <option key={r.roundId} value={r.roundId}>
                          Ronda {r.roundIndex + 1} · {r.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className={`border-b border-[#E2E8F0]/60 text-xs ${muted}`}>
                          <th className="py-3 px-4">Equipo</th>
                          <th className="py-3 px-4">Respuesta</th>
                          <th className="py-3 px-4 text-right">Gasto</th>
                          <th className="py-3 px-4 text-right">Beneficio</th>
                          <th className="py-3 px-4 text-right">Rent.</th>
                          <th className="py-3 px-4 text-right">Estado / Modificar</th>
                        </tr>
                      </thead>
                      <tbody>
                        {state.teams.map((t) => {
                          const rec = t.history.find((h) => h.roundId === targetReview.roundId);
                          const isCorrect = Boolean(rec?.correct);
                          return (
                            <tr key={t.id} className="border-b last:border-b-0 border-[#E2E8F0]/60">
                              <td className="py-3 px-4 font-semibold whitespace-nowrap">{t.nombre}</td>
                              <td className={`py-3 px-4 min-w-[180px] ${muted}`}>
                                <span>{rec?.submissionSummary ?? '—'}</span>
                                {rec?.manualOverride && (
                                  <span className={`block text-[11px] font-semibold mt-0.5 ${accentText}`}>
                                    Ajustado por el profesor
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                {fmtMoney(rec?.spent ?? 0, sym)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                                {fmtMoney(rec?.netProfit ?? 0, sym)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                {fmtPct(rec?.profitabilityPct ?? 0)}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  <span
                                    className={`text-xs font-semibold inline-flex items-center gap-1 ${
                                      isCorrect
                                        ? highContrast ? 'text-[#6EE7B7]' : 'text-[#065F46]'
                                        : highContrast ? 'text-[#FDA4AF]' : 'text-[#881337]'
                                    }`}
                                  >
                                    {isCorrect ? (
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                    ) : (
                                      <XCircle className="w-3.5 h-3.5" />
                                    )}
                                    {isCorrect ? 'Correcta' : 'Incorrecta'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      send({
                                        type: 'host:grade_team',
                                        roomCode: hostSession.roomCode,
                                        hostToken: hostSession.hostToken,
                                        teamId: t.id,
                                        roundId: targetReview.roundId,
                                        correct: !isCorrect,
                                      })
                                    }
                                    className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border cursor-pointer ${secondaryBtn}`}
                                  >
                                    {isCorrect ? 'Marcar incorrecta' : 'Marcar correcta'}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              );
            })()}
          </div>
        )}
      </main>
    </div>
  );
}
