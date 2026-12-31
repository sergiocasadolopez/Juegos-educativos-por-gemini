import { useEffect, useMemo, useRef, useState } from 'react';
import { ProjectorToggleButton } from '../ProjectorMode';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Download,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { DEFAULT_ESCAPE_PACKS } from '../../escape/defaultPacks';
import {
  ALL_ESCAPE_LOCK_TYPES,
  ESCAPE_DEFAULT_HINT_PENALTY_SEC,
  ESCAPE_DEFAULT_WRONG_PENALTY_SEC,
  lockTypeLabel,
  splitFillTemplate,
} from '../../escape/escapeLogic';
import {
  parseEscapePackJson,
  serializeEscapePackJson,
  slugifyEscapeFilename,
  validateAndNormalizeEscapePack,
} from '../../escape/packFormat';
import {
  ESCAPE_MAX_LOCKS,
  ESCAPE_MIN_LOCKS,
  type EscapeLock,
  type EscapeLockType,
  type EscapePack,
} from '../../escape/protocol';

interface EscapeEditorProps {
  onBack: () => void;
}

const DRAFT_KEY = 'je_escape_editor_draft_v1';

function createBlankLock(type: EscapeLockType, index: number): EscapeLock {
  const base = {
    id: `candado-${Date.now()}-${index + 1}`,
    title: `Candado ${index + 1}`,
    subject: 'Multidisciplinar',
    prompt: 'Describe el enigma que debe resolver el equipo.',
    clueText: '',
    clueImageUrl: '',
    explanation: '',
    wrongPenaltySec: ESCAPE_DEFAULT_WRONG_PENALTY_SEC,
    hints: [
      {
        id: `h-${Date.now()}-1`,
        text: 'Escribe una pista opcional para ayudar a los equipos.',
        penaltySec: ESCAPE_DEFAULT_HINT_PENALTY_SEC,
      },
    ],
  };

  switch (type) {
    case 'code':
      return {
        ...base,
        type: 'code',
        solution: '1234',
        numericOnly: true,
        placeholder: '4 dígitos',
      };
    case 'word':
      return {
        ...base,
        type: 'word',
        acceptedAnswers: ['respuesta'],
        placeholder: 'Palabra clave',
      };
    case 'number':
      return {
        ...base,
        type: 'number',
        solution: 10,
        tolerance: 0,
        unit: '',
        placeholder: 'Ej.: 10,5',
      };
    case 'choice': {
      const id1 = `op-${Date.now()}-1`;
      const id2 = `op-${Date.now()}-2`;
      const id3 = `op-${Date.now()}-3`;
      return {
        ...base,
        type: 'choice',
        options: [
          { id: id1, label: 'Opción correcta' },
          { id: id2, label: 'Opción distractora 1' },
          { id: id3, label: 'Opción distractora 2' },
        ],
        correctOptionId: id1,
      };
    }
    case 'multiselect': {
      const id1 = `ms-${Date.now()}-1`;
      const id2 = `ms-${Date.now()}-2`;
      const id3 = `ms-${Date.now()}-3`;
      const id4 = `ms-${Date.now()}-4`;
      return {
        ...base,
        type: 'multiselect',
        options: [
          { id: id1, label: 'Respuesta correcta A' },
          { id: id2, label: 'Respuesta correcta B' },
          { id: id3, label: 'Distractor 1' },
          { id: id4, label: 'Distractor 2' },
        ],
        correctOptionIds: [id1, id2],
      };
    }
    case 'fill':
      return {
        ...base,
        type: 'fill',
        template: 'El agua está formada por {{hueco}} e {{hueco}}.',
        answers: ['hidrógeno|hidrogeno', 'oxígeno|oxigeno'],
      };
    case 'order':
      return {
        ...base,
        type: 'order',
        items: [
          { id: `it-${Date.now()}-1`, label: 'Primer paso' },
          { id: `it-${Date.now()}-2`, label: 'Segundo paso' },
          { id: `it-${Date.now()}-3`, label: 'Tercer paso' },
        ],
      };
    case 'match':
      return {
        ...base,
        type: 'match',
        pairs: [
          { id: `p-${Date.now()}-1`, left: 'Concepto A', right: 'Relación A' },
          { id: `p-${Date.now()}-2`, left: 'Concepto B', right: 'Relación B' },
          { id: `p-${Date.now()}-3`, left: 'Concepto C', right: 'Relación C' },
        ],
      };
  }
}

export function EscapeEditor({ onBack }: EscapeEditorProps) {
  const [pack, setPack] = useState<EscapePack>(() => {
    try {
      const saved = window.localStorage.getItem(DRAFT_KEY);
      if (saved) {
        const res = parseEscapePackJson(saved);
        if (res.pack) return res.pack;
      }
    } catch {
      // Ignore storage error
    }
    return structuredClone(DEFAULT_ESCAPE_PACKS[0]);
  });

  const [selectedIdx, setSelectedIdx] = useState(0);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(pack));
    } catch {
      // Ignore storage error
    }
  }, [pack]);

  const validation = useMemo(() => validateAndNormalizeEscapePack(pack), [pack]);
  const activeLock = pack.locks[selectedIdx] ?? pack.locks[0];

  const updateLock = (updater: (lock: EscapeLock) => EscapeLock) => {
    setPack((prev) => ({
      ...prev,
      locks: prev.locks.map((l, i) => (i === selectedIdx ? updater(l) : l)),
    }));
  };

  const addLock = (type: EscapeLockType) => {
    if (pack.locks.length >= ESCAPE_MAX_LOCKS) return;
    const created = createBlankLock(type, pack.locks.length);
    setPack((prev) => ({ ...prev, locks: [...prev.locks, created] }));
    setSelectedIdx(pack.locks.length);
  };

  const removeLock = (idx: number) => {
    if (pack.locks.length <= ESCAPE_MIN_LOCKS) return;
    setPack((prev) => ({
      ...prev,
      locks: prev.locks.filter((_, i) => i !== idx),
    }));
    setSelectedIdx((prev) => Math.max(0, Math.min(prev, pack.locks.length - 2)));
  };

  const moveLock = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= pack.locks.length) return;
    setPack((prev) => {
      const locks = [...prev.locks];
      [locks[idx], locks[target]] = [locks[target], locks[idx]];
      return { ...prev, locks };
    });
    setSelectedIdx(target);
  };

  const handleExport = () => {
    if (!validation.valid || !validation.pack) return;
    const blob = new Blob([serializeEscapePackJson(validation.pack)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slugifyEscapeFilename(validation.pack.title)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = parseEscapePackJson(String(reader.result ?? ''));
      if (!res.valid || !res.pack) {
        setImportError(res.errors[0] ?? 'El archivo JSON no es válido.');
      } else {
        setImportError(null);
        setPack(res.pack);
        setSelectedIdx(0);
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Inicio
            </button>
            <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">
              Creador de Salas de Escape (.json)
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ProjectorToggleButton />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              Importar
            </button>
            <button
              type="button"
              disabled={!validation.valid}
              onClick={handleExport}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 text-xs sm:text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-45 cursor-pointer"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              Descargar JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleImport}
            />
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {importError && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900">
            {importError}
          </div>
        )}

        {/* Validation banner */}
        <div
          className={`rounded-xl border px-4 py-3 text-sm flex items-start gap-2.5 ${
            validation.valid
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {validation.valid ? (
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-rose-600" aria-hidden="true" />
          )}
          <div>
            {validation.valid ? (
              <span>
                Paquete válido y guardado como borrador local. Listo para descargar e importar en clase.
              </span>
            ) : (
              <ul className="list-disc pl-4 space-y-0.5">
                {validation.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Pack metadata */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="md:col-span-2 space-y-1">
            <label htmlFor="ed-title" className="text-xs font-semibold text-slate-600">
              Título de la sala
            </label>
            <input
              id="ed-title"
              type="text"
              value={pack.title}
              onChange={(e) => setPack({ ...pack, title: e.target.value })}
              className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="ed-subject" className="text-xs font-semibold text-slate-600">
              Asignatura
            </label>
            <input
              id="ed-subject"
              type="text"
              value={pack.subject}
              onChange={(e) => setPack({ ...pack, subject: e.target.value })}
              className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="ed-duration" className="text-xs font-semibold text-slate-600">
              Duración (min)
            </label>
            <input
              id="ed-duration"
              type="number"
              min={2}
              max={120}
              value={Math.round(pack.defaultDurationSec / 60)}
              onChange={(e) =>
                setPack({
                  ...pack,
                  defaultDurationSec: Math.max(2, Math.min(120, Number(e.target.value) || 20)) * 60,
                })
              }
              className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-mono tabular-nums"
            />
          </div>
          <div className="md:col-span-3 space-y-1">
            <label htmlFor="ed-desc" className="text-xs font-semibold text-slate-600">
              Historia / Descripción breve
            </label>
            <input
              id="ed-desc"
              type="text"
              value={pack.description}
              onChange={(e) => setPack({ ...pack, description: e.target.value })}
              className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="ed-wrong" className="text-xs font-semibold text-slate-600">
              Penal. fallo (s)
            </label>
            <input
              id="ed-wrong"
              type="number"
              min={0}
              max={300}
              value={pack.defaultWrongPenaltySec}
              onChange={(e) =>
                setPack({
                  ...pack,
                  defaultWrongPenaltySec: Math.max(0, Math.min(300, Number(e.target.value) || 0)),
                })
              }
              className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-mono tabular-nums"
            />
          </div>
        </div>

        {/* Locks Sidebar + Detail Editor */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600 pb-1">
                <span>
                  Candados ({pack.locks.length}/{ESCAPE_MAX_LOCKS})
                </span>
              </div>
              <div className="space-y-2 max-h-[440px] overflow-y-auto pr-1">
                {pack.locks.map((lk, idx) => (
                  <div
                    key={lk.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 cursor-pointer transition ${
                      idx === selectedIdx
                        ? 'border-teal-600 bg-teal-50'
                        : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                    }`}
                    onClick={() => setSelectedIdx(idx)}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-teal-800">
                        C{idx + 1} · {lockTypeLabel(lk.type)}
                      </div>
                      <div className="text-sm font-semibold truncate">{lk.title}</div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveLock(idx, -1);
                        }}
                        disabled={idx === 0}
                        aria-label="Subir candado"
                        className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveLock(idx, 1);
                        }}
                        disabled={idx === pack.locks.length - 1}
                        aria-label="Bajar candado"
                        className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeLock(idx);
                        }}
                        disabled={pack.locks.length <= ESCAPE_MIN_LOCKS}
                        aria-label="Eliminar candado"
                        className="p-1.5 text-rose-500 hover:text-rose-700 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>Añadir candado</span>
                <span className="font-mono text-[11px] text-slate-400">
                  Máx. {ESCAPE_MAX_LOCKS}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {ALL_ESCAPE_LOCK_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    disabled={pack.locks.length >= ESCAPE_MAX_LOCKS}
                    onClick={() => addLock(type)}
                    className="min-h-[42px] inline-flex items-center justify-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-2 text-xs font-semibold text-slate-800 hover:border-teal-500 hover:bg-teal-50 disabled:opacity-40 cursor-pointer text-center leading-tight"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{lockTypeLabel(type)}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {activeLock && (
            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-600">Título</label>
                  <input
                    type="text"
                    value={activeLock.title}
                    onChange={(e) => updateLock((l) => ({ ...l, title: e.target.value }))}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-600">Asignatura</label>
                  <input
                    type="text"
                    value={activeLock.subject}
                    onChange={(e) => updateLock((l) => ({ ...l, subject: e.target.value }))}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Enunciado del enigma</label>
                <textarea
                  rows={3}
                  value={activeLock.prompt}
                  onChange={(e) => updateLock((l) => ({ ...l, prompt: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-600">Dato de campo (opcional)</label>
                  <input
                    type="text"
                    value={activeLock.clueText ?? ''}
                    onChange={(e) => updateLock((l) => ({ ...l, clueText: e.target.value }))}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-600">URL imagen pista (opcional)</label>
                  <input
                    type="url"
                    placeholder="https://..."
                    value={activeLock.clueImageUrl ?? ''}
                    onChange={(e) => updateLock((l) => ({ ...l, clueImageUrl: e.target.value }))}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm"
                  />
                </div>
              </div>

              {/* Type-specific solution editor */}
              {activeLock.type === 'code' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Código solución</label>
                    <input
                      type="text"
                      value={activeLock.solution}
                      onChange={(e) =>
                        updateLock((l) =>
                          l.type === 'code' ? { ...l, solution: e.target.value } : l,
                        )
                      }
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 font-mono font-bold uppercase"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-sm pt-5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(activeLock.numericOnly)}
                      onChange={(e) =>
                        updateLock((l) =>
                          l.type === 'code' ? { ...l, numericOnly: e.target.checked } : l,
                        )
                      }
                    />
                    Mostrar teclado numérico
                  </label>
                </div>
              )}

              {activeLock.type === 'word' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Respuestas aceptadas (separadas por comas)
                  </label>
                  <input
                    type="text"
                    value={activeLock.acceptedAnswers.join(', ')}
                    onChange={(e) =>
                      updateLock((l) =>
                        l.type === 'word'
                          ? {
                              ...l,
                              acceptedAnswers: e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean),
                            }
                          : l,
                      )
                    }
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                  />
                </div>
              )}

              {activeLock.type === 'number' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Valor exacto
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={Number.isFinite(activeLock.solution) ? activeLock.solution : 0}
                      onChange={(e) =>
                        updateLock((l) =>
                          l.type === 'number'
                            ? { ...l, solution: Number(e.target.value) }
                            : l,
                        )
                      }
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 font-mono font-bold tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Margen permitido (±)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={Number.isFinite(activeLock.tolerance) ? activeLock.tolerance : 0}
                      onChange={(e) =>
                        updateLock((l) =>
                          l.type === 'number'
                            ? { ...l, tolerance: Math.max(0, Number(e.target.value) || 0) }
                            : l,
                        )
                      }
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Unidad (opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ej.: m/s, kg, €"
                      value={activeLock.unit ?? ''}
                      onChange={(e) =>
                        updateLock((l) =>
                          l.type === 'number' ? { ...l, unit: e.target.value } : l,
                        )
                      }
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                    />
                  </div>
                </div>
              )}

              {activeLock.type === 'choice' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
                  <div className="text-xs font-semibold text-slate-700">
                    Opciones (marca el círculo de la única respuesta correcta)
                  </div>
                  {activeLock.options.map((opt, idx) => (
                    <div key={opt.id} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name={`choice-correct-${activeLock.id}`}
                        checked={activeLock.correctOptionId === opt.id}
                        onChange={() =>
                          updateLock((l) =>
                            l.type === 'choice' ? { ...l, correctOptionId: opt.id } : l,
                          )
                        }
                        aria-label={`Marcar opción ${idx + 1} como correcta`}
                        className="w-4 h-4 accent-teal-700 cursor-pointer shrink-0"
                      />
                      <input
                        type="text"
                        value={opt.label}
                        onChange={(e) =>
                          updateLock((l) =>
                            l.type === 'choice'
                              ? {
                                  ...l,
                                  options: l.options.map((x, i) =>
                                    i === idx ? { ...x, label: e.target.value } : x,
                                  ),
                                }
                              : l,
                          )
                        }
                        className="flex-1 min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                      />
                      <button
                        type="button"
                        disabled={activeLock.options.length <= 2}
                        onClick={() =>
                          updateLock((l) => {
                            if (l.type !== 'choice') return l;
                            const nextOpts = l.options.filter((_, i) => i !== idx);
                            const nextCorrect =
                              l.correctOptionId === opt.id
                                ? nextOpts[0]?.id ?? ''
                                : l.correctOptionId;
                            return { ...l, options: nextOpts, correctOptionId: nextCorrect };
                          })
                        }
                        aria-label="Eliminar opción"
                        className="p-2 text-rose-500 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    disabled={activeLock.options.length >= 8}
                    onClick={() =>
                      updateLock((l) =>
                        l.type === 'choice'
                          ? {
                              ...l,
                              options: [
                                ...l.options,
                                { id: `op-${Date.now()}`, label: 'Nueva opción' },
                              ],
                            }
                          : l,
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Añadir opción
                  </button>
                </div>
              )}

              {activeLock.type === 'multiselect' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
                  <div className="text-xs font-semibold text-slate-700">
                    Opciones (marca TODAS las casillas correctas)
                  </div>
                  {activeLock.options.map((opt, idx) => {
                    const checked = activeLock.correctOptionIds.includes(opt.id);
                    return (
                      <div key={opt.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            updateLock((l) => {
                              if (l.type !== 'multiselect') return l;
                              const nextIds = e.target.checked
                                ? [...new Set([...l.correctOptionIds, opt.id])]
                                : l.correctOptionIds.filter((id) => id !== opt.id);
                              return { ...l, correctOptionIds: nextIds };
                            })
                          }
                          aria-label={`Marcar opción ${idx + 1} como correcta`}
                          className="w-4 h-4 accent-teal-700 cursor-pointer shrink-0"
                        />
                        <input
                          type="text"
                          value={opt.label}
                          onChange={(e) =>
                            updateLock((l) =>
                              l.type === 'multiselect'
                                ? {
                                    ...l,
                                    options: l.options.map((x, i) =>
                                      i === idx ? { ...x, label: e.target.value } : x,
                                    ),
                                  }
                                : l,
                            )
                          }
                          className="flex-1 min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                        />
                        <button
                          type="button"
                          disabled={activeLock.options.length <= 2}
                          onClick={() =>
                            updateLock((l) => {
                              if (l.type !== 'multiselect') return l;
                              return {
                                ...l,
                                options: l.options.filter((_, i) => i !== idx),
                                correctOptionIds: l.correctOptionIds.filter(
                                  (id) => id !== opt.id,
                                ),
                              };
                            })
                          }
                          aria-label="Eliminar opción"
                          className="p-2 text-rose-500 disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    disabled={activeLock.options.length >= 8}
                    onClick={() =>
                      updateLock((l) =>
                        l.type === 'multiselect'
                          ? {
                              ...l,
                              options: [
                                ...l.options,
                                { id: `ms-${Date.now()}`, label: 'Nueva opción' },
                              ],
                            }
                          : l,
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Añadir opción
                  </button>
                </div>
              )}

              {activeLock.type === 'fill' && (() => {
                const { blankCount } = splitFillTemplate(activeLock.template);
                const syncAnswers = (tpl: string, existing: string[]) => {
                  const count = splitFillTemplate(tpl).blankCount;
                  return Array.from({ length: count }, (_, i) => existing[i] ?? '');
                };
                return (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-700">
                        Texto con marcadores {'{{hueco}}'} (entre 1 y 6 huecos)
                      </label>
                      <button
                        type="button"
                        disabled={blankCount >= 6}
                        onClick={() =>
                          updateLock((l) => {
                            if (l.type !== 'fill') return l;
                            const nextTpl = `${l.template} {{hueco}}`;
                            return {
                              ...l,
                              template: nextTpl,
                              answers: syncAnswers(nextTpl, l.answers),
                            };
                          })
                        }
                        className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-900 disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Insertar {'{{hueco}}'}
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      value={activeLock.template}
                      onChange={(e) => {
                        const nextTpl = e.target.value;
                        updateLock((l) =>
                          l.type === 'fill'
                            ? {
                                ...l,
                                template: nextTpl,
                                answers: syncAnswers(nextTpl, l.answers),
                              }
                            : l,
                        );
                      }}
                      className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm"
                    />
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-slate-700">
                        Respuestas por hueco ({blankCount} detectados · usa «|» para sinónimos)
                      </div>
                      {blankCount === 0 && (
                        <p className="text-xs text-rose-600">
                          Añade al menos un marcador {'{{hueco}}'} en el texto.
                        </p>
                      )}
                      {Array.from({ length: Math.min(blankCount, 6) }, (_, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold w-16 text-slate-500 shrink-0">
                            Hueco {idx + 1}:
                          </span>
                          <input
                            type="text"
                            placeholder="Ej.: oxígeno|oxigeno"
                            value={activeLock.answers[idx] ?? ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateLock((l) => {
                                if (l.type !== 'fill') return l;
                                const nextAns = syncAnswers(l.template, l.answers);
                                nextAns[idx] = val;
                                return { ...l, answers: nextAns };
                              });
                            }}
                            className="flex-1 min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {activeLock.type === 'order' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                  <div className="text-xs font-semibold text-slate-700">
                    Elementos en el orden CORRECTO (el alumno los verá desordenados)
                  </div>
                  {activeLock.items.map((it, idx) => (
                    <div key={it.id} className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold w-6 text-slate-500">
                        {idx + 1}.
                      </span>
                      <input
                        type="text"
                        value={it.label}
                        onChange={(e) =>
                          updateLock((l) =>
                            l.type === 'order'
                              ? {
                                  ...l,
                                  items: l.items.map((x, i) =>
                                    i === idx ? { ...x, label: e.target.value } : x,
                                  ),
                                }
                              : l,
                          )
                        }
                        className="flex-1 min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                      />
                      <button
                        type="button"
                        disabled={activeLock.items.length <= 3}
                        onClick={() =>
                          updateLock((l) =>
                            l.type === 'order'
                              ? { ...l, items: l.items.filter((_, i) => i !== idx) }
                              : l,
                          )
                        }
                        className="p-2 text-rose-500 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    disabled={activeLock.items.length >= 8}
                    onClick={() =>
                      updateLock((l) =>
                        l.type === 'order'
                          ? {
                              ...l,
                              items: [
                                ...l.items,
                                { id: `it-${Date.now()}`, label: 'Nuevo elemento' },
                              ],
                            }
                          : l,
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Añadir elemento
                  </button>
                </div>
              )}

              {activeLock.type === 'match' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                  <div className="text-xs font-semibold text-slate-700">
                    Parejas correctas (la columna derecha se barajará automáticamente)
                  </div>
                  {activeLock.pairs.map((p, idx) => (
                    <div key={p.id} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                      <input
                        type="text"
                        value={p.left}
                        onChange={(e) =>
                          updateLock((l) =>
                            l.type === 'match'
                              ? {
                                  ...l,
                                  pairs: l.pairs.map((x, i) =>
                                    i === idx ? { ...x, left: e.target.value } : x,
                                  ),
                                }
                              : l,
                          )
                        }
                        className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                      />
                      <input
                        type="text"
                        value={p.right}
                        onChange={(e) =>
                          updateLock((l) =>
                            l.type === 'match'
                              ? {
                                  ...l,
                                  pairs: l.pairs.map((x, i) =>
                                    i === idx ? { ...x, right: e.target.value } : x,
                                  ),
                                }
                              : l,
                          )
                        }
                        className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                      />
                      <button
                        type="button"
                        disabled={activeLock.pairs.length <= 3}
                        onClick={() =>
                          updateLock((l) =>
                            l.type === 'match'
                              ? { ...l, pairs: l.pairs.filter((_, i) => i !== idx) }
                              : l,
                          )
                        }
                        className="p-2 text-rose-500 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    disabled={activeLock.pairs.length >= 8}
                    onClick={() =>
                      updateLock((l) =>
                        l.type === 'match'
                          ? {
                              ...l,
                              pairs: [
                                ...l.pairs,
                                {
                                  id: `p-${Date.now()}`,
                                  left: 'Concepto',
                                  right: 'Pareja',
                                },
                              ],
                            }
                          : l,
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Añadir pareja
                  </button>
                </div>
              )}

              {/* Hints */}
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div className="text-xs font-semibold text-slate-600">
                  Pistas con penalización de tiempo
                </div>
                {activeLock.hints.map((h, hIdx) => (
                  <div key={h.id} className="grid grid-cols-[1fr_92px_auto] gap-2">
                    <input
                      type="text"
                      value={h.text}
                      onChange={(e) =>
                        updateLock((l) => ({
                          ...l,
                          hints: l.hints.map((x, i) =>
                            i === hIdx ? { ...x, text: e.target.value } : x,
                          ),
                        }))
                      }
                      className="min-h-[40px] rounded-lg border border-slate-300 bg-slate-50 px-3 text-sm"
                    />
                    <input
                      type="number"
                      min={0}
                      max={600}
                      value={h.penaltySec}
                      onChange={(e) =>
                        updateLock((l) => ({
                          ...l,
                          hints: l.hints.map((x, i) =>
                            i === hIdx
                              ? { ...x, penaltySec: Math.max(0, Number(e.target.value) || 0) }
                              : x,
                          ),
                        }))
                      }
                      className="min-h-[40px] rounded-lg border border-slate-300 bg-slate-50 px-2 text-sm font-mono tabular-nums text-center"
                      aria-label="Penalización en segundos"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateLock((l) => ({
                          ...l,
                          hints: l.hints.filter((_, i) => i !== hIdx),
                        }))
                      }
                      className="p-2 text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  disabled={activeLock.hints.length >= 4}
                  onClick={() =>
                    updateLock((l) => ({
                      ...l,
                      hints: [
                        ...l.hints,
                        {
                          id: `h-${Date.now()}`,
                          text: 'Nueva pista',
                          penaltySec: ESCAPE_DEFAULT_HINT_PENALTY_SEC,
                        },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Añadir pista
                </button>
              </div>

              <div className="space-y-1 pt-2 border-t border-slate-200">
                <label className="text-xs font-semibold text-slate-600">
                  Explicación didáctica al abrir el candado (opcional)
                </label>
                <input
                  type="text"
                  value={activeLock.explanation ?? ''}
                  onChange={(e) =>
                    updateLock((l) => ({ ...l, explanation: e.target.value }))
                  }
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm"
                />
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
