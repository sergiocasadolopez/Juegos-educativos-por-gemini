import {
  getGridCoordinateLabel,
  parseStoryFile,
  serializeStoryFile,
  type NormalizedGridLayout,
  type StoryData,
  type StoryGraphAnalysis,
} from './storyFormat';

// ============================================================================
// 1. STUDENT FOG-OF-WAR MINI-MAP
// ============================================================================

export interface StudentFogCellDTO {
  col: number;
  row: number;
  coordLabel: string;
  explored: boolean;
  isCurrent: boolean;
  isStart: boolean;
  /** Safe room label ONLY populated for explored rooms. */
  label?: string;
}

export interface StudentFogEdgeDTO {
  fromCol: number;
  fromRow: number;
  toCol: number;
  toRow: number;
  explored: boolean;
}

export interface StudentFogMapDTO {
  cols: number;
  rows: number;
  cells: StudentFogCellDTO[];
  edges: StudentFogEdgeDTO[];
}

/**
 * Builds a strict fog-of-war snapshot of the team's explored grid cells.
 * Unvisited cells NEVER include titles, traps, challenges, or ending flags.
 * Only immediately adjacent unexplored cells from the current room are shown
 * as anonymous "?" frontier tiles.
 */
export function buildStudentFogMap(
  story: StoryData,
  grid: NormalizedGridLayout,
  visitedPageIds: string[],
  currentPageId: string,
  graph?: StoryGraphAnalysis,
): StudentFogMapDTO {
  const visitedSet = new Set(visitedPageIds);
  const pageMap = graph?.pageMap ?? new Map(story.pages.map((p) => [p.id, p]));
  const coordToCell = new Map<string, StudentFogCellDTO>();
  const edgeKeys = new Set<string>();
  const edges: StudentFogEdgeDTO[] = [];

  const addEdge = (aCol: number, aRow: number, bCol: number, bRow: number, explored: boolean) => {
    const k1 = `${aCol},${aRow}->${bCol},${bRow}`;
    const k2 = `${bCol},${bRow}->${aCol},${aRow}`;
    if (edgeKeys.has(k1) || edgeKeys.has(k2)) return;
    edgeKeys.add(k1);
    edges.push({ fromCol: aCol, fromRow: aRow, toCol: bCol, toRow: bRow, explored });
  };

  for (const pageId of visitedSet) {
    const pos = grid.positions[pageId];
    if (!pos) continue;
    const page = pageMap.get(pageId);
    const key = `${pos.col},${pos.row}`;
    coordToCell.set(key, {
      col: pos.col,
      row: pos.row,
      coordLabel: getGridCoordinateLabel(pos),
      explored: true,
      isCurrent: pageId === currentPageId,
      isStart: pageId === story.firstPageId,
      label: page?.title?.trim() || undefined,
    });
  }

  // Connect adjacent visited rooms orthogonally
  for (const cell of coordToCell.values()) {
    const right = coordToCell.get(`${cell.col + 1},${cell.row}`);
    if (right?.explored) addEdge(cell.col, cell.row, right.col, right.row, true);
    const down = coordToCell.get(`${cell.col},${cell.row + 1}`);
    if (down?.explored) addEdge(cell.col, cell.row, down.col, down.row, true);
  }

  // Add anonymous frontier "?" tiles for orthogonal neighbors of currentPageId that actually exist on the map
  const curPos = grid.positions[currentPageId];
  if (curPos) {
    const dirs = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ];
    for (const [dc, dr] of dirs) {
      const nc = curPos.col + dc;
      const nr = curPos.row + dr;
      const nKey = `${nc},${nr}`;
      if (!grid.cellToPageId[nKey]) continue;
      if (!coordToCell.has(nKey)) {
        coordToCell.set(nKey, {
          col: nc,
          row: nr,
          coordLabel: getGridCoordinateLabel({ col: nc, row: nr }),
          explored: false,
          isCurrent: false,
          isStart: false,
        });
        addEdge(curPos.col, curPos.row, nc, nr, false);
      } else {
        addEdge(curPos.col, curPos.row, nc, nr, true);
      }
    }
  }

  return {
    cols: Math.max(1, grid.cols),
    rows: Math.max(1, grid.rows),
    cells: Array.from(coordToCell.values()),
    edges,
  };
}

// ============================================================================
// 2. GLOBAL SESSION TIMER
// ============================================================================

export const TIMER_PRESET_MINUTES = [0, 10, 15, 20, 30, 45] as const;

export interface SessionTimerSnapshot {
  durationSeconds: number | null; // null = unlimited
  remainingSeconds: number | null; // null = unlimited
  isRunning: boolean;
}

export function computeRemainingSeconds(params: {
  durationSeconds: number | null;
  startedAt: number | null;
  pausedAt: number | null;
  totalPausedMs: number;
  now?: number;
}): number | null {
  const { durationSeconds, startedAt, pausedAt, totalPausedMs } = params;
  if (!durationSeconds || durationSeconds <= 0) return null;
  if (startedAt === null) return Math.ceil(durationSeconds);
  const now = params.now ?? Date.now();
  const refTime = pausedAt ?? now;
  const elapsedMs = Math.max(0, refTime - startedAt - totalPausedMs);
  return Math.max(0, Math.ceil(durationSeconds - elapsedMs / 1000));
}

export function formatTimerLabel(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return 'Sin límite';
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

// ============================================================================
// 3. STORY EDITOR DRAFT AUTOSAVE
// ============================================================================

export const EDITOR_DRAFT_STORAGE_KEY = 'je_rpg_editor_draft_v1';

export interface EditorDraftSnapshot {
  savedAt: string; // ISO timestamp
  title: string;
  pageCount: number;
  serializedStory: string;
}

export function buildEditorDraftSnapshot(
  story: StoryData,
  now = new Date(),
): EditorDraftSnapshot {
  return {
    savedAt: now.toISOString(),
    title: story.title.trim() || 'Historia sin título',
    pageCount: story.pages.length,
    serializedStory: serializeStoryFile(story),
  };
}

export function parseEditorDraftSnapshot(
  raw: string | null,
): { snapshot: EditorDraftSnapshot; story: StoryData } | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<EditorDraftSnapshot>;
    if (
      !parsed ||
      typeof parsed.serializedStory !== 'string' ||
      typeof parsed.savedAt !== 'string'
    ) {
      return null;
    }
    const { story } = parseStoryFile(parsed.serializedStory);
    return {
      snapshot: {
        savedAt: parsed.savedAt,
        title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title : story.title,
        pageCount: story.pages.length,
        serializedStory: parsed.serializedStory,
      },
      story,
    };
  } catch {
    return null;
  }
}

export function loadEditorDraft(): { snapshot: EditorDraftSnapshot; story: StoryData } | null {
  if (typeof window === 'undefined') return null;
  try {
    return parseEditorDraftSnapshot(window.localStorage.getItem(EDITOR_DRAFT_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function saveEditorDraft(story: StoryData): EditorDraftSnapshot | null {
  const snapshot = buildEditorDraftSnapshot(story);
  if (typeof window === 'undefined') return snapshot;
  try {
    window.localStorage.setItem(EDITOR_DRAFT_STORAGE_KEY, JSON.stringify(snapshot));
    return snapshot;
  } catch {
    return null;
  }
}

export function clearEditorDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(EDITOR_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
