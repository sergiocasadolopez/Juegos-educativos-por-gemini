import { useEffect, useMemo, useState } from 'react';
import { ProjectorToggleButton } from '../ProjectorMode';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { DEFAULT_SUBASTA_PACKS } from '../../subasta/defaultPacks';
import {
  exportSubastaPackCsv,
  parseSubastaPackCsv,
  parseSubastaPackJson,
  serializeSubastaPackJson,
  slugifySubastaFilename,
  validateAndNormalizeSubastaPack,
} from '../../subasta/packFormat';
import type {
  SubastaLot,
  SubastaLotTier,
  SubastaPack,
  SubastaRound,
  SubastaRoundType,
} from '../../subasta/protocol';
import {
  ALL_SUBASTA_ROUND_TYPES,
  lotTierLabel,
  roundTypeLabel,
} from '../../subasta/subastaLogic';

interface SubastaEditorProps {
  onBack: () => void;
}

const DRAFT_KEY = 'je_subasta_editor_draft_v1';

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function makeBlankLot(idx: number): SubastaLot {
  return {
    id: `lote-${Date.now()}-${idx}`,
    title: `Lote ${String.fromCharCode(64 + idx)} · Nueva pista`,
    teaser: 'Descripción visible antes de pujar (sin desvelar el dato secreto).',
    tier: idx === 1 ? 'direct' : 'indirect',
    startingBid: idx === 1 ? 200 : 50,
    content: 'Contenido secreto que solo verá quien gane este lote.',
  };
}

function makeRoundOfType(base: SubastaRound, type: SubastaRoundType): SubastaRound {
  const common = {
    id: base.id,
    title: base.title,
    subject: base.subject,
    auctionSummary: base.auctionSummary,
    prompt: base.prompt,
    showPromptInAuction: base.showPromptInAuction,
    explanation: base.explanation,
    reward: base.reward,
    penalty: base.penalty,
    lots: base.lots,
  };
  switch (type) {
    case 'choice':
      return {
        ...common,
        type: 'choice',
        options: [
          { id: 'opt-1', label: 'Opción correcta' },
          { id: 'opt-2', label: 'Opción distractora' },
        ],
        correctOptionId: 'opt-1',
      };
    case 'multiselect':
      return {
        ...common,
        type: 'multiselect',
        options: [
          { id: 'opt-1', label: 'Afirmación verdadera' },
          { id: 'opt-2', label: 'Afirmación falsa' },
          { id: 'opt-3', label: 'Segunda verdadera' },
        ],
        correctOptionIds: ['opt-1', 'opt-3'],
      };
    case 'number':
      return { ...common, type: 'number', solution: 10, tolerance: 0.1, unit: '' };
    case 'word':
      return { ...common, type: 'word', acceptedAnswers: ['respuesta'] };
    case 'fill':
      return {
        ...common,
        type: 'fill',
        template: 'El término clave es {{1}}.',
        answers: ['respuesta'],
      };
    case 'order':
      return {
        ...common,
        type: 'order',
        items: [
          { id: 'it-1', label: 'Primer paso' },
          { id: 'it-2', label: 'Segundo paso' },
          { id: 'it-3', label: 'Tercer paso' },
        ],
      };
    case 'match':
      return {
        ...common,
        type: 'match',
        pairs: [
          { id: 'p-1', left: 'Concepto A', right: 'Definición A' },
          { id: 'p-2', left: 'Concepto B', right: 'Definición B' },
          { id: 'p-3', left: 'Concepto C', right: 'Definición C' },
        ],
      };
    case 'manual':
      return {
        ...common,
        type: 'manual',
        rubric: 'Criterio de corrección para el profesor.',
      };
  }
}

export function SubastaEditor({ onBack }: SubastaEditorProps) {
  const [pack, setPack] = useState<SubastaPack>(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) {
        const res = parseSubastaPackJson(saved);
        if (res.valid && res.pack) return res.pack;
      }
    } catch {
      // Ignore storage error
    }
    return structuredClone(DEFAULT_SUBASTA_PACKS[0]);
  });
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, serializeSubastaPackJson(pack));
    } catch {
      // Ignore quota
    }
  }, [pack]);

  const validation = useMemo(() => validateAndNormalizeSubastaPack(pack), [pack]);
  const round = pack.rounds[selectedIdx] ?? pack.rounds[0];

  const updateRound = (updater: (r: SubastaRound) => SubastaRound) => {
    setPack((prev) => ({
      ...prev,
      rounds: prev.rounds.map((r, i) => (i === selectedIdx ? updater(r) : r)),
    }));
  };

  const addRound = () => {
    const newRound: SubastaRound = {
      id: `ronda-${Date.now()}`,
      type: 'choice',
      title: `Ronda ${pack.rounds.length + 1}`,
      subject: pack.subject || 'General',
      auctionSummary: 'Resumen breve del reto antes de abrir la resolución.',
      prompt: 'Escribe aquí el enunciado completo del reto.',
      showPromptInAuction: false,
      reward: pack.defaultReward,
      penalty: pack.defaultPenalty,
      options: [
        { id: 'opt-1', label: 'Opción A' },
        { id: 'opt-2', label: 'Opción B' },
      ],
      correctOptionId: 'opt-1',
      lots: [makeBlankLot(1), makeBlankLot(2)],
    };
    setPack((prev) => ({ ...prev, rounds: [...prev.rounds, newRound] }));
    setSelectedIdx(pack.rounds.length);
  };

  const removeRound = (idx: number) => {
    if (pack.rounds.length <= 1) return;
    setPack((prev) => ({
      ...prev,
      rounds: prev.rounds.filter((_, i) => i !== idx),
    }));
    setSelectedIdx(Math.max(0, idx - 1));
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const res = file.name.toLowerCase().endsWith('.csv')
      ? parseSubastaPackCsv(text, file.name.replace(/\.csv$/i, ''))
      : parseSubastaPackJson(text);
    if (!res.valid || !res.pack) {
      setImportNotice(`Error al importar: ${res.errors[0] ?? 'archivo inválido'}`);
      return;
    }
    setPack(res.pack);
    setSelectedIdx(0);
    setImportNotice(`Paquete «${res.pack.title}» importado correctamente.`);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="bg-white border-b border-[#E2E8F0] px-4 md:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#334155] hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            Volver
          </button>
          <span className="text-sm font-bold text-[#0F172A]">
            Creador de paquetes · Subasta del Conocimiento
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <ProjectorToggleButton />
          <label className="min-h-[38px] px-3 rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-[#334155] inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#F8FAFC]">
            <Upload className="w-3.5 h-3.5" />
            Importar
            <input
              type="file"
              accept=".json,.csv,application/json,text/csv"
              onChange={handleImport}
              className="sr-only"
            />
          </label>
          <button
            type="button"
            disabled={!validation.valid || !validation.pack}
            onClick={() => {
              if (!validation.pack) return;
              downloadFile(
                `${slugifySubastaFilename(validation.pack.title)}.csv`,
                `\uFEFF${exportSubastaPackCsv(validation.pack)}`,
                'text/csv;charset=utf-8',
              );
            }}
            className="min-h-[38px] px-3 rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-[#334155] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            .csv
          </button>
          <button
            type="button"
            disabled={!validation.valid || !validation.pack}
            onClick={() => {
              if (!validation.pack) return;
              downloadFile(
                `${slugifySubastaFilename(validation.pack.title)}.json`,
                serializeSubastaPackJson(validation.pack),
                'application/json;charset=utf-8',
              );
            }}
            className="min-h-[38px] px-3.5 rounded-lg bg-[#9F1239] hover:bg-[#881337] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            Descargar .json
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 md:px-6 py-6 flex flex-col gap-5">
        {importNotice && (
          <div className="rounded-xl bg-white border border-[#E2E8F0] px-4 py-2.5 text-sm flex items-center justify-between gap-2">
            <span>{importNotice}</span>
            <button type="button" onClick={() => setImportNotice(null)} className="text-xs underline cursor-pointer">
              Cerrar
            </button>
          </div>
        )}

        {/* Validation Status */}
        <div
          className={`rounded-xl border px-4 py-3 text-sm flex items-start gap-2.5 ${
            validation.valid
              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
              : 'bg-[#FFF1F2] border-[#FECDD3] text-[#881337]'
          }`}
        >
          {validation.valid ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <div className="flex flex-col gap-0.5">
            {validation.valid ? (
              <span className="font-medium">
                Paquete válido ({pack.rounds.length} rondas). Listo para exportar o importar en sala.
              </span>
            ) : (
              validation.errors.map((err, i) => <span key={i}>{err}</span>)
            )}
          </div>
        </div>

        {/* Pack Metadata */}
        <section className="bg-white border border-[#E2E8F0] rounded-2xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="ed-title" className="text-xs font-medium text-[#475569]">
              Título del paquete
            </label>
            <input
              id="ed-title"
              type="text"
              value={pack.title}
              onChange={(e) => setPack({ ...pack, title: e.target.value })}
              className="min-h-[40px] px-3 rounded-lg border border-[#CBD5E1] text-sm"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="ed-subject" className="text-xs font-medium text-[#475569]">
              Asignatura
            </label>
            <input
              id="ed-subject"
              type="text"
              value={pack.subject}
              onChange={(e) => setPack({ ...pack, subject: e.target.value })}
              className="min-h-[40px] px-3 rounded-lg border border-[#CBD5E1] text-sm"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="ed-bud" className="text-xs font-medium text-[#475569]">
                Saldo
              </label>
              <input
                id="ed-bud"
                type="number"
                value={pack.defaultStartingBudget}
                onChange={(e) =>
                  setPack({ ...pack, defaultStartingBudget: Number(e.target.value) })
                }
                className="min-h-[40px] px-2 rounded-lg border border-[#CBD5E1] font-mono text-xs tabular-nums"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="ed-rew" className="text-xs font-medium text-[#475569]">
                Premio
              </label>
              <input
                id="ed-rew"
                type="number"
                value={pack.defaultReward}
                onChange={(e) =>
                  setPack({ ...pack, defaultReward: Number(e.target.value) })
                }
                className="min-h-[40px] px-2 rounded-lg border border-[#CBD5E1] font-mono text-xs tabular-nums"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="ed-pen" className="text-xs font-medium text-[#475569]">
                Penal.
              </label>
              <input
                id="ed-pen"
                type="number"
                value={pack.defaultPenalty}
                onChange={(e) =>
                  setPack({ ...pack, defaultPenalty: Number(e.target.value) })
                }
                className="min-h-[40px] px-2 rounded-lg border border-[#CBD5E1] font-mono text-xs tabular-nums"
              />
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Rounds list */}
          <aside className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-2xl p-4 flex flex-col gap-2">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-sm font-bold text-[#0F172A]">Rondas ({pack.rounds.length})</h2>
              <button
                type="button"
                onClick={addRound}
                className="text-xs font-semibold text-[#9F1239] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Añadir ronda
              </button>
            </div>
            {pack.rounds.map((r, idx) => (
              <div
                key={r.id}
                className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                  idx === selectedIdx
                    ? 'border-[#9F1239] bg-[#FFF1F2]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedIdx(idx)}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <p className="text-sm font-semibold text-[#0F172A] truncate">
                    {idx + 1}. {r.title}
                  </p>
                  <p className="text-[11px] text-[#64748B]">
                    {roundTypeLabel(r.type)} · {r.lots.length} lotes
                  </p>
                </button>
                <button
                  type="button"
                  disabled={pack.rounds.length <= 1}
                  aria-label={`Eliminar ronda ${r.title}`}
                  onClick={() => removeRound(idx)}
                  className="p-1.5 text-[#BE123C] disabled:opacity-30 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </aside>

          {/* Active Round editor */}
          {round && (
            <section className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-2xl p-5 flex flex-col gap-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1">
                  <label htmlFor="r-title" className="text-xs font-medium text-[#475569]">
                    Título de la ronda
                  </label>
                  <input
                    id="r-title"
                    type="text"
                    value={round.title}
                    onChange={(e) => updateRound((r) => ({ ...r, title: e.target.value }))}
                    className="min-h-[40px] px-3 rounded-lg border border-[#CBD5E1] text-sm"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="r-type" className="text-xs font-medium text-[#475569]">
                    Tipo de respuesta
                  </label>
                  <select
                    id="r-type"
                    value={round.type}
                    onChange={(e) =>
                      updateRound((r) =>
                        makeRoundOfType(r, e.target.value as SubastaRoundType),
                      )
                    }
                    className="min-h-[40px] px-3 rounded-lg border border-[#CBD5E1] text-sm"
                  >
                    {ALL_SUBASTA_ROUND_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {roundTypeLabel(t)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="r-summary" className="text-xs font-medium text-[#475569]">
                  Resumen visible en la subasta
                </label>
                <input
                  id="r-summary"
                  type="text"
                  value={round.auctionSummary}
                  onChange={(e) =>
                    updateRound((r) => ({ ...r, auctionSummary: e.target.value }))
                  }
                  className="min-h-[40px] px-3 rounded-lg border border-[#CBD5E1] text-sm"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="r-prompt" className="text-xs font-medium text-[#475569]">
                  Enunciado completo del reto
                </label>
                <textarea
                  id="r-prompt"
                  rows={2}
                  value={round.prompt}
                  onChange={(e) => updateRound((r) => ({ ...r, prompt: e.target.value }))}
                  className="px-3 py-2 rounded-lg border border-[#CBD5E1] text-sm"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
                <input
                  type="checkbox"
                  checked={round.showPromptInAuction}
                  onChange={(e) =>
                    updateRound((r) => ({
                      ...r,
                      showPromptInAuction: e.target.checked,
                    }))
                  }
                />
                Mostrar el enunciado completo ya durante la subasta
              </label>

              {/* Type-specific solution editor */}
              <div className="pt-3 border-t border-[#E2E8F0] flex flex-col gap-3">
                <h3 className="text-xs font-bold text-[#0F172A]">
                  Solución / criterio de evaluación
                </h3>

                {round.type === 'number' && (
                  <div className="grid grid-cols-3 gap-3">
                    <input
                      type="number"
                      aria-label="Solución numérica"
                      value={round.solution}
                      onChange={(e) =>
                        updateRound((r) =>
                          r.type === 'number' ? { ...r, solution: Number(e.target.value) } : r,
                        )
                      }
                      className="min-h-[40px] px-3 rounded-lg border border-[#CBD5E1] font-mono text-sm"
                    />
                    <input
                      type="number"
                      step="0.1"
                      aria-label="Tolerancia"
                      value={round.tolerance}
                      onChange={(e) =>
                        updateRound((r) =>
                          r.type === 'number' ? { ...r, tolerance: Number(e.target.value) } : r,
                        )
                      }
                      placeholder="Tolerancia"
                      className="min-h-[40px] px-3 rounded-lg border border-[#CBD5E1] font-mono text-sm"
                    />
                    <input
                      type="text"
                      aria-label="Unidad"
                      value={round.unit ?? ''}
                      onChange={(e) =>
                        updateRound((r) =>
                          r.type === 'number' ? { ...r, unit: e.target.value } : r,
                        )
                      }
                      placeholder="Unidad (ej. m/s)"
                      className="min-h-[40px] px-3 rounded-lg border border-[#CBD5E1] text-sm"
                    />
                  </div>
                )}

                {round.type === 'word' && (
                  <input
                    type="text"
                    aria-label="Palabras clave aceptadas separadas por coma"
                    value={round.acceptedAnswers.join(', ')}
                    onChange={(e) =>
                      updateRound((r) =>
                        r.type === 'word'
                          ? {
                              ...r,
                              acceptedAnswers: e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean),
                            }
                          : r,
                      )
                    }
                    placeholder="Separadas por comas..."
                    className="min-h-[40px] px-3 rounded-lg border border-[#CBD5E1] text-sm"
                  />
                )}

                {round.type === 'choice' && (
                  <div className="flex flex-col gap-2">
                    {round.options.map((opt, oi) => (
                      <div key={opt.id} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name={`correct-${round.id}`}
                          checked={round.correctOptionId === opt.id}
                          onChange={() =>
                            updateRound((r) =>
                              r.type === 'choice' ? { ...r, correctOptionId: opt.id } : r,
                            )
                          }
                        />
                        <input
                          type="text"
                          value={opt.label}
                          onChange={(e) =>
                            updateRound((r) =>
                              r.type === 'choice'
                                ? {
                                    ...r,
                                    options: r.options.map((o, idx) =>
                                      idx === oi ? { ...o, label: e.target.value } : o,
                                    ),
                                  }
                                : r,
                            )
                          }
                          className="min-h-[38px] flex-1 px-3 rounded-lg border border-[#CBD5E1] text-sm"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {round.type === 'multiselect' && (
                  <div className="flex flex-col gap-2">
                    {round.options.map((opt, oi) => (
                      <div key={opt.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={round.correctOptionIds.includes(opt.id)}
                          onChange={(e) =>
                            updateRound((r) =>
                              r.type === 'multiselect'
                                ? {
                                    ...r,
                                    correctOptionIds: e.target.checked
                                      ? [...r.correctOptionIds, opt.id]
                                      : r.correctOptionIds.filter((id) => id !== opt.id),
                                  }
                                : r,
                            )
                          }
                        />
                        <input
                          type="text"
                          value={opt.label}
                          onChange={(e) =>
                            updateRound((r) =>
                              r.type === 'multiselect'
                                ? {
                                    ...r,
                                    options: r.options.map((o, idx) =>
                                      idx === oi ? { ...o, label: e.target.value } : o,
                                    ),
                                  }
                                : r,
                            )
                          }
                          className="min-h-[38px] flex-1 px-3 rounded-lg border border-[#CBD5E1] text-sm"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {round.type === 'fill' && (
                  <div className="flex flex-col gap-2">
                    <textarea
                      rows={2}
                      value={round.template}
                      onChange={(e) =>
                        updateRound((r) =>
                          r.type === 'fill' ? { ...r, template: e.target.value } : r,
                        )
                      }
                      placeholder="Texto con huecos {{1}}, {{2}}..."
                      className="px-3 py-2 rounded-lg border border-[#CBD5E1] text-sm"
                    />
                    <input
                      type="text"
                      value={round.answers.join(' || ')}
                      onChange={(e) =>
                        updateRound((r) =>
                          r.type === 'fill'
                            ? { ...r, answers: e.target.value.split('||').map((s) => s.trim()) }
                            : r,
                        )
                      }
                      placeholder="Respuestas separadas por || (sinónimos con |)"
                      className="min-h-[38px] px-3 rounded-lg border border-[#CBD5E1] text-sm"
                    />
                  </div>
                )}

                {round.type === 'order' && (
                  <div className="flex flex-col gap-2">
                    {round.items.map((it, ii) => (
                      <input
                        key={it.id}
                        type="text"
                        value={it.label}
                        onChange={(e) =>
                          updateRound((r) =>
                            r.type === 'order'
                              ? {
                                  ...r,
                                  items: r.items.map((x, idx) =>
                                    idx === ii ? { ...x, label: e.target.value } : x,
                                  ),
                                }
                              : r,
                          )
                        }
                        className="min-h-[38px] px-3 rounded-lg border border-[#CBD5E1] text-sm"
                      />
                    ))}
                  </div>
                )}

                {round.type === 'match' && (
                  <div className="flex flex-col gap-2">
                    {round.pairs.map((pair, pi) => (
                      <div key={pair.id} className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={pair.left}
                          onChange={(e) =>
                            updateRound((r) =>
                              r.type === 'match'
                                ? {
                                    ...r,
                                    pairs: r.pairs.map((x, idx) =>
                                      idx === pi ? { ...x, left: e.target.value } : x,
                                    ),
                                  }
                                : r,
                            )
                          }
                          className="min-h-[38px] px-3 rounded-lg border border-[#CBD5E1] text-sm"
                        />
                        <input
                          type="text"
                          value={pair.right}
                          onChange={(e) =>
                            updateRound((r) =>
                              r.type === 'match'
                                ? {
                                    ...r,
                                    pairs: r.pairs.map((x, idx) =>
                                      idx === pi ? { ...x, right: e.target.value } : x,
                                    ),
                                  }
                                : r,
                            )
                          }
                          className="min-h-[38px] px-3 rounded-lg border border-[#CBD5E1] text-sm"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {round.type === 'manual' && (
                  <textarea
                    rows={2}
                    value={round.rubric ?? ''}
                    onChange={(e) =>
                      updateRound((r) =>
                        r.type === 'manual' ? { ...r, rubric: e.target.value } : r,
                      )
                    }
                    placeholder="Criterio de evaluación presencial para el profesor..."
                    className="px-3 py-2 rounded-lg border border-[#CBD5E1] text-sm"
                  />
                )}
              </div>

              {/* Lots Editor */}
              <div className="pt-3 border-t border-[#E2E8F0] flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-[#0F172A]">
                    Lotes subastables ({round.lots.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      updateRound((r) => ({
                        ...r,
                        lots: [...r.lots, makeBlankLot(r.lots.length + 1)],
                      }))
                    }
                    className="text-xs font-semibold text-[#9F1239] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Añadir lote
                  </button>
                </div>

                {round.lots.map((lot, li) => (
                  <div
                    key={lot.id}
                    className="p-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] flex flex-col gap-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        aria-label={`Título del lote ${li + 1}`}
                        value={lot.title}
                        onChange={(e) =>
                          updateRound((r) => ({
                            ...r,
                            lots: r.lots.map((x, i) =>
                              i === li ? { ...x, title: e.target.value } : x,
                            ),
                          }))
                        }
                        className="min-h-[36px] flex-1 min-w-[180px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-sm font-semibold"
                      />
                      <select
                        aria-label={`Nivel del lote ${li + 1}`}
                        value={lot.tier}
                        onChange={(e) =>
                          updateRound((r) => ({
                            ...r,
                            lots: r.lots.map((x, i) =>
                              i === li ? { ...x, tier: e.target.value as SubastaLotTier } : x,
                            ),
                          }))
                        }
                        className="min-h-[36px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-xs"
                      >
                        {(['direct', 'intermediate', 'indirect'] as SubastaLotTier[]).map((tier) => (
                          <option key={tier} value={tier}>
                            {lotTierLabel(tier)}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={0}
                        aria-label={`Precio de salida del lote ${li + 1}`}
                        value={lot.startingBid}
                        onChange={(e) =>
                          updateRound((r) => ({
                            ...r,
                            lots: r.lots.map((x, i) =>
                              i === li ? { ...x, startingBid: Number(e.target.value) } : x,
                            ),
                          }))
                        }
                        className="min-h-[36px] w-24 px-2.5 rounded-lg border border-[#CBD5E1] bg-white font-mono text-xs tabular-nums"
                      />
                      <button
                        type="button"
                        disabled={round.lots.length <= 1}
                        aria-label={`Eliminar lote ${lot.title}`}
                        onClick={() =>
                          updateRound((r) => ({
                            ...r,
                            lots: r.lots.filter((_, i) => i !== li),
                          }))
                        }
                        className="p-1.5 text-[#BE123C] disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <input
                      type="text"
                      aria-label={`Descripción pública del lote ${li + 1}`}
                      value={lot.teaser}
                      onChange={(e) =>
                        updateRound((r) => ({
                          ...r,
                          lots: r.lots.map((x, i) =>
                            i === li ? { ...x, teaser: e.target.value } : x,
                          ),
                        }))
                      }
                      placeholder="Qué ven los alumnos antes de pujar..."
                      className="min-h-[36px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-xs"
                    />

                    <textarea
                      rows={2}
                      aria-label={`Contenido secreto del lote ${li + 1}`}
                      value={lot.content}
                      onChange={(e) =>
                        updateRound((r) => ({
                          ...r,
                          lots: r.lots.map((x, i) =>
                            i === li ? { ...x, content: e.target.value } : x,
                          ),
                        }))
                      }
                      placeholder="Contenido secreto desvelado únicamente al ganador..."
                      className="px-2.5 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs"
                    />
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
