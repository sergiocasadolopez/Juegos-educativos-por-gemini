import { useMemo } from 'react';
import { EyeOff, Flag, HelpCircle, Play, Plus } from 'lucide-react';
import {
  computeGridLayout,
  getGridCoordinateLabel,
  getPageDisplayLabel,
  inferEndingType,
  type StoryData,
} from '../../rol/storyFormat';
import type { MapTeamToken } from './StoryMapCanvas';

interface StoryGridMapProps {
  story: StoryData;
  selectedPageId?: string | null;
  onSelectPage?: (pageId: string) => void;
  teams?: MapTeamToken[];
  /** When true (default in server projector view), hides room names, hazards, aptitude tests, and endings. */
  hiddenMode?: boolean;
  /** When true (story editor), empty cells show "+" buttons to add a room at that grid coordinate. */
  editable?: boolean;
  onAddRoomAt?: (col: number, row: number) => void;
  className?: string;
}

function getTeamBadgeText(name: string, index: number): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `E${index + 1}`;
  return String(index + 1);
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

export function StoryGridMap({
  story,
  selectedPageId = null,
  onSelectPage,
  teams = [],
  hiddenMode = false,
  editable = false,
  onAddRoomAt,
  className = '',
}: StoryGridMapProps) {
  const grid = useMemo(() => computeGridLayout(story), [story]);
  const pageMap = useMemo(
    () => new Map(story.pages.map((p) => [p.id, p])),
    [story.pages],
  );

  // In editable mode, pad 1 extra column & row so teachers can expand the grid visually
  const displayCols = editable ? Math.max(4, grid.cols + 1) : grid.cols;
  const displayRows = editable ? Math.max(3, grid.rows + 1) : grid.rows;

  const teamsByPage = useMemo(() => {
    const map = new Map<string, Array<{ team: MapTeamToken; index: number }>>();
    teams.forEach((team, index) => {
      const list = map.get(team.currentPageId) ?? [];
      list.push({ team, index });
      map.set(team.currentPageId, list);
    });
    return map;
  }, [teams]);

  const colsArray = Array.from({ length: displayCols }, (_, i) => i);
  const rowsArray = Array.from({ length: displayRows }, (_, i) => i);

  return (
    <div
      data-testid="story-grid-map"
      data-hidden-mode={hiddenMode ? 'true' : 'false'}
      className={`w-full h-full flex flex-col bg-[#F1F5F9] overflow-hidden ${className}`}
    >
      {/* Grid viewport */}
      <div className="flex-1 overflow-auto p-4 md:p-5 flex items-start justify-center">
        <div className="inline-block min-w-max">
          {/* Column headers */}
          <div className="flex items-center mb-1.5 pl-8">
            {colsArray.map((col) => (
              <div
                key={`col-${col}`}
                className="w-[128px] sm:w-[144px] mx-1.5 text-center text-[11px] font-mono font-semibold text-[#64748B]"
              >
                {col + 1}
              </div>
            ))}
          </div>

          {/* Grid rows */}
          <div className="space-y-3">
            {rowsArray.map((row) => (
              <div key={`row-${row}`} className="flex items-stretch">
                {/* Row label */}
                <div className="w-8 shrink-0 flex items-center justify-center text-[11px] font-mono font-semibold text-[#64748B]">
                  {String.fromCharCode(65 + (row % 26))}
                </div>

                {/* Cells */}
                {colsArray.map((col) => {
                  const key = `${col},${row}`;
                  const pageId = grid.cellToPageId[key];
                  const page = pageId ? pageMap.get(pageId) : undefined;
                  const coordLabel = getGridCoordinateLabel({ col, row });

                  // Check orthogonal neighbors to draw corridor connectors
                  const hasEast = Boolean(grid.cellToPageId[`${col + 1},${row}`]);
                  const hasSouth = Boolean(grid.cellToPageId[`${col},${row + 1}`]);

                  if (!page) {
                    const hasAdjacentRoom =
                      Boolean(grid.cellToPageId[`${col - 1},${row}`]) ||
                      Boolean(grid.cellToPageId[`${col + 1},${row}`]) ||
                      Boolean(grid.cellToPageId[`${col},${row - 1}`]) ||
                      Boolean(grid.cellToPageId[`${col},${row + 1}`]);

                    return (
                      <div key={key} className="w-[128px] sm:w-[144px] h-[94px] mx-1.5">
                        {editable && onAddRoomAt ? (
                          <button
                            type="button"
                            onClick={() => onAddRoomAt(col, row)}
                            aria-label={`Crear sala en casilla ${coordLabel}`}
                            className={`w-full h-full rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                              hasAdjacentRoom
                                ? 'border-[#CBD5E1] bg-white/50 hover:border-[#B45309] hover:bg-[#FFFBEB] text-[#64748B] hover:text-[#B45309]'
                                : 'border-[#E2E8F0] bg-transparent hover:border-[#94A3B8] text-[#94A3B8]'
                            }`}
                          >
                            <Plus className="w-4 h-4" />
                            <span className="text-[10px] font-mono">{coordLabel}</span>
                          </button>
                        ) : (
                          <div
                            aria-hidden="true"
                            className="w-full h-full rounded-xl border border-dashed border-[#CBD5E1]/50 flex items-center justify-center text-[10px] font-mono text-[#CBD5E1]"
                          >
                            {coordLabel}
                          </div>
                        )}
                      </div>
                    );
                  }

                  const occupying = teamsByPage.get(page.id) ?? [];
                  const isStart = page.id === story.firstPageId;
                  const isSelected = selectedPageId === page.id;
                  const hasChallenge = Boolean(page.challenge);
                  const endingType = page.isEnding ? inferEndingType(page) : null;

                  // STRICT ANTI-SPOILER RENDERING when hiddenMode === true
                  const cellClasses = hiddenMode
                    ? isSelected
                      ? 'bg-[#FFFBEB] border-[#B45309] ring-2 ring-[#FDE68A]'
                      : occupying.length > 0
                        ? 'bg-white border-[#475569] shadow-sm'
                        : 'bg-white border-[#CBD5E1] hover:border-[#94A3B8]'
                    : isSelected
                      ? 'bg-[#FFFBEB] border-[#B45309] ring-2 ring-[#FDE68A]'
                      : page.isEnding
                        ? endingType === 'bad'
                          ? 'bg-[#FEF2F2] border-[#FCA5A5]'
                          : 'bg-[#ECFDF5] border-[#6EE7B7]'
                        : isStart
                          ? 'bg-[#EFF6FF] border-[#93C5FD]'
                          : hasChallenge
                            ? 'bg-[#FFF7ED] border-[#FDBA74]'
                            : 'bg-white border-[#CBD5E1] hover:border-[#94A3B8]';

                  return (
                    <div
                      key={key}
                      className="relative w-[128px] sm:w-[144px] h-[94px] mx-1.5"
                    >
                      {/* Orthogonal door connectors to East / South neighbors */}
                      {hasEast && (
                        <div
                          aria-hidden="true"
                          className="absolute top-1/2 -right-3 w-3 h-1.5 -translate-y-1/2 bg-[#94A3B8] z-0 rounded-sm"
                        />
                      )}
                      {hasSouth && (
                        <div
                          aria-hidden="true"
                          className="absolute left-1/2 -bottom-3 w-1.5 h-3 -translate-x-1/2 bg-[#94A3B8] z-0 rounded-sm"
                        />
                      )}

                      <button
                        type="button"
                        onClick={() => onSelectPage?.(page.id)}
                        data-testid={`grid-cell-${coordLabel}`}
                        aria-label={
                          hiddenMode
                            ? `Casilla ${coordLabel}`
                            : `Sala ${getPageDisplayLabel(page)} (${coordLabel})`
                        }
                        className={`relative z-10 w-full h-full rounded-xl border-2 p-2 flex flex-col justify-between text-left transition-all cursor-pointer ${cellClasses}`}
                      >
                        {/* Top row: coordinate + hidden/revealed indicator */}
                        <div className="flex items-center justify-between gap-1 w-full">
                          <span className="text-[10px] font-mono font-bold text-[#475569]">
                            {coordLabel}
                          </span>

                          {hiddenMode ? (
                            isStart ? (
                              <span
                                title="Punto de salida"
                                className="text-[10px] font-semibold text-[#1D4ED8]"
                              >
                                Inicio
                              </span>
                            ) : (
                              <span className="text-[10px] text-[#94A3B8] font-mono">?</span>
                            )
                          ) : page.isEnding ? (
                            <span
                              className={`inline-flex items-center gap-0.5 text-[10px] font-semibold ${
                                endingType === 'bad' ? 'text-[#B91C1C]' : 'text-[#047857]'
                              }`}
                            >
                              <Flag className="w-3 h-3" />
                              {endingType === 'bad' ? 'Malo' : 'Bueno'}
                            </span>
                          ) : isStart ? (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#1D4ED8]">
                              <Play className="w-3 h-3" />
                              Inicio
                            </span>
                          ) : hasChallenge ? (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#C2410C]">
                              <HelpCircle className="w-3 h-3" />
                              {truncateText(page.challenge!.subject, 6)}
                            </span>
                          ) : (
                            <span className="text-[10px] text-[#94A3B8]">Sala</span>
                          )}
                        </div>

                        {/* Middle label */}
                        {hiddenMode ? (
                          <div className="text-center text-xs font-medium text-[#94A3B8] select-none">
                            {isStart ? 'Salida' : 'Sala oculta'}
                          </div>
                        ) : (
                          <div className="text-[11px] font-bold text-[#0F172A] leading-tight line-clamp-2">
                            {truncateText(getPageDisplayLabel(page), 32)}
                          </div>
                        )}

                        {/* Bottom row: live team tokens */}
                        <div className="flex items-center gap-1 min-h-[22px]">
                          {occupying.length > 0 ? (
                            <>
                              {occupying.slice(0, 4).map(({ team, index }) => (
                                <span
                                  key={team.id}
                                  title={team.name}
                                  className="w-5 h-5 rounded-full text-white text-[9px] font-mono font-bold flex items-center justify-center border border-white shadow-sm shrink-0"
                                  style={{ backgroundColor: team.color }}
                                >
                                  {getTeamBadgeText(team.name, index)}
                                </span>
                              ))}
                              {occupying.length > 4 && (
                                <span className="text-[10px] font-mono font-bold text-[#334155]">
                                  +{occupying.length - 4}
                                </span>
                              )}
                            </>
                          ) : hiddenMode ? (
                            <span className="text-[9px] text-[#CBD5E1] font-mono">
                              sin equipo
                            </span>
                          ) : hasChallenge ? (
                            <span className="text-[9px] font-mono text-[#9A3412]">
                              Prueba · {page.challenge!.failureHpDelta} PV
                            </span>
                          ) : (
                            <span className="text-[9px] text-[#CBD5E1] font-mono">
                              vacía
                            </span>
                          )}
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Footer Legend */}
      <div className="px-3 py-1.5 bg-white border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569] shrink-0">
        {hiddenMode ? (
          <span className="inline-flex items-center gap-1.5 text-[#334155] font-medium">
            <EyeOff className="w-3.5 h-3.5 text-[#64748B]" />
            Vista proyectada: se muestra la cuadrícula completa, pero las salas y pruebas permanecen ocultas.
          </span>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[#1D4ED8] font-medium">Inicio</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#C2410C] font-medium">Prueba de aptitud</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#047857] font-medium">Final bueno</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#B91C1C] font-medium">Final malo</span>
          </div>
        )}
        <span className="font-mono text-[#64748B]">
          {grid.rows}×{grid.cols} · movimiento adyacente (N/S/E/O)
        </span>
      </div>
    </div>
  );
}
