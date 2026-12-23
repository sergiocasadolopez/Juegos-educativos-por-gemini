export interface StoryPicture {
  dataUrl: string;
}

export interface StoryChoice {
  id: string;
  text: string;
  leadsTo: string;
  hpDelta?: number;
  classBonus?: 'caballero' | 'mago' | 'sanador' | 'picaro';
  isTrap?: boolean;
  hint?: string;
}

export interface GridPos {
  col: number;
  row: number;
}

export interface AptitudeChallenge {
  id: string;
  title: string;
  subject: string;
  question: string;
  options: string[];
  correctOptionIndex: number;
  onSuccessText: string;
  onFailureText: string;
  successHpDelta?: number;
  failureHpDelta: number;
  successLeadsTo?: string;
  failureLeadsTo?: string;
  hint?: string;
}

export interface StoryPage {
  id: string;
  title: string;
  text: string;
  picture?: StoryPicture | null;
  hasPicture?: boolean;
  isEnding: boolean;
  endingType?: 'good' | 'bad' | 'neutral';
  choices: StoryChoice[];
  position?: { x: number; y: number };
  gridPos?: GridPos;
  challenge?: AptitudeChallenge | null;
  hpDelta?: number;
  isTrap?: boolean;
  teacherNote?: string;
}

export interface StoryData {
  id: string;
  title: string;
  author: string;
  language: string;
  showPageTitles: boolean;
  firstPageId: string;
  pages: StoryPage[];
}

export interface StoryFile {
  format: 'adventure-builder-story';
  version: number;
  story: StoryData;
}

export interface StoryIssue {
  severity: 'error' | 'warning';
  pageId?: string;
  choiceId?: string;
  message: string;
}

export interface StoryGraphAnalysis {
  pageMap: Map<string, StoryPage>;
  reachablePageIds: Set<string>;
  deadEndPageIds: Set<string>;
  trapPageIds: Set<string>;
  distanceFromStart: Map<string, number>;
  distanceToEnding: Map<string, number>;
  backEdges: Array<{ fromPageId: string; choiceId: string; toPageId: string }>;
  endingPageIds: string[];
}

export function generateStoryId(length = 18): string {
  const chars = '0123456789abcdefghijklmnopqrstuvwxyz';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function createEmptyStory(
  title = 'Nueva Aventura',
  author = '',
): StoryData {
  const firstId = generateStoryId();
  return {
    id: generateStoryId(),
    title: title.trim() || 'Nueva Aventura',
    author: author.trim(),
    language: 'es',
    showPageTitles: true,
    firstPageId: firstId,
    pages: [
      {
        id: firstId,
        title: 'Inicio de la aventura',
        text: 'Describe aquí la primera sala o escena que encontrarán los equipos.',
        picture: null,
        isEnding: false,
        choices: [],
        position: { x: 80, y: 220 },
        gridPos: { col: 0, row: 1 },
      },
    ],
  };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function sanitizeString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function sanitizeClassBonus(
  v: unknown,
): 'caballero' | 'mago' | 'sanador' | 'picaro' | undefined {
  if (v === 'caballero' || v === 'mago' || v === 'sanador' || v === 'picaro') {
    return v;
  }
  return undefined;
}

function normalizePage(raw: unknown, index: number): StoryPage {
  if (!isPlainObject(raw)) {
    throw new Error(`La sala #${index + 1} no tiene un formato válido.`);
  }
  const id = sanitizeString(raw.id).trim();
  if (!id) {
    throw new Error(`La sala #${index + 1} carece de identificador ("id").`);
  }

  let picture: StoryPicture | null = null;
  if (isPlainObject(raw.picture) && typeof raw.picture.dataUrl === 'string') {
    const trimmed = raw.picture.dataUrl.trim();
    if (
      trimmed.startsWith('data:image/') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('/')
    ) {
      picture = { dataUrl: trimmed };
    }
  }

  const rawChoices = Array.isArray(raw.choices) ? raw.choices : [];
  const choices: StoryChoice[] = rawChoices
    .filter((c): c is Record<string, unknown> => isPlainObject(c))
    .map((c, ci) => {
      const choice: StoryChoice = {
        id: sanitizeString(c.id).trim() || `${id}_c${ci + 1}`,
        text: sanitizeString(c.text, `Opción ${ci + 1}`),
        leadsTo: sanitizeString(c.leadsTo).trim(),
      };
      if (typeof c.hpDelta === 'number' && Number.isFinite(c.hpDelta)) {
        choice.hpDelta = Math.trunc(c.hpDelta);
      }
      const bonus = sanitizeClassBonus(c.classBonus);
      if (bonus) choice.classBonus = bonus;
      if (typeof c.isTrap === 'boolean') choice.isTrap = c.isTrap;
      if (typeof c.hint === 'string' && c.hint.trim()) {
        choice.hint = c.hint.trim();
      }
      return choice;
    });

  let position: { x: number; y: number } | undefined;
  if (
    isPlainObject(raw.position) &&
    typeof raw.position.x === 'number' &&
    typeof raw.position.y === 'number' &&
    Number.isFinite(raw.position.x) &&
    Number.isFinite(raw.position.y)
  ) {
    position = { x: raw.position.x, y: raw.position.y };
  }

  const page: StoryPage = {
    id,
    title: sanitizeString(raw.title),
    text: sanitizeString(raw.text),
    picture,
    hasPicture: Boolean(picture?.dataUrl) || raw.hasPicture === true,
    isEnding: Boolean(raw.isEnding),
    choices,
    ...(position ? { position } : {}),
  };

  if (raw.endingType === 'good' || raw.endingType === 'bad' || raw.endingType === 'neutral') {
    page.endingType = raw.endingType;
  }
  if (
    isPlainObject(raw.gridPos) &&
    typeof raw.gridPos.col === 'number' &&
    typeof raw.gridPos.row === 'number' &&
    Number.isFinite(raw.gridPos.col) &&
    Number.isFinite(raw.gridPos.row)
  ) {
    page.gridPos = {
      col: Math.max(0, Math.trunc(raw.gridPos.col)),
      row: Math.max(0, Math.trunc(raw.gridPos.row)),
    };
  }
  if (isPlainObject(raw.challenge)) {
    const rawOpts = Array.isArray(raw.challenge.options)
      ? raw.challenge.options.filter((o): o is string => typeof o === 'string')
      : [];
    const options = rawOpts.length >= 2 ? rawOpts.slice(0, 6) : ['Opción A', 'Opción B'];
    const rawIdx =
      typeof raw.challenge.correctOptionIndex === 'number' &&
      Number.isFinite(raw.challenge.correctOptionIndex)
        ? Math.trunc(raw.challenge.correctOptionIndex)
        : 0;
    const correctOptionIndex = Math.max(0, Math.min(options.length - 1, rawIdx));
    const failureHpDelta =
      typeof raw.challenge.failureHpDelta === 'number' &&
      Number.isFinite(raw.challenge.failureHpDelta)
        ? Math.trunc(raw.challenge.failureHpDelta)
        : -25;
    const challenge: AptitudeChallenge = {
      id: sanitizeString(raw.challenge.id).trim() || `${id}_chal`,
      title: sanitizeString(raw.challenge.title, 'Prueba de aptitud'),
      subject: sanitizeString(raw.challenge.subject, 'General'),
      question: sanitizeString(raw.challenge.question),
      options,
      correctOptionIndex,
      onSuccessText: sanitizeString(
        raw.challenge.onSuccessText,
        '¡Respuesta correcta! Podéis continuar.',
      ),
      onFailureText: sanitizeString(
        raw.challenge.onFailureText,
        'Respuesta incorrecta. Sufrís penalización.',
      ),
      failureHpDelta,
    };
    if (
      typeof raw.challenge.successHpDelta === 'number' &&
      Number.isFinite(raw.challenge.successHpDelta)
    ) {
      challenge.successHpDelta = Math.trunc(raw.challenge.successHpDelta);
    }
    if (typeof raw.challenge.successLeadsTo === 'string' && raw.challenge.successLeadsTo.trim()) {
      challenge.successLeadsTo = raw.challenge.successLeadsTo.trim();
    }
    if (typeof raw.challenge.failureLeadsTo === 'string' && raw.challenge.failureLeadsTo.trim()) {
      challenge.failureLeadsTo = raw.challenge.failureLeadsTo.trim();
    }
    if (typeof raw.challenge.hint === 'string' && raw.challenge.hint.trim()) {
      challenge.hint = raw.challenge.hint.trim();
    }
    page.challenge = challenge;
  }
  if (typeof raw.hpDelta === 'number' && Number.isFinite(raw.hpDelta)) {
    page.hpDelta = Math.trunc(raw.hpDelta);
  }
  if (typeof raw.isTrap === 'boolean') {
    page.isTrap = raw.isTrap;
  }
  if (typeof raw.teacherNote === 'string' && raw.teacherNote.trim()) {
    page.teacherNote = raw.teacherNote.trim();
  }

  return page;
}

export function parseStoryFile(rawInput: string | unknown): StoryFile {
  let parsed: unknown = rawInput;
  if (typeof rawInput === 'string') {
    try {
      parsed = JSON.parse(rawInput);
    } catch {
      throw new Error(
        'El archivo no es un JSON válido. Comprueba que sea una historia exportada en formato .json.',
      );
    }
  }

  if (!isPlainObject(parsed)) {
    throw new Error('La estructura del archivo de historia no es válida.');
  }

  const rawStory = isPlainObject(parsed.story) ? parsed.story : parsed;
  if (!Array.isArray(rawStory.pages) || rawStory.pages.length === 0) {
    throw new Error(
      'La historia no contiene ninguna sala o página ("pages").',
    );
  }

  const pages = rawStory.pages.map((p, i) => normalizePage(p, i));
  const ids = new Set<string>();
  for (const p of pages) {
    if (ids.has(p.id)) {
      throw new Error(`Existen dos salas con el mismo identificador: "${p.id}".`);
    }
    ids.add(p.id);
  }

  const rawFirstId = sanitizeString(rawStory.firstPageId).trim();
  const firstPageId = rawFirstId && ids.has(rawFirstId) ? rawFirstId : pages[0].id;

  return {
    format: 'adventure-builder-story',
    version:
      typeof parsed.version === 'number' && Number.isFinite(parsed.version)
        ? parsed.version
        : 1,
    story: {
      id: sanitizeString(rawStory.id).trim() || generateStoryId(),
      title: sanitizeString(rawStory.title).trim() || 'Historia sin título',
      author: sanitizeString(rawStory.author).trim(),
      language: sanitizeString(rawStory.language).trim() || 'es',
      showPageTitles:
        typeof rawStory.showPageTitles === 'boolean'
          ? rawStory.showPageTitles
          : true,
      firstPageId,
      pages,
    },
  };
}

export function serializeStoryFile(story: StoryData): string {
  const payload: StoryFile = {
    format: 'adventure-builder-story',
    version: 1,
    story: {
      id: story.id,
      title: story.title,
      author: story.author,
      language: story.language || 'es',
      showPageTitles: story.showPageTitles,
      firstPageId: story.firstPageId,
      pages: story.pages.map((p) => {
        const clean: Record<string, unknown> = {
          id: p.id,
          title: p.title,
          text: p.text,
          ...(p.picture?.dataUrl ? { picture: { dataUrl: p.picture.dataUrl } } : {}),
          isEnding: Boolean(p.isEnding),
          ...(p.isEnding && p.endingType ? { endingType: p.endingType } : {}),
          choices: p.choices.map((c) => ({
            id: c.id,
            text: c.text,
            leadsTo: c.leadsTo,
            ...(typeof c.hpDelta === 'number' && c.hpDelta !== 0
              ? { hpDelta: c.hpDelta }
              : {}),
            ...(c.classBonus ? { classBonus: c.classBonus } : {}),
            ...(c.isTrap ? { isTrap: true } : {}),
            ...(c.hint ? { hint: c.hint } : {}),
          })),
          ...(p.position ? { position: { x: Math.round(p.position.x), y: Math.round(p.position.y) } } : {}),
          ...(p.gridPos ? { gridPos: { col: Math.trunc(p.gridPos.col), row: Math.trunc(p.gridPos.row) } } : {}),
          ...(p.challenge ? { challenge: p.challenge } : {}),
          ...(typeof p.hpDelta === 'number' && p.hpDelta !== 0 ? { hpDelta: p.hpDelta } : {}),
          ...(p.isTrap ? { isTrap: true } : {}),
          ...(p.teacherNote ? { teacherNote: p.teacherNote } : {}),
        };
        return clean as unknown as StoryPage;
      }),
    },
  };
  return JSON.stringify(payload, null, 2);
}

export function stripImagesFromStory(story: StoryData): StoryData {
  return {
    ...story,
    pages: story.pages.map((p) => ({
      ...p,
      picture: null,
      hasPicture: Boolean(p.picture?.dataUrl || p.hasPicture),
    })),
  };
}

export function inferEndingType(
  page: StoryPage | undefined,
): 'good' | 'bad' | 'neutral' {
  if (!page || !page.isEnding) return 'neutral';
  if (page.endingType) return page.endingType;
  const haystack = `${page.title} ${page.text}`.toLowerCase();
  const badHits = [
    'equivocad',
    'maldic',
    'atrapad',
    'derrot',
    'fracas',
    'perec',
    'sótano',
    'eterna oscuridad',
    'noche eterna',
    'colaps',
    'sellánd',
    'grieta',
    'conden',
    'perdido',
    'desesperación',
  ].some((kw) => haystack.includes(kw));
  const goodHits = [
    'victoria',
    'reclam',
    'tesoro',
    'logr',
    'éxito',
    'sabio',
    'triunf',
    'restaur',
    'salv',
    'alba',
    'guardianes',
    'enhorabuena',
    'plata',
  ].some((kw) => haystack.includes(kw));
  if (goodHits && !badHits) return 'good';
  if (badHits && !goodHits) return 'bad';
  return 'neutral';
}

export function getPageDisplayLabel(
  page: StoryPage | undefined,
  indexFallback?: number,
): string {
  if (!page) return 'Sala desconocida';
  if (page.title && page.title.trim()) return page.title.trim();
  if (page.isEnding) {
    const t = page.text.toLowerCase();
    if (
      t.includes('victoria') ||
      t.includes('reclam') ||
      t.includes('tesoro') ||
      t.includes('logr') ||
      t.includes('éxito') ||
      t.includes('sabio') ||
      t.includes('triunf')
    ) {
      return 'Final';
    }
    return 'Desenlace';
  }
  const snippet = page.text.trim().replace(/\s+/g, ' ');
  if (snippet.length > 0) {
    return snippet.length > 34 ? `${snippet.slice(0, 32)}…` : snippet;
  }
  return typeof indexFallback === 'number' ? `Sala ${indexFallback + 1}` : 'Sala sin título';
}

const TRAP_KEYWORDS = [
  'trampa',
  'dardos',
  'derrumba',
  'caéis',
  'caen',
  'malherid',
  'reiniciar',
  'equivocad',
  'destello carmesí',
  'inflige daño',
  'fallaron',
];

export function analyzeStoryGraph(story: StoryData): StoryGraphAnalysis {
  const pageMap = new Map<string, StoryPage>();
  for (const p of story.pages) pageMap.set(p.id, p);

  const reachablePageIds = new Set<string>();
  const distanceFromStart = new Map<string, number>();

  if (pageMap.has(story.firstPageId)) {
    const queue: string[] = [story.firstPageId];
    reachablePageIds.add(story.firstPageId);
    distanceFromStart.set(story.firstPageId, 0);

    while (queue.length > 0) {
      const currId = queue.shift()!;
      const currDist = distanceFromStart.get(currId) ?? 0;
      const page = pageMap.get(currId);
      if (!page || page.isEnding) continue;
      for (const ch of page.choices) {
        if (ch.leadsTo && pageMap.has(ch.leadsTo) && !reachablePageIds.has(ch.leadsTo)) {
          reachablePageIds.add(ch.leadsTo);
          distanceFromStart.set(ch.leadsTo, currDist + 1);
          queue.push(ch.leadsTo);
        }
      }
    }
  }

  // Reverse BFS for shortest distance to any ending
  const endingPageIds = story.pages.filter((p) => p.isEnding).map((p) => p.id);
  const reverseAdj = new Map<string, string[]>();
  for (const p of story.pages) {
    if (p.isEnding) continue;
    for (const ch of p.choices) {
      if (!ch.leadsTo || !pageMap.has(ch.leadsTo)) continue;
      const list = reverseAdj.get(ch.leadsTo) ?? [];
      list.push(p.id);
      reverseAdj.set(ch.leadsTo, list);
    }
  }

  const distanceToEnding = new Map<string, number>();
  const revQueue: string[] = [];
  for (const eid of endingPageIds) {
    distanceToEnding.set(eid, 0);
    revQueue.push(eid);
  }
  while (revQueue.length > 0) {
    const curr = revQueue.shift()!;
    const dist = distanceToEnding.get(curr)!;
    for (const prev of reverseAdj.get(curr) ?? []) {
      if (!distanceToEnding.has(prev)) {
        distanceToEnding.set(prev, dist + 1);
        revQueue.push(prev);
      }
    }
  }

  const deadEndPageIds = new Set<string>();
  const trapPageIds = new Set<string>();
  const backEdges: Array<{ fromPageId: string; choiceId: string; toPageId: string }> = [];

  for (const p of story.pages) {
    if (!p.isEnding) {
      const validChoices = p.choices.filter((c) => c.leadsTo && pageMap.has(c.leadsTo));
      if (validChoices.length === 0) deadEndPageIds.add(p.id);
    }

    const fromDist = distanceFromStart.get(p.id);
    for (const ch of p.choices) {
      const toDist = distanceFromStart.get(ch.leadsTo);
      if (
        fromDist !== undefined &&
        toDist !== undefined &&
        toDist <= fromDist &&
        ch.leadsTo !== p.id
      ) {
        backEdges.push({ fromPageId: p.id, choiceId: ch.id, toPageId: ch.leadsTo });
        trapPageIds.add(p.id);
      } else if (ch.leadsTo === p.id) {
        backEdges.push({ fromPageId: p.id, choiceId: ch.id, toPageId: ch.leadsTo });
      }
    }

    if (p.challenge || p.isTrap || (typeof p.hpDelta === 'number' && p.hpDelta < 0)) {
      trapPageIds.add(p.id);
    } else if (!p.isEnding) {
      const haystack = `${p.title} ${p.text}`.toLowerCase();
      if (TRAP_KEYWORDS.some((kw) => haystack.includes(kw))) {
        trapPageIds.add(p.id);
      }
    }
  }

  return {
    pageMap,
    reachablePageIds,
    deadEndPageIds,
    trapPageIds,
    distanceFromStart,
    distanceToEnding,
    backEdges,
    endingPageIds,
  };
}

export function validateStory(story: StoryData): StoryIssue[] {
  const issues: StoryIssue[] = [];
  if (story.pages.length === 0) {
    issues.push({ severity: 'error', message: 'La historia no tiene ninguna sala.' });
    return issues;
  }

  const graph = analyzeStoryGraph(story);
  if (!graph.pageMap.has(story.firstPageId)) {
    issues.push({
      severity: 'error',
      message: 'La sala inicial no existe en la historia.',
    });
  }

  for (const p of story.pages) {
    if (!graph.reachablePageIds.has(p.id)) {
      issues.push({
        severity: 'warning',
        pageId: p.id,
        message: `La sala "${getPageDisplayLabel(p)}" no es alcanzable desde el inicio.`,
      });
    }

    if (!p.isEnding) {
      if (p.choices.length === 0) {
        issues.push({
          severity: 'warning',
          pageId: p.id,
          message: `La sala "${getPageDisplayLabel(p)}" no tiene opciones ni está marcada como final.`,
        });
      }
      for (const ch of p.choices) {
        if (!ch.leadsTo || !graph.pageMap.has(ch.leadsTo)) {
          issues.push({
            severity: 'error',
            pageId: p.id,
            choiceId: ch.id,
            message: `La opción "${ch.text || '(sin texto)'}" en "${getPageDisplayLabel(p)}" apunta a una sala inexistente.`,
          });
        }
      }
    }
  }

  if (graph.endingPageIds.length === 0) {
    issues.push({
      severity: 'warning',
      message: 'La historia no tiene ninguna sala marcada como final.',
    });
  }

  // Validate aptitude challenges and grid overlaps
  const usedCells = new Map<string, string>();
  for (const p of story.pages) {
    if (p.gridPos) {
      const key = `${p.gridPos.col},${p.gridPos.row}`;
      const existing = usedCells.get(key);
      if (existing) {
        issues.push({
          severity: 'warning',
          pageId: p.id,
          message: `Las salas "${getPageDisplayLabel(p)}" y "${existing}" comparten la misma casilla (${p.gridPos.row + 1}, ${p.gridPos.col + 1}).`,
        });
      } else {
        usedCells.set(key, getPageDisplayLabel(p));
      }
    }
    if (p.challenge) {
      if (!p.challenge.question.trim()) {
        issues.push({
          severity: 'error',
          pageId: p.id,
          message: `La prueba de aptitud de "${getPageDisplayLabel(p)}" no tiene pregunta.`,
        });
      }
      if (p.challenge.options.length < 2) {
        issues.push({
          severity: 'error',
          pageId: p.id,
          message: `La prueba de aptitud de "${getPageDisplayLabel(p)}" necesita al menos 2 respuestas.`,
        });
      }
      if (
        p.challenge.correctOptionIndex < 0 ||
        p.challenge.correctOptionIndex >= p.challenge.options.length
      ) {
        issues.push({
          severity: 'error',
          pageId: p.id,
          message: `La prueba de aptitud de "${getPageDisplayLabel(p)}" no tiene una respuesta correcta válida.`,
        });
      }
      if (p.challenge.failureLeadsTo && !graph.pageMap.has(p.challenge.failureLeadsTo)) {
        issues.push({
          severity: 'error',
          pageId: p.id,
          message: `El destino de fallo de la prueba en "${getPageDisplayLabel(p)}" apunta a una sala inexistente.`,
        });
      }
      if (p.challenge.successLeadsTo && !graph.pageMap.has(p.challenge.successLeadsTo)) {
        issues.push({
          severity: 'error',
          pageId: p.id,
          message: `El destino de acierto de la prueba en "${getPageDisplayLabel(p)}" apunta a una sala inexistente.`,
        });
      }
    }
  }

  return issues;
}

export type CardinalDirection = 'Norte' | 'Sur' | 'Este' | 'Oeste';

export function getCardinalDirection(
  from: GridPos,
  to: GridPos,
): CardinalDirection | null {
  const dc = to.col - from.col;
  const dr = to.row - from.row;
  if (Math.abs(dc) + Math.abs(dr) !== 1) return null;
  if (dc === 1) return 'Este';
  if (dc === -1) return 'Oeste';
  if (dr === -1) return 'Norte';
  return 'Sur';
}

export interface NormalizedGridLayout {
  positions: Record<string, GridPos>;
  cols: number;
  rows: number;
  cellToPageId: Record<string, string>;
  hasExplicitGrid: boolean;
}

export function computeGridLayout(story: StoryData): NormalizedGridLayout {
  const allHaveGrid =
    story.pages.length > 0 &&
    story.pages.every(
      (p) =>
        p.gridPos &&
        Number.isFinite(p.gridPos.col) &&
        Number.isFinite(p.gridPos.row),
    );

  const positions: Record<string, GridPos> = {};
  const cellToPageId: Record<string, string> = {};

  if (allHaveGrid) {
    let minCol = Infinity;
    let minRow = Infinity;
    for (const p of story.pages) {
      minCol = Math.min(minCol, p.gridPos!.col);
      minRow = Math.min(minRow, p.gridPos!.row);
    }
    let maxCol = 0;
    let maxRow = 0;
    for (const p of story.pages) {
      const col = Math.trunc(p.gridPos!.col - minCol);
      const row = Math.trunc(p.gridPos!.row - minRow);
      positions[p.id] = { col, row };
      cellToPageId[`${col},${row}`] = p.id;
      maxCol = Math.max(maxCol, col);
      maxRow = Math.max(maxRow, row);
    }
    return {
      positions,
      cols: maxCol + 1,
      rows: maxRow + 1,
      cellToPageId,
      hasExplicitGrid: true,
    };
  }

  // Fallback for legacy stories without gridPos: pack cleanly onto an orthogonal grid by BFS depth
  const graph = analyzeStoryGraph(story);
  const layers = new Map<number, string[]>();
  let maxDepth = 0;
  for (const p of story.pages) {
    const d = graph.distanceFromStart.get(p.id);
    const layer = d !== undefined ? d : 0;
    maxDepth = Math.max(maxDepth, layer);
    const arr = layers.get(layer) ?? [];
    arr.push(p.id);
    layers.set(layer, arr);
  }
  const unreachable = story.pages.filter((p) => !graph.reachablePageIds.has(p.id));
  if (unreachable.length > 0) {
    layers.set(maxDepth + 1, unreachable.map((p) => p.id));
  }

  // For readability on very wide legacy graphs, wrap rows per layer gently
  const maxPerCol = 5;
  let nextCol = 0;
  let maxRow = 0;
  for (const [, ids] of Array.from(layers.entries()).sort((a, b) => a[0] - b[0])) {
    ids.forEach((id, idx) => {
      const col = nextCol + Math.floor(idx / maxPerCol);
      const row = idx % maxPerCol;
      positions[id] = { col, row };
      cellToPageId[`${col},${row}`] = id;
      maxRow = Math.max(maxRow, row);
    });
    nextCol += Math.max(1, Math.ceil(ids.length / maxPerCol));
  }

  return {
    positions,
    cols: Math.max(1, nextCol),
    rows: maxRow + 1,
    cellToPageId,
    hasExplicitGrid: false,
  };
}

export function getGridCoordinateLabel(pos: GridPos | undefined): string {
  if (!pos) return '—';
  const rowLetter = String.fromCharCode(65 + (pos.row % 26));
  const rowPrefix = pos.row >= 26 ? `${Math.floor(pos.row / 26)}` : '';
  return `${rowPrefix}${rowLetter}${pos.col + 1}`;
}

export function getAdjacentRooms(
  story: StoryData,
  pageId: string,
  grid?: NormalizedGridLayout,
): Array<{ page: StoryPage; direction: CardinalDirection; pos: GridPos }> {
  const layout = grid ?? computeGridLayout(story);
  const myPos = layout.positions[pageId];
  if (!myPos) return [];
  const dirs: Array<{ dc: number; dr: number; direction: CardinalDirection }> = [
    { dc: 0, dr: -1, direction: 'Norte' },
    { dc: 1, dr: 0, direction: 'Este' },
    { dc: 0, dr: 1, direction: 'Sur' },
    { dc: -1, dr: 0, direction: 'Oeste' },
  ];
  const pageMap = new Map(story.pages.map((p) => [p.id, p]));
  const result: Array<{ page: StoryPage; direction: CardinalDirection; pos: GridPos }> = [];
  for (const d of dirs) {
    const targetId = layout.cellToPageId[`${myPos.col + d.dc},${myPos.row + d.dr}`];
    if (!targetId) continue;
    const page = pageMap.get(targetId);
    if (page) {
      result.push({ page, direction: d.direction, pos: layout.positions[targetId] });
    }
  }
  return result;
}

export function stripChallengeAnswer(
  challenge: AptitudeChallenge | null | undefined,
): Omit<AptitudeChallenge, 'correctOptionIndex'> | null {
  if (!challenge) return null;
  const { correctOptionIndex: _hidden, ...rest } = challenge;
  void _hidden;
  return rest;
}

export function computeAutoLayout(
  story: StoryData,
): Record<string, { x: number; y: number }> {
  const graph = analyzeStoryGraph(story);
  const layers = new Map<number, string[]>();
  let maxLayer = 0;

  for (const p of story.pages) {
    const dist = graph.distanceFromStart.get(p.id);
    const layer = dist !== undefined ? dist : 0;
    if (layer > maxLayer) maxLayer = layer;
    const arr = layers.get(layer) ?? [];
    arr.push(p.id);
    layers.set(layer, arr);
  }

  // Place unreachable nodes after the last reachable layer
  const unreachable = story.pages.filter((p) => !graph.reachablePageIds.has(p.id));
  if (unreachable.length > 0) {
    layers.set(maxLayer + 1, unreachable.map((p) => p.id));
  }

  const colWidth = 300;
  const rowHeight = 160;
  const positions: Record<string, { x: number; y: number }> = {};

  for (const [layer, ids] of Array.from(layers.entries()).sort((a, b) => a[0] - b[0])) {
    const totalH = (ids.length - 1) * rowHeight;
    ids.forEach((id, idx) => {
      positions[id] = {
        x: layer * colWidth + 60,
        y: idx * rowHeight - totalH / 2 + 320,
      };
    });
  }

  return positions;
}

export interface LayoutNodeBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function computeNormalizedPositions(
  story: StoryData,
  nodeWidth = 210,
  nodeHeight = 84,
): {
  positions: Record<string, { x: number; y: number }>;
  bounds: { minX: number; minY: number; width: number; height: number };
} {
  const allHavePositions =
    story.pages.length > 0 &&
    story.pages.every(
      (p) => p.position && Number.isFinite(p.position.x) && Number.isFinite(p.position.y),
    );

  const raw: Record<string, { x: number; y: number }> = {};
  if (allHavePositions) {
    // Scale horizontal spacing slightly if source coordinates are wide (e.g. 360px grid)
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of story.pages) {
      minX = Math.min(minX, p.position!.x);
      maxX = Math.max(maxX, p.position!.x);
      minY = Math.min(minY, p.position!.y);
      maxY = Math.max(maxY, p.position!.y);
    }
    const spanX = Math.max(1, maxX - minX);
    const scaleX = spanX > 3000 ? 0.85 : 1;
    for (const p of story.pages) {
      raw[p.id] = {
        x: (p.position!.x - minX) * scaleX + 60,
        y: (p.position!.y - minY) + 60,
      };
    }
  } else {
    const auto = computeAutoLayout(story);
    for (const p of story.pages) {
      raw[p.id] = auto[p.id] ?? { x: 60, y: 60 };
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pos of Object.values(raw)) {
    minX = Math.min(minX, pos.x);
    minY = Math.min(minY, pos.y);
    maxX = Math.max(maxX, pos.x + nodeWidth);
    maxY = Math.max(maxY, pos.y + nodeHeight);
  }

  const pad = 60;
  return {
    positions: raw,
    bounds: {
      minX: Math.floor(minX - pad),
      minY: Math.floor(minY - pad),
      width: Math.max(600, Math.ceil(maxX - minX + pad * 2)),
      height: Math.max(420, Math.ceil(maxY - minY + pad * 2)),
    },
  };
}
