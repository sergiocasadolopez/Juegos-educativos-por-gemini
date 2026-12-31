import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ProjectorToggleButton } from '../ProjectorMode';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FilePlus2,
  FolderOpen,
  ImagePlus,
  LayoutGrid,
  List,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import {
  CHALLENGE_SUBJECTS,
  CHALLENGE_TEMPLATES,
  instantiateChallengeTemplate,
} from '../../rol/challengeTemplates';
import {
  computeAutoLayout,
  computeGridLayout,
  createEmptyStory,
  generateStoryId,
  getGridCoordinateLabel,
  getPageDisplayLabel,
  parseStoryFile,
  serializeStoryFile,
  validateStory,
  type AptitudeChallenge,
  type StoryChoice,
  type StoryData,
  type StoryPage,
} from '../../rol/storyFormat';
import {
  clearEditorDraft,
  loadEditorDraft,
  saveEditorDraft,
  type EditorDraftSnapshot,
} from '../../rol/sessionExtras';
import { StoryGridMap } from './StoryGridMap';

function downloadJsonFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function compressImageToDataUrl(file: File): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.readAsDataURL(file);
  });

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 960;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/webp', 0.8));
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export function RpgStoryEditor({ onBack }: { onBack: () => void }) {
  const [story, setStory] = useState<StoryData | null>(null);
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'map' | 'list' | 'print'>('map');
  const [notice, setNotice] = useState<{
    tone: 'error' | 'info' | 'success';
    text: string;
  } | null>(null);
  const [showIssues, setShowIssues] = useState(false);
  const [savedDraftInfo, setSavedDraftInfo] = useState<{
    snapshot: EditorDraftSnapshot;
    story: StoryData;
  } | null>(() => loadEditorDraft());
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);

  // Debounced autosave of current story draft in localStorage
  useEffect(() => {
    if (!story) return;
    const timer = window.setTimeout(() => {
      const saved = saveEditorDraft(story);
      if (saved) {
        setLastSavedAt(saved.savedAt);
        setSavedDraftInfo({ snapshot: saved, story });
      }
    }, 550);
    return () => window.clearTimeout(timer);
  }, [story]);

  const issues = useMemo(() => (story ? validateStory(story) : []), [story]);
  const errorCount = issues.filter((i) => i.severity === 'error').length;

  const selectedPage = useMemo(
    () => story?.pages.find((p) => p.id === selectedPageId) ?? null,
    [story, selectedPageId],
  );

  const handleLoadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseStoryFile(text);
      setStory(parsed.story);
      setSelectedPageId(parsed.story.firstPageId);
      setViewMode('map');
      setNotice({
        tone: 'success',
        text: `Historia "${parsed.story.title}" cargada (${parsed.story.pages.length} salas).`,
      });
    } catch (err) {
      setNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'No se pudo cargar el archivo.',
      });
    }
  };

  const handleCreateNew = () => {
    const fresh = createEmptyStory('Nueva Aventura', '');
    setStory(fresh);
    setSelectedPageId(fresh.firstPageId);
    setViewMode('map');
    setNotice({ tone: 'info', text: 'Historia nueva creada. Edita el título y añade salas.' });
  };

  const handleSaveJson = () => {
    if (!story) return;
    const content = serializeStoryFile(story);
    const safeName =
      story.title
        .trim()
        .replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_-]+/g, '_')
        .slice(0, 48) || 'historia_rol';
    downloadJsonFile(`${safeName}.json`, content);
    setNotice({
      tone: 'success',
      text: `Archivo "${safeName}.json" descargado en formato compatible.`,
    });
  };

  const handleAutoLayout = () => {
    if (!story) return;
    const layout = computeAutoLayout(story);
    setStory({
      ...story,
      pages: story.pages.map((p) => ({
        ...p,
        position: layout[p.id] ?? p.position ?? { x: 80, y: 200 },
      })),
    });
    setNotice({ tone: 'info', text: 'Salas reorganizadas automáticamente en el mapa.' });
  };

  const updateStory = (patch: Partial<StoryData>) => {
    setStory((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const updatePage = (pageId: string, patch: Partial<StoryPage>) => {
    setStory((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        pages: prev.pages.map((p) => (p.id === pageId ? { ...p, ...patch } : p)),
      };
    });
  };

  const handleAddPage = (colOverride?: number, rowOverride?: number) => {
    if (!story) return;
    const newId = generateStoryId();
    const grid = computeGridLayout(story);
    let col = colOverride;
    let row = rowOverride;
    if (col === undefined || row === undefined) {
      const selPos = selectedPageId ? grid.positions[selectedPageId] : undefined;
      const tryCoords: Array<[number, number]> = selPos
        ? [
            [selPos.col + 1, selPos.row],
            [selPos.col, selPos.row + 1],
            [selPos.col - 1, selPos.row],
            [selPos.col, selPos.row - 1],
          ]
        : [];
      const free = tryCoords.find(
        ([c, r]) => c >= 0 && r >= 0 && !grid.cellToPageId[`${c},${r}`],
      );
      if (free) {
        [col, row] = free;
      } else {
        col = grid.cols;
        row = 0;
      }
    }
    const newPage: StoryPage = {
      id: newId,
      title: `Sala ${story.pages.length + 1}`,
      text: '',
      picture: null,
      isEnding: false,
      choices: [],
      gridPos: { col, row },
      position: { x: col * 280 + 80, y: row * 140 + 80 },
    };
    setStory({ ...story, pages: [...story.pages, newPage] });
    setSelectedPageId(newId);
  };

  const handleToggleChallenge = (pageId: string, enabled: boolean) => {
    if (!enabled) {
      updatePage(pageId, { challenge: null });
      return;
    }
    const defaultTpl = CHALLENGE_TEMPLATES[0];
    updatePage(pageId, {
      challenge: instantiateChallengeTemplate(defaultTpl, generateStoryId()),
      isTrap: false,
    });
  };

  const handleUpdateChallenge = (
    pageId: string,
    patch: Partial<AptitudeChallenge>,
  ) => {
    if (!story) return;
    const page = story.pages.find((p) => p.id === pageId);
    if (!page?.challenge) return;
    updatePage(pageId, { challenge: { ...page.challenge, ...patch } });
  };

  const handleDeletePage = (pageId: string) => {
    if (!story || story.pages.length <= 1) return;
    const remaining = story.pages
      .filter((p) => p.id !== pageId)
      .map((p) => ({
        ...p,
        choices: p.choices.map((c) => (c.leadsTo === pageId ? { ...c, leadsTo: '' } : c)),
      }));
    const nextStart = story.firstPageId === pageId ? remaining[0].id : story.firstPageId;
    setStory({ ...story, firstPageId: nextStart, pages: remaining });
    setSelectedPageId(nextStart);
  };

  const handleAddChoice = (pageId: string) => {
    if (!story) return;
    const page = story.pages.find((p) => p.id === pageId);
    if (!page) return;
    const otherPage = story.pages.find((p) => p.id !== pageId);
    const choice: StoryChoice = {
      id: generateStoryId(),
      text: `Opción ${page.choices.length + 1}`,
      leadsTo: otherPage?.id ?? '',
    };
    updatePage(pageId, { choices: [...page.choices, choice], isEnding: false });
  };

  const handleUpdateChoice = (
    pageId: string,
    choiceId: string,
    patch: Partial<StoryChoice>,
  ) => {
    if (!story) return;
    const page = story.pages.find((p) => p.id === pageId);
    if (!page) return;
    updatePage(pageId, {
      choices: page.choices.map((c) => (c.id === choiceId ? { ...c, ...patch } : c)),
    });
  };

  const handleDeleteChoice = (pageId: string, choiceId: string) => {
    if (!story) return;
    const page = story.pages.find((p) => p.id === pageId);
    if (!page) return;
    updatePage(pageId, {
      choices: page.choices.filter((c) => c.id !== choiceId),
    });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedPage) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      updatePage(selectedPage.id, { picture: { dataUrl }, hasPicture: true });
      setNotice({ tone: 'success', text: 'Imagen añadida a la sala.' });
    } catch {
      setNotice({ tone: 'error', text: 'No se pudo procesar la imagen.' });
    }
  };

  // Hidden file input used everywhere
  const fileInputEl = (
    <input
      ref={fileInputRef}
      type="file"
      accept=".json,application/json"
      onChange={handleLoadFile}
      className="hidden"
    />
  );

  // Empty state (no hardcoded story loaded)
  if (!story) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
        {fileInputEl}
        <header className="bg-white border-b border-[#E2E8F0] px-4 md:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[40px] px-3 inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              Menú
            </button>
            <h1 className="text-base font-bold text-[#0F172A] whitespace-nowrap">
              Creador de Historias
            </h1>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-[#64748B] whitespace-nowrap">
              Compatible con archivos .json (Adventure Builder v1)
            </span>
            <ProjectorToggleButton compactLabel />
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-xl bg-white border border-[#E2E8F0] rounded-2xl p-8 md:p-10 shadow-sm text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center mb-5">
              <FolderOpen className="w-7 h-7" />
            </div>
            <h2 className="text-2xl font-bold text-[#0F172A] tracking-tight">
              Prepara tu historia de rol
            </h2>
            <p className="text-sm text-[#475569] mt-2.5 leading-relaxed">
              Esta herramienta no trae ninguna aventura predefinida. Carga un archivo{' '}
              <span className="font-mono text-[#0F172A]">.json</span> existente para
              modificar sus salas y caminos, o crea una historia nueva desde cero.
            </p>

            {notice && (
              <div
                className={`mt-5 p-3 rounded-xl text-sm border ${
                  notice.tone === 'error'
                    ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                    : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
                }`}
              >
                {notice.text}
              </div>
            )}

            {savedDraftInfo && (
              <div
                data-testid="editor-draft-banner"
                className="mt-5 p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#92400E]">
                    Borrador autoguardado encontrado
                  </div>
                  <div className="text-xs text-[#78350F] mt-0.5 break-words">
                    «{savedDraftInfo.snapshot.title}» · {savedDraftInfo.snapshot.pageCount} salas
                  </div>
                  <div className="text-[11px] text-[#92400E]/80 mt-0.5">
                    Guardado el{' '}
                    {new Date(savedDraftInfo.snapshot.savedAt).toLocaleString('es-ES', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setStory(savedDraftInfo.story);
                      setSelectedPageId(savedDraftInfo.story.firstPageId);
                      setLastSavedAt(savedDraftInfo.snapshot.savedAt);
                      setViewMode('map');
                      setNotice({
                        tone: 'success',
                        text: `Borrador "${savedDraftInfo.snapshot.title}" recuperado.`,
                      });
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Recuperar borrador
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearEditorDraft();
                      setSavedDraftInfo(null);
                      setLastSavedAt(null);
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg border border-[#FCD34D] bg-white hover:bg-[#FEF3C7] text-xs font-medium text-[#92400E] cursor-pointer whitespace-nowrap"
                  >
                    Descartar
                  </button>
                </div>
              </div>
            )}

            <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 bg-[#B45309] hover:bg-[#92400E] text-white font-semibold py-2.5 px-5 rounded-xl cursor-pointer text-sm transition-colors"
              >
                <FolderOpen className="w-4 h-4" />
                Cargar historia (.json)
              </button>
              <button
                type="button"
                onClick={handleCreateNew}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 bg-white hover:bg-[#F8FAFC] text-[#0F172A] font-semibold py-2.5 px-5 rounded-xl border border-[#CBD5E1] cursor-pointer text-sm transition-colors"
              >
                <FilePlus2 className="w-4 h-4" />
                Crear nueva historia
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="h-screen bg-[#F8FAFC] flex flex-col overflow-hidden print:h-auto print:overflow-visible">
      {fileInputEl}
      <input
        ref={imgInputRef}
        type="file"
        accept="image/*"
        onChange={handleImageUpload}
        className="hidden"
      />

      {/* Top Editor Bar */}
      <header className="bg-white border-b border-[#E2E8F0] px-4 h-16 shrink-0 flex items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[38px] px-2.5 inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Menú</span>
          </button>
          <input
            type="text"
            aria-label="Título de la historia"
            value={story.title}
            onChange={(e) => updateStory({ title: e.target.value })}
            className="text-sm md:text-base font-bold text-[#0F172A] bg-transparent border border-transparent hover:border-[#CBD5E1] focus:border-[#B45309] rounded-lg px-2 py-1 min-w-[140px] max-w-[340px] truncate focus:outline-none"
          />
          <span className="hidden lg:inline text-xs text-[#64748B] whitespace-nowrap">
            {story.pages.length} salas
          </span>
          {lastSavedAt && (
            <span
              data-testid="editor-draft-status"
              className="hidden xl:inline-flex items-center gap-1 text-[11px] font-medium text-[#059669] whitespace-nowrap"
            >
              · Borrador guardado{' '}
              {new Date(lastSavedAt).toLocaleTimeString('es-ES', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <ProjectorToggleButton />
          <div className="hidden md:flex items-center bg-[#F1F5F9] p-1 rounded-lg mr-1">
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                viewMode === 'map'
                  ? 'bg-white text-[#0F172A] shadow-sm'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Mapa
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                viewMode === 'list'
                  ? 'bg-white text-[#0F172A] shadow-sm'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Salas
            </button>
            <button
              type="button"
              onClick={() => setViewMode('print')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                viewMode === 'print'
                  ? 'bg-white text-[#0F172A] shadow-sm'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              <Printer className="w-3.5 h-3.5" />
              PDF
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowIssues((v) => !v)}
            className={`min-h-[38px] px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap ${
              errorCount > 0
                ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                : issues.length > 0
                  ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                  : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
            }`}
          >
            {issues.length > 0 ? (
              <AlertTriangle className="w-3.5 h-3.5" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">
              {issues.length === 0 ? 'Válida' : `${issues.length} aviso${issues.length === 1 ? '' : 's'}`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[38px] px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] text-[#334155] cursor-pointer whitespace-nowrap"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Abrir</span>
          </button>

          <button
            type="button"
            onClick={handleSaveJson}
            className="min-h-[38px] px-3.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold bg-[#B45309] hover:bg-[#92400E] text-white cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Guardar .json
          </button>
        </div>
      </header>

      {/* Notice Banner */}
      {notice && (
        <div
          className={`px-4 py-2 text-xs flex items-center justify-between border-b print:hidden ${
            notice.tone === 'error'
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
              : notice.tone === 'success'
                ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
                : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E40AF]'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="underline font-medium cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Validation Drawer */}
      {showIssues && (
        <div className="bg-white border-b border-[#E2E8F0] px-4 py-3 max-h-48 overflow-y-auto print:hidden">
          {issues.length === 0 ? (
            <p className="text-xs text-[#166534] font-medium">
              La historia no tiene errores ni enlaces rotos.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {issues.map((issue, idx) => (
                <li key={idx} className="text-xs flex items-center justify-between gap-3">
                  <span
                    className={
                      issue.severity === 'error' ? 'text-[#B91C1C]' : 'text-[#92400E]'
                    }
                  >
                    {issue.severity === 'error' ? 'Error: ' : 'Aviso: '}
                    {issue.message}
                  </span>
                  {issue.pageId && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPageId(issue.pageId!);
                        setShowIssues(false);
                      }}
                      className="text-[#B45309] hover:underline font-medium shrink-0 cursor-pointer"
                    >
                      Ir a sala
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Print / PDF View */}
      {viewMode === 'print' ? (
        <div className="flex-1 overflow-y-auto bg-[#F8FAFC] p-6 print:p-0 print:bg-white">
          <div className="max-w-3xl mx-auto">
            <div className="flex items-center justify-between mb-6 print:hidden">
              <p className="text-sm text-[#475569]">
                Vista previa lista para imprimir o guardar como PDF desde el navegador.
              </p>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[40px] px-4 inline-flex items-center gap-2 bg-[#0F172A] hover:bg-[#1E293B] text-white text-sm font-semibold rounded-xl cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Imprimir / Guardar PDF
              </button>
            </div>

            <article className="bg-white border border-[#E2E8F0] rounded-2xl p-8 md:p-12 print:border-0 print:p-4 space-y-10">
              <header className="text-center border-b border-[#E2E8F0] pb-8">
                <h1 className="text-3xl font-bold text-[#0F172A]">{story.title}</h1>
                {story.author && (
                  <p className="text-sm text-[#64748B] mt-2">Por {story.author}</p>
                )}
                <p className="text-xs text-[#94A3B8] mt-3">
                  {story.pages.length} salas numeradas · Historia de rol ramificada
                </p>
              </header>

              {story.pages.map((page, index) => (
                <section
                  key={page.id}
                  className="border-b border-[#E2E8F0] pb-8 last:border-b-0 break-inside-avoid"
                >
                  <div className="text-xs font-mono text-[#64748B] mb-1">
                    Sala {index + 1}
                    {page.id === story.firstPageId ? ' · Inicio' : ''}
                    {page.isEnding ? ' · Final' : ''}
                  </div>
                  {page.title && (
                    <h2 className="text-xl font-bold text-[#0F172A] mb-3">
                      {page.title}
                    </h2>
                  )}
                  {page.picture?.dataUrl && (
                    <img
                      src={page.picture.dataUrl}
                      alt={page.title || `Ilustración de la sala ${index + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full max-h-72 object-cover rounded-xl mb-4"
                    />
                  )}
                  <p className="text-sm text-[#334155] leading-relaxed whitespace-pre-line">
                    {page.text}
                  </p>
                  {!page.isEnding && page.choices.length > 0 && (
                    <ul className="mt-4 space-y-1.5 text-sm text-[#0F172A]">
                      {page.choices.map((ch) => {
                        const targetIdx = story.pages.findIndex((p) => p.id === ch.leadsTo);
                        return (
                          <li key={ch.id} className="font-medium">
                            → {ch.text}:{' '}
                            <span className="text-[#B45309]">
                              {targetIdx >= 0 ? `ir a la Sala ${targetIdx + 1}` : '(sin destino)'}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              ))}
            </article>
          </div>
        </div>
      ) : (
        /* Main Studio Split: Map/List on left, Inspector on right */
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          {/* Left Canvas / Room List */}
          <div className="flex-1 relative min-h-[300px] lg:min-h-0 flex flex-col border-b lg:border-b-0 lg:border-r border-[#E2E8F0]">
            <div className="bg-white border-b border-[#E2E8F0] px-3 py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleAddPage()}
                  className="min-h-[34px] px-3 inline-flex items-center gap-1.5 bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nueva sala
                </button>
                {viewMode === 'map' && (
                  <button
                    type="button"
                    onClick={handleAutoLayout}
                    className="min-h-[34px] px-3 inline-flex items-center gap-1.5 bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] text-[#334155] text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    Auto-ordenar
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs text-[#64748B]">
                <label className="hidden sm:inline-flex items-center gap-1.5">
                  Autor:
                  <input
                    type="text"
                    value={story.author}
                    onChange={(e) => updateStory({ author: e.target.value })}
                    placeholder="Sin autor"
                    className="border border-[#CBD5E1] rounded-md px-2 py-1 text-xs text-[#0F172A] w-32 bg-white"
                  />
                </label>
              </div>
            </div>

            {viewMode === 'map' ? (
              <div className="flex-1 min-h-0">
                <StoryGridMap
                  story={story}
                  selectedPageId={selectedPageId}
                  onSelectPage={setSelectedPageId}
                  editable
                  onAddRoomAt={(col, row) => handleAddPage(col, row)}
                />
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-4 bg-[#F8FAFC]">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {story.pages.map((p, idx) => {
                    const active = p.id === selectedPageId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedPageId(p.id)}
                        className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#FFFBEB] border-[#B45309]'
                            : 'bg-white border-[#E2E8F0] hover:border-[#CBD5E1]'
                        }`}
                      >
                        <div className="text-xs font-mono text-[#64748B] mb-1">
                          Sala {idx + 1}
                          {p.id === story.firstPageId ? ' · Inicio' : ''}
                          {p.isEnding ? ' · Final' : ''}
                        </div>
                        <div className="text-sm font-bold text-[#0F172A] truncate">
                          {getPageDisplayLabel(p, idx)}
                        </div>
                        <div className="text-xs text-[#64748B] mt-1">
                          {p.choices.length} opci{p.choices.length === 1 ? 'ón' : 'ones'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Right Room Inspector */}
          <aside className="w-full lg:w-[420px] xl:w-[460px] shrink-0 bg-white overflow-y-auto p-5 space-y-5">
            {selectedPage ? (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-[#64748B] font-mono">
                      Editando sala #{story.pages.findIndex((p) => p.id === selectedPage.id) + 1}
                    </p>
                    <h2 className="text-base font-bold text-[#0F172A] mt-0.5">
                      Detalles de la sala
                    </h2>
                  </div>
                  <button
                    type="button"
                    disabled={story.pages.length <= 1}
                    onClick={() => handleDeletePage(selectedPage.id)}
                    aria-label="Eliminar esta sala"
                    className="min-h-[34px] px-2.5 inline-flex items-center gap-1 rounded-lg border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-40 text-xs font-medium cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Borrar
                  </button>
                </div>

                {/* Title */}
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">
                    Título de la sala
                  </label>
                  <input
                    type="text"
                    value={selectedPage.title}
                    onChange={(e) => updatePage(selectedPage.id, { title: e.target.value })}
                    placeholder="Ej.: La Puerta de las Runas"
                    className="w-full border border-[#CBD5E1] rounded-lg px-3 py-2 text-sm text-[#0F172A] bg-white"
                  />
                </div>

                {/* Flags row */}
                <div className="flex flex-wrap items-center gap-4 text-xs text-[#334155]">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="firstPage"
                      checked={story.firstPageId === selectedPage.id}
                      onChange={() => updateStory({ firstPageId: selectedPage.id })}
                    />
                    Sala inicial
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedPage.isEnding}
                      onChange={(e) =>
                        updatePage(selectedPage.id, { isEnding: e.target.checked })
                      }
                    />
                    Es un final
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedPage.isTrap)}
                      onChange={(e) =>
                        updatePage(selectedPage.id, { isTrap: e.target.checked })
                      }
                    />
                    Marcar como trampa
                  </label>
                  {selectedPage.isEnding && (
                    <label className="inline-flex items-center gap-1.5">
                      <span className="text-[#475569]">Tipo de final:</span>
                      <select
                        value={selectedPage.endingType ?? 'neutral'}
                        onChange={(e) =>
                          updatePage(selectedPage.id, {
                            endingType: e.target.value as 'good' | 'bad' | 'neutral',
                          })
                        }
                        className="border border-[#CBD5E1] rounded-md px-2 py-1 text-xs bg-white text-[#0F172A]"
                      >
                        <option value="good">Bueno</option>
                        <option value="bad">Malo</option>
                        <option value="neutral">Neutral</option>
                      </select>
                    </label>
                  )}
                </div>

                {/* Optional HP delta */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1">
                      Cambio de vida (opcional)
                    </label>
                    <input
                      type="number"
                      value={selectedPage.hpDelta ?? 0}
                      onChange={(e) =>
                        updatePage(selectedPage.id, {
                          hpDelta: Number.parseInt(e.target.value, 10) || 0,
                        })
                      }
                      className="w-full border border-[#CBD5E1] rounded-lg px-3 py-1.5 text-sm font-mono tabular-nums text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1">
                      Imagen de escena
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => imgInputRef.current?.click()}
                        className="flex-1 min-h-[34px] px-2.5 inline-flex items-center justify-center gap-1.5 bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#CBD5E1] rounded-lg text-xs font-medium text-[#334155] cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        {selectedPage.picture?.dataUrl ? 'Cambiar' : 'Subir'}
                      </button>
                      {selectedPage.picture?.dataUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            updatePage(selectedPage.id, { picture: null, hasPicture: false })
                          }
                          className="min-h-[34px] px-2 border border-[#FECACA] text-[#B91C1C] rounded-lg text-xs cursor-pointer"
                        >
                          Quitar
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {selectedPage.picture?.dataUrl && (
                  <img
                    src={selectedPage.picture.dataUrl}
                    alt={selectedPage.title || 'Vista previa de sala'}
                    referrerPolicy="no-referrer"
                    className="w-full h-36 object-cover rounded-xl border border-[#E2E8F0]"
                  />
                )}

                {/* Narrative text */}
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">
                    Texto / problema que ven los alumnos
                  </label>
                  <textarea
                    rows={5}
                    value={selectedPage.text}
                    onChange={(e) => updatePage(selectedPage.id, { text: e.target.value })}
                    placeholder="Describe la situación, el enigma o las consecuencias de llegar a esta sala..."
                    className="w-full border border-[#CBD5E1] rounded-lg px-3 py-2 text-sm text-[#0F172A] leading-relaxed bg-white"
                  />
                </div>

                {/* Grid Coordinates */}
                <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <label className="text-[11px] font-semibold text-[#334155] space-y-1">
                    <span>Fila en cuadrícula (0 = A)</span>
                    <input
                      type="number"
                      min={0}
                      max={15}
                      value={selectedPage.gridPos?.row ?? 0}
                      onChange={(e) =>
                        updatePage(selectedPage.id, {
                          gridPos: {
                            col: selectedPage.gridPos?.col ?? 0,
                            row: Math.max(0, Number.parseInt(e.target.value, 10) || 0),
                          },
                        })
                      }
                      className="w-full border border-[#CBD5E1] rounded-md px-2 py-1 text-xs font-mono bg-white"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-[#334155] space-y-1">
                    <span>Columna (0 = 1)</span>
                    <input
                      type="number"
                      min={0}
                      max={15}
                      value={selectedPage.gridPos?.col ?? 0}
                      onChange={(e) =>
                        updatePage(selectedPage.id, {
                          gridPos: {
                            col: Math.max(0, Number.parseInt(e.target.value, 10) || 0),
                            row: selectedPage.gridPos?.row ?? 0,
                          },
                        })
                      }
                      className="w-full border border-[#CBD5E1] rounded-md px-2 py-1 text-xs font-mono bg-white"
                    />
                  </label>
                  <div className="col-span-2 text-[10px] text-[#64748B]">
                    Casilla actual: <strong className="font-mono text-[#0F172A]">{getGridCoordinateLabel(selectedPage.gridPos)}</strong>. Los alumnos se mueven normalmente hacia salas adyacentes (Norte, Sur, Este, Oeste).
                  </div>
                </div>

                {/* Aptitude Challenge (Hazard) Editor */}
                <div className="pt-2 border-t border-[#E2E8F0] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-[#0F172A] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedPage.challenge)}
                        onChange={(e) =>
                          handleToggleChallenge(selectedPage.id, e.target.checked)
                        }
                      />
                      Prueba de aptitud (peligro con pregunta)
                    </label>
                  </div>

                  {selectedPage.challenge && (
                    <div className="p-3 rounded-xl border border-[#FDBA74] bg-[#FFF7ED] space-y-3">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-[#9A3412]">
                          Cargar desde plantilla de asignatura
                        </label>
                        <select
                          aria-label="Aplicar plantilla de prueba de aptitud"
                          defaultValue=""
                          onChange={(e) => {
                            const tpl = CHALLENGE_TEMPLATES.find(
                              (t) => t.templateId === e.target.value,
                            );
                            if (tpl) {
                              updatePage(selectedPage.id, {
                                challenge: instantiateChallengeTemplate(tpl, generateStoryId()),
                              });
                              setNotice({
                                tone: 'info',
                                text: `Plantilla "${tpl.title}" (${tpl.subject}) aplicada a esta sala.`,
                              });
                            }
                            e.target.value = '';
                          }}
                          className="w-full border border-[#FDBA74] rounded-lg px-2.5 py-1.5 text-xs bg-white text-[#0F172A]"
                        >
                          <option value="">-- Elegir plantilla por asignatura --</option>
                          {CHALLENGE_TEMPLATES.map((tpl) => (
                            <option key={tpl.templateId} value={tpl.templateId}>
                              [{tpl.subject}] {tpl.title}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-[11px] font-semibold text-[#334155] space-y-1">
                          <span>Asignatura</span>
                          <select
                            value={selectedPage.challenge.subject}
                            onChange={(e) =>
                              handleUpdateChallenge(selectedPage.id, { subject: e.target.value })
                            }
                            className="w-full border border-[#CBD5E1] rounded-md px-2 py-1 text-xs bg-white"
                          >
                            {CHALLENGE_SUBJECTS.map((subj) => (
                              <option key={subj} value={subj}>
                                {subj}
                              </option>
                            ))}
                            <option value="General">General</option>
                          </select>
                        </label>
                        <label className="text-[11px] font-semibold text-[#334155] space-y-1">
                          <span>Título de prueba</span>
                          <input
                            type="text"
                            value={selectedPage.challenge.title}
                            onChange={(e) =>
                              handleUpdateChallenge(selectedPage.id, { title: e.target.value })
                            }
                            className="w-full border border-[#CBD5E1] rounded-md px-2 py-1 text-xs bg-white"
                          />
                        </label>
                      </div>

                      <label className="block text-[11px] font-semibold text-[#334155] space-y-1">
                        <span>Pregunta / reto para el equipo</span>
                        <textarea
                          rows={2}
                          value={selectedPage.challenge.question}
                          onChange={(e) =>
                            handleUpdateChallenge(selectedPage.id, { question: e.target.value })
                          }
                          className="w-full border border-[#CBD5E1] rounded-md px-2 py-1.5 text-xs bg-white"
                        />
                      </label>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-[#334155]">
                            Respuestas (marca la correcta)
                          </span>
                          {selectedPage.challenge.options.length < 5 && (
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateChallenge(selectedPage.id, {
                                  options: [
                                    ...selectedPage.challenge!.options,
                                    `Opción ${selectedPage.challenge!.options.length + 1}`,
                                  ],
                                })
                              }
                              className="text-[11px] font-semibold text-[#9A3412] hover:underline cursor-pointer"
                            >
                              + Añadir
                            </button>
                          )}
                        </div>
                        {selectedPage.challenge.options.map((opt, oi) => (
                          <div key={oi} className="flex items-center gap-1.5">
                            <input
                              type="radio"
                              name={`correct-${selectedPage.id}`}
                              checked={selectedPage.challenge!.correctOptionIndex === oi}
                              onChange={() =>
                                handleUpdateChallenge(selectedPage.id, {
                                  correctOptionIndex: oi,
                                })
                              }
                              aria-label={`Marcar respuesta ${oi + 1} como correcta`}
                            />
                            <input
                              type="text"
                              value={opt}
                              onChange={(e) => {
                                const nextOpts = [...selectedPage.challenge!.options];
                                nextOpts[oi] = e.target.value;
                                handleUpdateChallenge(selectedPage.id, { options: nextOpts });
                              }}
                              className="flex-1 border border-[#CBD5E1] rounded-md px-2 py-1 text-xs bg-white"
                            />
                            {selectedPage.challenge!.options.length > 2 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const nextOpts = selectedPage.challenge!.options.filter(
                                    (_, idx) => idx !== oi,
                                  );
                                  const nextCorrect = Math.min(
                                    nextOpts.length - 1,
                                    selectedPage.challenge!.correctOptionIndex,
                                  );
                                  handleUpdateChallenge(selectedPage.id, {
                                    options: nextOpts,
                                    correctOptionIndex: nextCorrect,
                                  });
                                }}
                                className="p-1 text-[#B91C1C] hover:bg-[#FEF2F2] rounded cursor-pointer"
                                aria-label="Eliminar respuesta"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-[11px] font-semibold text-[#334155] space-y-1">
                          <span>PV al acertar</span>
                          <input
                            type="number"
                            value={selectedPage.challenge.successHpDelta ?? 0}
                            onChange={(e) =>
                              handleUpdateChallenge(selectedPage.id, {
                                successHpDelta: Number.parseInt(e.target.value, 10) || 0,
                              })
                            }
                            className="w-full border border-[#CBD5E1] rounded-md px-2 py-1 text-xs font-mono bg-white"
                          />
                        </label>
                        <label className="text-[11px] font-semibold text-[#334155] space-y-1">
                          <span>PV al fallar (negativo)</span>
                          <input
                            type="number"
                            value={selectedPage.challenge.failureHpDelta}
                            onChange={(e) =>
                              handleUpdateChallenge(selectedPage.id, {
                                failureHpDelta: Number.parseInt(e.target.value, 10) || 0,
                              })
                            }
                            className="w-full border border-[#CBD5E1] rounded-md px-2 py-1 text-xs font-mono bg-white"
                          />
                        </label>
                      </div>

                      <label className="block text-[11px] font-semibold text-[#334155] space-y-1">
                        <span>Mensaje si aciertan</span>
                        <input
                          type="text"
                          value={selectedPage.challenge.onSuccessText}
                          onChange={(e) =>
                            handleUpdateChallenge(selectedPage.id, {
                              onSuccessText: e.target.value,
                            })
                          }
                          className="w-full border border-[#CBD5E1] rounded-md px-2 py-1 text-xs bg-white"
                        />
                      </label>
                      <label className="block text-[11px] font-semibold text-[#334155] space-y-1">
                        <span>Mensaje si fallan</span>
                        <input
                          type="text"
                          value={selectedPage.challenge.onFailureText}
                          onChange={(e) =>
                            handleUpdateChallenge(selectedPage.id, {
                              onFailureText: e.target.value,
                            })
                          }
                          className="w-full border border-[#CBD5E1] rounded-md px-2 py-1 text-xs bg-white"
                        />
                      </label>

                      <div className="grid grid-cols-1 gap-2">
                        <label className="text-[11px] font-semibold text-[#334155] space-y-1">
                          <span>Si fallan, enviar a sala (opcional)</span>
                          <select
                            value={selectedPage.challenge.failureLeadsTo ?? ''}
                            onChange={(e) =>
                              handleUpdateChallenge(selectedPage.id, {
                                failureLeadsTo: e.target.value || undefined,
                              })
                            }
                            className="w-full border border-[#CBD5E1] rounded-md px-2 py-1 text-xs bg-white"
                          >
                            <option value="">— Permanecer en esta sala —</option>
                            {story.pages.map((p, idx) => (
                              <option key={p.id} value={p.id}>
                                {getGridCoordinateLabel(p.gridPos)} · {getPageDisplayLabel(p, idx)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-[11px] font-semibold text-[#334155] space-y-1">
                          <span>Pista para Visión Rúnica (Mago)</span>
                          <input
                            type="text"
                            value={selectedPage.challenge.hint ?? ''}
                            onChange={(e) =>
                              handleUpdateChallenge(selectedPage.id, { hint: e.target.value })
                            }
                            placeholder="Ej.: Divide primero entre 3…"
                            className="w-full border border-[#CBD5E1] rounded-md px-2 py-1 text-xs bg-white"
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </div>

                {/* Choices (optional custom door labels / legacy links) */}
                {!selectedPage.isEnding && (
                  <div className="pt-2 border-t border-[#E2E8F0] space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-[#0F172A]">
                        Opciones y caminos ({selectedPage.choices.length})
                      </h3>
                      <button
                        type="button"
                        onClick={() => handleAddChoice(selectedPage.id)}
                        className="min-h-[32px] px-2.5 inline-flex items-center gap-1 rounded-lg bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#92400E] text-xs font-semibold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Añadir opción
                      </button>
                    </div>

                    {selectedPage.choices.length === 0 ? (
                      <p className="text-xs text-[#64748B]">
                        Añade al menos una opción para conectar esta sala con otra.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {selectedPage.choices.map((ch, ci) => (
                          <div
                            key={ch.id}
                            className="p-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] space-y-2"
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                aria-label={`Texto de la opción ${ci + 1}`}
                                value={ch.text}
                                onChange={(e) =>
                                  handleUpdateChoice(selectedPage.id, ch.id, {
                                    text: e.target.value,
                                  })
                                }
                                placeholder="Texto del botón"
                                className="flex-1 border border-[#CBD5E1] rounded-lg px-2.5 py-1.5 text-xs bg-white text-[#0F172A]"
                              />
                              <button
                                type="button"
                                onClick={() => handleDeleteChoice(selectedPage.id, ch.id)}
                                aria-label={`Borrar opción ${ch.text}`}
                                className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <select
                              aria-label={`Destino de la opción ${ci + 1}`}
                              value={ch.leadsTo}
                              onChange={(e) =>
                                handleUpdateChoice(selectedPage.id, ch.id, {
                                  leadsTo: e.target.value,
                                })
                              }
                              className="w-full border border-[#CBD5E1] rounded-lg px-2.5 py-1.5 text-xs bg-white text-[#0F172A]"
                            >
                              <option value="">-- Seleccionar sala de destino --</option>
                              {story.pages.map((target, tIdx) => (
                                <option key={target.id} value={target.id}>
                                  {tIdx + 1}. {getPageDisplayLabel(target, tIdx)}
                                  {target.isEnding ? ' (Final)' : ''}
                                </option>
                              ))}
                            </select>
                            <div className="flex items-center justify-between gap-2 text-[11px] text-[#475569]">
                              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(ch.isTrap)}
                                  onChange={(e) =>
                                    handleUpdateChoice(selectedPage.id, ch.id, {
                                      isTrap: e.target.checked,
                                    })
                                  }
                                />
                                Opción trampa
                              </label>
                              <label className="inline-flex items-center gap-1">
                                PV:
                                <input
                                  type="number"
                                  value={ch.hpDelta ?? 0}
                                  onChange={(e) =>
                                    handleUpdateChoice(selectedPage.id, ch.id, {
                                      hpDelta: Number.parseInt(e.target.value, 10) || 0,
                                    })
                                  }
                                  className="w-16 border border-[#CBD5E1] rounded px-1.5 py-0.5 font-mono text-xs bg-white"
                                />
                              </label>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm text-[#64748B]">
                Selecciona una sala en el mapa para editar su contenido y salidas.
              </p>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
