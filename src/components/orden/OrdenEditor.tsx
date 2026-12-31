import { useEffect, useMemo, useState } from 'react';
import { ProjectorToggleButton } from '../ProjectorMode';
import {
  ArrowLeft,
  Download,
  FileSpreadsheet,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { DEFAULT_ORDEN_PACKS } from '../../orden/defaultPacks';
import {
  defaultToleranceForPeriod,
  roundTypeLabel,
} from '../../orden/ordenLogic';
import {
  exportPackToCsv,
  importPackFromCsv,
  ORDEN_PACK_FORMAT,
  ORDEN_SUBJECT_OPTIONS,
  parsePackJson,
  serializePackJson,
  slugifyFilename,
  validateAndNormalizePack,
} from '../../orden/packFormat';
import type {
  OrdenPack,
  OrdenRound,
  OrdenRoundType,
} from '../../orden/protocol';
import { downloadTextFile } from './OrdenMechanics';
import { TimelinePreview } from './OrdenTimelineBoard';

interface OrdenEditorProps {
  onBack: () => void;
}

const DRAFT_KEY = 'je_orden_editor_draft_v1';

function createEmptyRound(type: OrdenRoundType, idx: number, subject: string): OrdenRound {
  const id = `reto_${Date.now()}_${idx}`;
  if (type === 'order') {
    return {
      id,
      type: 'order',
      title: `Nuevo reto de orden ${idx + 1}`,
      prompt: 'Ordena estas tarjetas en la secuencia correcta.',
      subject,
      axisLeft: 'Inicio',
      axisRight: 'Final',
      items: [
        { id: `${id}_1`, label: 'Primer elemento' },
        { id: `${id}_2`, label: 'Segundo elemento' },
        { id: `${id}_3`, label: 'Tercer elemento' },
      ],
    };
  }
  if (type === 'classify') {
    return {
      id,
      type: 'classify',
      title: `Nuevo reto de clasificación ${idx + 1}`,
      prompt: 'Clasifica cada tarjeta en la categoría correcta.',
      subject,
      categories: [
        { id: 'cat_1', label: 'Categoría A' },
        { id: 'cat_2', label: 'Categoría B' },
      ],
      items: [
        { id: `${id}_1`, label: 'Ejemplo 1', categoryId: 'cat_1' },
        { id: `${id}_2`, label: 'Ejemplo 2', categoryId: 'cat_2' },
        { id: `${id}_3`, label: 'Ejemplo 3', categoryId: 'cat_1' },
      ],
    };
  }
  if (type === 'timeline') {
    return {
      id,
      type: 'timeline',
      title: `Nueva línea temporal ${idx + 1}`,
      prompt: 'Coloca cada acontecimiento en su lugar aproximado de la línea temporal.',
      subject,
      startYear: 1800,
      endYear: 2000,
      showDates: true,
      toleranceYears: defaultToleranceForPeriod(1800, 2000),
      items: [
        { id: `${id}_1`, label: 'Primer acontecimiento', year: 1848 },
        { id: `${id}_2`, label: 'Segundo acontecimiento', year: 1914 },
        { id: `${id}_3`, label: 'Tercer acontecimiento', year: 1969 },
      ],
    };
  }
  return {
    id,
    type: 'connect',
    title: `Nuevo reto de conexiones ${idx + 1}`,
    prompt: 'Relaciona cada elemento de la izquierda con su pareja.',
    subject,
    leftLabel: 'Concepto',
    rightLabel: 'Correspondencia',
    pairs: [
      { id: `${id}_1`, left: 'Elemento A', right: 'Pareja A' },
      { id: `${id}_2`, left: 'Elemento B', right: 'Pareja B' },
      { id: `${id}_3`, left: 'Elemento C', right: 'Pareja C' },
    ],
  };
}

export function OrdenEditor({ onBack }: OrdenEditorProps) {
  const [pack, setPack] = useState<OrdenPack>(() => {
    try {
      const saved = window.localStorage.getItem(DRAFT_KEY);
      if (saved) {
        const res = parsePackJson(saved);
        if (res.valid && res.pack) return res.pack;
      }
    } catch {
      // Ignore storage failure
    }
    return structuredClone(DEFAULT_ORDEN_PACKS[0]);
  });
  const [activeIdx, setActiveIdx] = useState(0);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(DRAFT_KEY, serializePackJson(pack));
    } catch {
      // Ignore storage quota
    }
  }, [pack]);

  const validation = useMemo(() => validateAndNormalizePack(pack), [pack]);
  const activeRound = pack.rounds[activeIdx] ?? pack.rounds[0];

  const updateRound = (idx: number, next: OrdenRound) => {
    setPack((prev) => ({
      ...prev,
      rounds: prev.rounds.map((r, i) => (i === idx ? next : r)),
    }));
  };

  const addRound = (type: OrdenRoundType) => {
    const next = createEmptyRound(type, pack.rounds.length, pack.subject);
    setPack((prev) => ({ ...prev, rounds: [...prev.rounds, next] }));
    setActiveIdx(pack.rounds.length);
  };

  const removeRound = (idx: number) => {
    if (pack.rounds.length <= 1) return;
    setPack((prev) => ({
      ...prev,
      rounds: prev.rounds.filter((_, i) => i !== idx),
    }));
    setActiveIdx(Math.max(0, idx - 1));
  };

  const handleImportFile = async (file: File) => {
    setMessage(null);
    const text = await file.text();
    const res = file.name.toLowerCase().endsWith('.csv')
      ? importPackFromCsv(text, { title: file.name.replace(/\.csv$/i, '') })
      : parsePackJson(text);
    if (!res.valid || !res.pack) {
      setMessage(res.errors[0] ?? 'No se pudo importar el archivo.');
      return;
    }
    setPack(res.pack);
    setActiveIdx(0);
    setMessage(`Importado «${res.pack.title}» (${res.pack.rounds.length} retos).`);
  };

  const handleExportJson = () => {
    if (!validation.valid || !validation.pack) {
      setMessage(validation.errors[0] ?? 'Corrige los errores antes de exportar.');
      return;
    }
    downloadTextFile(
      `${slugifyFilename(validation.pack.title)}.json`,
      serializePackJson({ ...validation.pack, format: ORDEN_PACK_FORMAT }),
      'application/json;charset=utf-8',
    );
  };

  const handleExportCsv = () => {
    if (!validation.valid || !validation.pack) {
      setMessage(validation.errors[0] ?? 'Corrige los errores antes de exportar.');
      return;
    }
    downloadTextFile(
      `${slugifyFilename(validation.pack.title)}.csv`,
      exportPackToCsv(validation.pack),
      'text/csv;charset=utf-8',
    );
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="bg-white border-b border-slate-200 px-4 md:px-8 h-16 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 hover:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          Menú
        </button>

        <span className="text-sm font-bold text-slate-900 truncate">
          Creador de paquetes · Línea de Orden
        </span>

        <div className="flex items-center gap-2 shrink-0">
          <ProjectorToggleButton />
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 text-xs font-semibold text-slate-800 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Guardar JSON
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 md:px-8 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sidebar: pack metadata + round list */}
        <aside className="lg:col-span-4 flex flex-col gap-4">
          <section className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col gap-3">
            <h1 className="text-base font-bold text-slate-900">Datos del paquete</h1>

            <div>
              <label htmlFor="ed-title" className="block text-xs font-semibold text-slate-600 mb-1">
                Título
              </label>
              <input
                id="ed-title"
                type="text"
                value={pack.title}
                onChange={(e) => setPack({ ...pack, title: e.target.value })}
                className="w-full min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="ed-subject" className="block text-xs font-semibold text-slate-600 mb-1">
                  Asignatura
                </label>
                <select
                  id="ed-subject"
                  value={pack.subject}
                  onChange={(e) => setPack({ ...pack, subject: e.target.value })}
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 px-2.5 text-sm text-slate-900 bg-white"
                >
                  {ORDEN_SUBJECT_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ed-level" className="block text-xs font-semibold text-slate-600 mb-1">
                  Curso
                </label>
                <input
                  id="ed-level"
                  type="text"
                  value={pack.level ?? ''}
                  onChange={(e) => setPack({ ...pack, level: e.target.value })}
                  placeholder="4.º ESO"
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
                />
              </div>
            </div>

            <label className="min-h-[40px] rounded-lg border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 flex items-center justify-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Importar .json o .csv
              <input
                type="file"
                accept=".json,.csv"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleImportFile(file);
                }}
              />
            </label>
          </section>

          <section className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col gap-3">
            <h2 className="text-sm font-bold text-slate-900">
              Retos ({pack.rounds.length})
            </h2>

            <ul className="flex flex-col gap-1.5">
              {pack.rounds.map((r, idx) => (
                <li key={r.id} className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveIdx(idx)}
                    className={`flex-1 min-w-0 text-left rounded-lg border px-3 py-2 text-xs cursor-pointer transition-colors ${
                      idx === activeIdx
                        ? 'bg-indigo-50 border-indigo-400 text-indigo-950 font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <p className="truncate">
                      {idx + 1}. {r.title}
                    </p>
                    <p className="text-[11px] opacity-70 mt-0.5">{roundTypeLabel(r.type)}</p>
                  </button>
                  <button
                    type="button"
                    disabled={pack.rounds.length <= 1}
                    onClick={() => removeRound(idx)}
                    aria-label={`Eliminar reto ${r.title}`}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>

            <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => addRound('timeline')}
                className="min-h-[36px] inline-flex items-center justify-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/50 hover:bg-indigo-50 text-xs font-semibold text-indigo-800 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Línea
              </button>
              <button
                type="button"
                onClick={() => addRound('order')}
                className="min-h-[36px] inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Orden
              </button>
              <button
                type="button"
                onClick={() => addRound('classify')}
                className="min-h-[36px] inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Clasif.
              </button>
              <button
                type="button"
                onClick={() => addRound('connect')}
                className="min-h-[36px] inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Unir
              </button>
            </div>
          </section>
        </aside>

        {/* Main Editor Pane */}
        <section className="lg:col-span-8 flex flex-col gap-4">
          {message && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm text-indigo-900">
              {message}
            </div>
          )}

          {!validation.valid && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              <p className="font-semibold mb-1">Revisa estos avisos antes de exportar:</p>
              <ul className="list-disc pl-5 text-xs space-y-0.5">
                {validation.errors.slice(0, 5).map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {activeRound && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <span className="text-xs font-semibold text-indigo-700">
                  Reto {activeIdx + 1} · {roundTypeLabel(activeRound.type)}
                </span>
                <select
                  aria-label="Asignatura del reto"
                  value={activeRound.subject}
                  onChange={(e) =>
                    updateRound(activeIdx, { ...activeRound, subject: e.target.value })
                  }
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800 bg-white"
                >
                  {ORDEN_SUBJECT_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Título del reto
                </label>
                <input
                  type="text"
                  value={activeRound.title}
                  onChange={(e) =>
                    updateRound(activeIdx, { ...activeRound, title: e.target.value })
                  }
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Consigna para el alumnado
                </label>
                <input
                  type="text"
                  value={activeRound.prompt}
                  onChange={(e) =>
                    updateRound(activeIdx, { ...activeRound, prompt: e.target.value })
                  }
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm text-slate-900"
                />
              </div>

              {/* ORDER EDITOR */}
              {activeRound.type === 'order' && (
                <div className="flex flex-col gap-2.5">
                  <p className="text-xs text-slate-500">
                    Escribe las tarjetas <strong>en el orden correcto</strong> (se mezclarán automáticamente al jugar).
                  </p>
                  {activeRound.items.map((item, i) => (
                    <div key={item.id} className="flex items-center gap-2">
                      <span className="w-7 text-xs font-bold text-slate-500 tabular-nums text-center">
                        {i + 1}.
                      </span>
                      <input
                        type="text"
                        value={item.label}
                        onChange={(e) => {
                          const nextItems = activeRound.items.map((x, k) =>
                            k === i ? { ...x, label: e.target.value } : x,
                          );
                          updateRound(activeIdx, { ...activeRound, items: nextItems });
                        }}
                        className="flex-1 min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
                      />
                      <button
                        type="button"
                        disabled={activeRound.items.length <= 3}
                        onClick={() =>
                          updateRound(activeIdx, {
                            ...activeRound,
                            items: activeRound.items.filter((_, k) => k !== i),
                          })
                        }
                        aria-label={`Eliminar tarjeta ${i + 1}`}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  {activeRound.items.length < 8 && (
                    <button
                      type="button"
                      onClick={() =>
                        updateRound(activeIdx, {
                          ...activeRound,
                          items: [
                            ...activeRound.items,
                            { id: `item_${Date.now()}`, label: 'Nueva tarjeta' },
                          ],
                        })
                      }
                      className="self-start min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Añadir tarjeta
                    </button>
                  )}
                </div>
              )}

              {/* CLASSIFY EDITOR */}
              {activeRound.type === 'classify' && (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-2">
                    <p className="text-xs font-semibold text-slate-600">Categorías</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {activeRound.categories.map((cat, i) => (
                        <div key={cat.id} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={cat.label}
                            onChange={(e) => {
                              const nextCats = activeRound.categories.map((c, k) =>
                                k === i ? { ...c, label: e.target.value } : c,
                              );
                              updateRound(activeIdx, { ...activeRound, categories: nextCats });
                            }}
                            className="flex-1 min-h-[38px] rounded-lg border border-slate-300 px-3 text-sm"
                          />
                          <button
                            type="button"
                            disabled={activeRound.categories.length <= 2}
                            onClick={() => {
                              const removed = cat.id;
                              const nextCats = activeRound.categories.filter((_, k) => k !== i);
                              const fallbackCat = nextCats[0]?.id ?? '';
                              const nextItems = activeRound.items.map((it) =>
                                it.categoryId === removed ? { ...it, categoryId: fallbackCat } : it,
                              );
                              updateRound(activeIdx, {
                                ...activeRound,
                                categories: nextCats,
                                items: nextItems,
                              });
                            }}
                            aria-label={`Eliminar categoría ${cat.label}`}
                            className="p-2 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                    {activeRound.categories.length < 5 && (
                      <button
                        type="button"
                        onClick={() =>
                          updateRound(activeIdx, {
                            ...activeRound,
                            categories: [
                              ...activeRound.categories,
                              { id: `cat_${Date.now()}`, label: 'Nueva categoría' },
                            ],
                          })
                        }
                        className="self-start min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Añadir categoría
                      </button>
                    )}
                  </div>

                  <div className="flex flex-col gap-2">
                    <p className="text-xs font-semibold text-slate-600">Tarjetas y su categoría correcta</p>
                    {activeRound.items.map((item, i) => (
                      <div key={item.id} className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={item.label}
                          onChange={(e) => {
                            const nextItems = activeRound.items.map((x, k) =>
                              k === i ? { ...x, label: e.target.value } : x,
                            );
                            updateRound(activeIdx, { ...activeRound, items: nextItems });
                          }}
                          className="flex-1 min-h-[38px] rounded-lg border border-slate-300 px-3 text-sm"
                        />
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label={`Categoría correcta para ${item.label}`}
                            value={item.categoryId}
                            onChange={(e) => {
                              const nextItems = activeRound.items.map((x, k) =>
                                k === i ? { ...x, categoryId: e.target.value } : x,
                              );
                              updateRound(activeIdx, { ...activeRound, items: nextItems });
                            }}
                            className="min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                          >
                            {activeRound.categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={activeRound.items.length <= 3}
                            onClick={() =>
                              updateRound(activeIdx, {
                                ...activeRound,
                                items: activeRound.items.filter((_, k) => k !== i),
                              })
                            }
                            aria-label={`Eliminar tarjeta ${item.label}`}
                            className="p-2 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                    {activeRound.items.length < 12 && (
                      <button
                        type="button"
                        onClick={() =>
                          updateRound(activeIdx, {
                            ...activeRound,
                            items: [
                              ...activeRound.items,
                              {
                                id: `item_${Date.now()}`,
                                label: 'Nueva tarjeta',
                                categoryId: activeRound.categories[0]?.id ?? '',
                              },
                            ],
                          })
                        }
                        className="self-start min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Añadir tarjeta
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* CONNECT EDITOR */}
              {activeRound.type === 'connect' && (
                <div className="flex flex-col gap-2.5">
                  <p className="text-xs text-slate-500">
                    Define cada pareja correcta (columna derecha se mezclará automáticamente).
                  </p>
                  {activeRound.pairs.map((pair, i) => (
                    <div key={pair.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        value={pair.left}
                        placeholder="Concepto / causa"
                        onChange={(e) => {
                          const next = activeRound.pairs.map((p, k) =>
                            k === i ? { ...p, left: e.target.value } : p,
                          );
                          updateRound(activeIdx, { ...activeRound, pairs: next });
                        }}
                        className="sm:col-span-5 min-h-[38px] rounded-lg border border-slate-300 px-3 text-sm"
                      />
                      <input
                        type="text"
                        value={pair.right}
                        placeholder="Pareja / efecto"
                        onChange={(e) => {
                          const next = activeRound.pairs.map((p, k) =>
                            k === i ? { ...p, right: e.target.value } : p,
                          );
                          updateRound(activeIdx, { ...activeRound, pairs: next });
                        }}
                        className="sm:col-span-6 min-h-[38px] rounded-lg border border-slate-300 px-3 text-sm"
                      />
                      <button
                        type="button"
                        disabled={activeRound.pairs.length <= 3}
                        onClick={() =>
                          updateRound(activeIdx, {
                            ...activeRound,
                            pairs: activeRound.pairs.filter((_, k) => k !== i),
                          })
                        }
                        aria-label={`Eliminar pareja ${i + 1}`}
                        className="sm:col-span-1 p-2 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer justify-self-end"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  {activeRound.pairs.length < 8 && (
                    <button
                      type="button"
                      onClick={() =>
                        updateRound(activeIdx, {
                          ...activeRound,
                          pairs: [
                            ...activeRound.pairs,
                            {
                              id: `pair_${Date.now()}`,
                              left: 'Nuevo elemento',
                              right: `Correspondencia ${activeRound.pairs.length + 1}`,
                            },
                          ],
                        })
                      }
                      className="self-start min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Añadir pareja
                    </button>
                  )}
                </div>
              )}

              {/* TIMELINE EDITOR */}
              {activeRound.type === 'timeline' && (
                <div className="flex flex-col gap-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="tl-start" className="block text-xs font-semibold text-slate-600 mb-1">
                        Año inicial
                      </label>
                      <input
                        id="tl-start"
                        type="number"
                        value={activeRound.startYear}
                        onChange={(e) => {
                          const startYear = Number(e.target.value);
                          if (!Number.isFinite(startYear)) return;
                          updateRound(activeIdx, { ...activeRound, startYear });
                        }}
                        className="w-full min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label htmlFor="tl-end" className="block text-xs font-semibold text-slate-600 mb-1">
                        Año final
                      </label>
                      <input
                        id="tl-end"
                        type="number"
                        value={activeRound.endYear}
                        onChange={(e) => {
                          const endYear = Number(e.target.value);
                          if (!Number.isFinite(endYear)) return;
                          updateRound(activeIdx, { ...activeRound, endYear });
                        }}
                        className="w-full min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label htmlFor="tl-tol" className="block text-xs font-semibold text-slate-600 mb-1">
                        Margen de exactitud (± años)
                      </label>
                      <input
                        id="tl-tol"
                        type="number"
                        min={0}
                        max={200}
                        value={activeRound.toleranceYears}
                        onChange={(e) => {
                          const tol = Math.max(0, Number(e.target.value) || 0);
                          updateRound(activeIdx, { ...activeRound, toleranceYears: tol });
                        }}
                        className="w-full min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 text-sm text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeRound.showDates}
                      onChange={(e) =>
                        updateRound(activeIdx, { ...activeRound, showDates: e.target.checked })
                      }
                      className="w-4 h-4 accent-indigo-600"
                    />
                    Mostrar fechas en las marcas iguales de la línea (máx. 50 años por tramo)
                  </label>

                  {activeRound.endYear > activeRound.startYear && (
                    <TimelinePreview
                      startYear={activeRound.startYear}
                      endYear={activeRound.endYear}
                      showDates={activeRound.showDates}
                      toleranceYears={activeRound.toleranceYears}
                      actualItems={activeRound.items}
                    />
                  )}

                  <div className="flex flex-col gap-2">
                    <p className="text-xs font-semibold text-slate-600">
                      Eventos y año exacto (los años negativos se muestran como a. C.)
                    </p>
                    {activeRound.items.map((item, i) => (
                      <div key={item.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <input
                          type="text"
                          value={item.label}
                          placeholder="Evento histórico o científico"
                          onChange={(e) => {
                            const nextItems = activeRound.items.map((x, k) =>
                              k === i ? { ...x, label: e.target.value } : x,
                            );
                            updateRound(activeIdx, { ...activeRound, items: nextItems });
                          }}
                          className="sm:col-span-6 min-h-[38px] rounded-lg border border-slate-300 px-3 text-sm"
                        />
                        <input
                          type="number"
                          aria-label={`Año exacto de ${item.label}`}
                          value={item.year}
                          onChange={(e) => {
                            const yr = Number(e.target.value);
                            if (!Number.isFinite(yr)) return;
                            const nextItems = activeRound.items.map((x, k) =>
                              k === i ? { ...x, year: Math.round(yr) } : x,
                            );
                            updateRound(activeIdx, { ...activeRound, items: nextItems });
                          }}
                          className="sm:col-span-2 min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-sm font-mono tabular-nums"
                        />
                        <input
                          type="text"
                          value={item.hint ?? ''}
                          placeholder="Pista opcional"
                          onChange={(e) => {
                            const nextItems = activeRound.items.map((x, k) =>
                              k === i ? { ...x, hint: e.target.value || undefined } : x,
                            );
                            updateRound(activeIdx, { ...activeRound, items: nextItems });
                          }}
                          className="sm:col-span-3 min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={activeRound.items.length <= 2}
                          onClick={() =>
                            updateRound(activeIdx, {
                              ...activeRound,
                              items: activeRound.items.filter((_, k) => k !== i),
                            })
                          }
                          aria-label={`Eliminar evento ${item.label}`}
                          className="sm:col-span-1 p-2 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer justify-self-end"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                    {activeRound.items.length < 8 && (
                      <button
                        type="button"
                        onClick={() =>
                          updateRound(activeIdx, {
                            ...activeRound,
                            items: [
                              ...activeRound.items,
                              {
                                id: `ev_${Date.now()}`,
                                label: 'Nuevo evento',
                                year: Math.round((activeRound.startYear + activeRound.endYear) / 2),
                              },
                            ],
                          })
                        }
                        className="self-start min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Añadir evento
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Explicación para mostrar al corregir (opcional)
                </label>
                <textarea
                  rows={2}
                  value={activeRound.explanation ?? ''}
                  onChange={(e) =>
                    updateRound(activeIdx, { ...activeRound, explanation: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-900"
                />
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
