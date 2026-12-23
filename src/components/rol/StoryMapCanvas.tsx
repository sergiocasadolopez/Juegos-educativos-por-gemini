import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import {
  analyzeStoryGraph,
  computeNormalizedPositions,
  getPageDisplayLabel,
  type StoryData,
} from '../../rol/storyFormat';

export interface MapTeamToken {
  id: string;
  name: string;
  color: string;
  currentPageId: string;
  status: 'playing' | 'ended' | 'defeated';
}

interface StoryMapCanvasProps {
  story: StoryData;
  selectedPageId?: string | null;
  onSelectPage?: (pageId: string) => void;
  teams?: MapTeamToken[];
  compactLabels?: boolean;
  draggable?: boolean;
  onMovePage?: (pageId: string, x: number, y: number) => void;
  className?: string;
}

const NODE_W = 212;
const NODE_H = 82;

function truncateLabel(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function getTeamBadgeText(name: string, index: number): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `E${index + 1}`;
  return String(index + 1);
}

export function StoryMapCanvas({
  story,
  selectedPageId = null,
  onSelectPage,
  teams = [],
  compactLabels = false,
  draggable = false,
  onMovePage,
  className = '',
}: StoryMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const graph = useMemo(() => analyzeStoryGraph(story), [story]);
  const layout = useMemo(
    () => computeNormalizedPositions(story, NODE_W, NODE_H),
    [story],
  );

  // Override positions smoothly during local drag
  const [dragPositions, setDragPositions] = useState<
    Record<string, { x: number; y: number }>
  >({});

  const positions = useMemo(() => {
    const merged: Record<string, { x: number; y: number }> = {};
    for (const p of story.pages) {
      if (dragPositions[p.id]) {
        merged[p.id] = dragPositions[p.id];
      } else {
        merged[p.id] = layout.positions[p.id] ?? { x: 60, y: 60 };
      }
    }
    return merged;
  }, [story.pages, dragPositions, layout.positions]);

  const effectiveBounds = layout.bounds;

  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const dragStateRef = useRef<{
    kind: 'pan' | 'node';
    pageId?: string;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);

  const fitToScreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const scaleX = rect.width / effectiveBounds.width;
    const scaleY = (rect.height - 48) / effectiveBounds.height;
    const zoom = Math.max(0.09, Math.min(1.05, Math.min(scaleX, scaleY) * 0.94));
    const x =
      rect.width / 2 -
      (effectiveBounds.minX + effectiveBounds.width / 2) * zoom;
    const y =
      (rect.height - 32) / 2 -
      (effectiveBounds.minY + effectiveBounds.height / 2) * zoom;
    setView({ x, y, zoom });
  }, [effectiveBounds]);

  // Fit on initial mount, when story changes, or when container resizes before user pans
  const lastStoryKeyRef = useRef<string>('');
  const userMovedRef = useRef(false);
  useEffect(() => {
    const key = `${story.id}-${story.pages.length}`;
    if (lastStoryKeyRef.current !== key) {
      lastStoryKeyRef.current = key;
      userMovedRef.current = false;
      const timer = window.setTimeout(fitToScreen, 40);
      return () => window.clearTimeout(timer);
    }
  }, [story.id, story.pages.length, fitToScreen]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (!userMovedRef.current) fitToScreen();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [fitToScreen]);

  const zoomAtCenter = useCallback((factor: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    setView((prev) => {
      const nextZoom = Math.max(0.15, Math.min(2.2, prev.zoom * factor));
      const worldX = (cx - prev.x) / prev.zoom;
      const worldY = (cy - prev.y) / prev.zoom;
      return {
        zoom: nextZoom,
        x: cx - worldX * nextZoom,
        y: cy - worldY * nextZoom,
      };
    });
  }, []);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setView((prev) => {
      const nextZoom = Math.max(0.15, Math.min(2.2, prev.zoom * factor));
      const worldX = (mx - prev.x) / prev.zoom;
      const worldY = (my - prev.y) / prev.zoom;
      return {
        zoom: nextZoom,
        x: mx - worldX * nextZoom,
        y: my - worldY * nextZoom,
      };
    });
  };

  const handleBackgroundPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    dragStateRef.current = {
      kind: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: view.x,
      startY: view.y,
      moved: false,
    };
  };

  const handleNodePointerDown = (
    e: React.PointerEvent<SVGGElement>,
    pageId: string,
  ) => {
    e.stopPropagation();
    const pos = positions[pageId] ?? { x: 0, y: 0 };
    if (draggable) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      dragStateRef.current = {
        kind: 'node',
        pageId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startX: pos.x,
        startY: pos.y,
        moved: false,
      };
    } else {
      onSelectPage?.(pageId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const st = dragStateRef.current;
    if (!st) return;
    const dx = e.clientX - st.startClientX;
    const dy = e.clientY - st.startClientY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      st.moved = true;
      if (st.kind === 'pan') userMovedRef.current = true;
    }

    if (st.kind === 'pan') {
      setView((prev) => ({ ...prev, x: st.startX + dx, y: st.startY + dy }));
    } else if (st.kind === 'node' && st.pageId) {
      const nextX = st.startX + dx / view.zoom;
      const nextY = st.startY + dy / view.zoom;
      setDragPositions((prev) => ({
        ...prev,
        [st.pageId!]: { x: nextX, y: nextY },
      }));
    }
  };

  const handlePointerUp = () => {
    const st = dragStateRef.current;
    dragStateRef.current = null;
    if (!st) return;
    if (st.kind === 'node' && st.pageId) {
      if (st.moved && dragPositions[st.pageId]) {
        const finalPos = dragPositions[st.pageId];
        onMovePage?.(st.pageId, Math.round(finalPos.x), Math.round(finalPos.y));
      } else {
        onSelectPage?.(st.pageId);
      }
      setDragPositions((prev) => {
        const next = { ...prev };
        delete next[st.pageId!];
        return next;
      });
    }
  };

  const teamsByPage = useMemo(() => {
    const map = new Map<string, Array<{ team: MapTeamToken; index: number }>>();
    teams.forEach((team, index) => {
      const list = map.get(team.currentPageId) ?? [];
      list.push({ team, index });
      map.set(team.currentPageId, list);
    });
    return map;
  }, [teams]);

  const edges = useMemo(() => {
    const backSet = new Set(
      graph.backEdges.map((e) => `${e.fromPageId}::${e.choiceId}`),
    );
    const out: Array<{
      key: string;
      fromId: string;
      toId: string;
      d: string;
      isBack: boolean;
      isActive: boolean;
    }> = [];

    for (const p of story.pages) {
      const fromPos = positions[p.id];
      if (!fromPos) continue;
      for (const ch of p.choices) {
        if (!ch.leadsTo || !positions[ch.leadsTo]) continue;
        const toPos = positions[ch.leadsTo];
        const isBack = backSet.has(`${p.id}::${ch.id}`);
        const isActive = selectedPageId === p.id;

        if (ch.leadsTo === p.id) {
          const sx = fromPos.x + NODE_W / 2;
          const sy = fromPos.y;
          out.push({
            key: `${p.id}-${ch.id}`,
            fromId: p.id,
            toId: ch.leadsTo,
            d: `M ${sx - 20} ${sy} C ${sx - 40} ${sy - 70}, ${sx + 40} ${sy - 70}, ${sx + 20} ${sy}`,
            isBack: true,
            isActive,
          });
          continue;
        }

        const goingBackward = toPos.x < fromPos.x - 20;
        if (goingBackward || isBack) {
          const x1 = fromPos.x + NODE_W / 2;
          const y1 = fromPos.y + NODE_H;
          const x2 = toPos.x + NODE_W / 2;
          const y2 = toPos.y + NODE_H;
          const sag = Math.min(260, 75 + Math.abs(x1 - x2) * 0.08);
          out.push({
            key: `${p.id}-${ch.id}`,
            fromId: p.id,
            toId: ch.leadsTo,
            d: `M ${x1} ${y1} C ${x1} ${y1 + sag}, ${x2} ${y2 + sag}, ${x2} ${y2 + 4}`,
            isBack: true,
            isActive,
          });
        } else {
          const x1 = fromPos.x + NODE_W;
          const y1 = fromPos.y + NODE_H / 2;
          const x2 = toPos.x;
          const y2 = toPos.y + NODE_H / 2;
          const dx = Math.max(48, Math.abs(x2 - x1) * 0.45);
          out.push({
            key: `${p.id}-${ch.id}`,
            fromId: p.id,
            toId: ch.leadsTo,
            d: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2 - 4} ${y2}`,
            isBack: false,
            isActive,
          });
        }
      }
    }
    return out;
  }, [story.pages, positions, graph.backEdges, selectedPageId]);

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      className={`relative w-full h-full overflow-hidden bg-[#F1F5F9] select-none touch-none ${className}`}
      style={{
        backgroundImage:
          'radial-gradient(#CBD5E1 1px, transparent 1px)',
        backgroundSize: '24px 24px',
      }}
      data-testid="story-map-canvas"
    >
      <svg
        ref={svgRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        onPointerDown={handleBackgroundPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <defs>
          <marker
            id="rpg-arrow-normal"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#64748B" />
          </marker>
          <marker
            id="rpg-arrow-active"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#B45309" />
          </marker>
          <marker
            id="rpg-arrow-back"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#DC2626" />
          </marker>
        </defs>

        <g transform={`translate(${view.x}, ${view.y}) scale(${view.zoom})`}>
          {/* Edges */}
          {edges.map((edge) => (
            <path
              key={edge.key}
              d={edge.d}
              fill="none"
              stroke={
                edge.isActive
                  ? '#B45309'
                  : edge.isBack
                    ? '#DC2626'
                    : '#64748B'
              }
              strokeOpacity={edge.isActive ? 0.95 : edge.isBack ? 0.55 : 0.6}
              strokeWidth={edge.isActive ? 3 : 2}
              strokeDasharray={edge.isBack ? '7 5' : undefined}
              markerEnd={
                edge.isActive
                  ? 'url(#rpg-arrow-active)'
                  : edge.isBack
                    ? 'url(#rpg-arrow-back)'
                    : 'url(#rpg-arrow-normal)'
              }
            />
          ))}

          {/* Room nodes */}
          {story.pages.map((page, idx) => {
            const pos = positions[page.id];
            if (!pos) return null;
            const isStart = page.id === story.firstPageId;
            const isSelected = selectedPageId === page.id;
            const isTrap = graph.trapPageIds.has(page.id) && !page.isEnding;
            const occupying = teamsByPage.get(page.id) ?? [];

            const displayLabel = compactLabels
              ? isStart
                ? 'Inicio'
                : page.isEnding
                  ? 'Final'
                  : `Sala ${idx + 1}`
              : getPageDisplayLabel(page, idx);

            const strokeColor = isSelected
              ? '#B45309'
              : page.isEnding
                ? '#059669'
                : isStart
                  ? '#1D4ED8'
                  : isTrap
                    ? '#DC2626'
                    : '#CBD5E1';

            const headerColor = page.isEnding
              ? '#059669'
              : isStart
                ? '#1D4ED8'
                : isTrap
                  ? '#DC2626'
                  : '#64748B';

            const roleText = isStart
              ? 'Inicio'
              : page.isEnding
                ? 'Final'
                : isTrap
                  ? 'Trampa / desvío'
                  : `${page.choices.length} opci${page.choices.length === 1 ? 'ón' : 'ones'}`;

            return (
              <g
                key={page.id}
                transform={`translate(${pos.x}, ${pos.y})`}
                onPointerDown={(e) => handleNodePointerDown(e, page.id)}
                className={draggable ? 'cursor-move' : 'cursor-pointer'}
                role="button"
                aria-label={`Sala ${displayLabel}`}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectPage?.(page.id);
                  }
                }}
              >
                <rect
                  width={NODE_W}
                  height={NODE_H}
                  rx={12}
                  ry={12}
                  fill={isSelected ? '#FFFBEB' : '#FFFFFF'}
                  stroke={strokeColor}
                  strokeWidth={isSelected || occupying.length > 0 ? 2.5 : 1.5}
                />
                <text
                  x={14}
                  y={23}
                  fill={headerColor}
                  fontSize={11}
                  fontWeight={600}
                  fontFamily="Plus Jakarta Sans, sans-serif"
                >
                  {roleText}
                </text>
                <text
                  x={14}
                  y={47}
                  fill="#0F172A"
                  fontSize={13.5}
                  fontWeight={700}
                  fontFamily="Plus Jakarta Sans, sans-serif"
                >
                  {truncateLabel(displayLabel, 24)}
                </text>
                {occupying.length > 0 ? (
                  <g transform={`translate(14, ${NODE_H - 19})`}>
                    {occupying.slice(0, 6).map(({ team, index }, slot) => (
                      <g
                        key={team.id}
                        transform={`translate(${slot * 29}, 0)`}
                      >
                        <title>{team.name}</title>
                        <circle
                          cx={11}
                          cy={0}
                          r={11}
                          fill={team.color}
                          stroke="#FFFFFF"
                          strokeWidth={2}
                        />
                        <text
                          x={11}
                          y={3.8}
                          textAnchor="middle"
                          fill="#FFFFFF"
                          fontSize={9.5}
                          fontWeight={700}
                          fontFamily="IBM Plex Mono, monospace"
                        >
                          {getTeamBadgeText(team.name, index)}
                        </text>
                      </g>
                    ))}
                    {occupying.length > 6 && (
                      <text
                        x={6 * 29 + 2}
                        y={4}
                        fill="#334155"
                        fontSize={10}
                        fontWeight={700}
                      >
                        +{occupying.length - 6}
                      </text>
                    )}
                  </g>
                ) : (
                  <text
                    x={14}
                    y={NODE_H - 13}
                    fill="#94A3B8"
                    fontSize={10.5}
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    #{idx + 1}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Map Toolbar */}
      <div className="absolute bottom-3 left-3 flex items-center gap-1.5 bg-white/95 backdrop-blur border border-[#E2E8F0] rounded-xl p-1 shadow-sm">
        <button
          type="button"
          onClick={() => zoomAtCenter(1.22)}
          aria-label="Acercar mapa"
          className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[#F1F5F9] text-[#334155] cursor-pointer"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <span className="text-xs font-mono tabular-nums text-[#475569] min-w-[44px] text-center">
          {Math.round(view.zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => zoomAtCenter(0.82)}
          aria-label="Alejar mapa"
          className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[#F1F5F9] text-[#334155] cursor-pointer"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <div className="w-px h-5 bg-[#E2E8F0] mx-0.5" />
        <button
          type="button"
          onClick={fitToScreen}
          aria-label="Ajustar mapa a la pantalla"
          className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg hover:bg-[#F1F5F9] text-xs font-medium text-[#334155] cursor-pointer whitespace-nowrap"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          Ajustar
        </button>
      </div>

      {/* Legend */}
      <div className="hidden sm:flex absolute bottom-3 right-3 items-center gap-3 bg-white/95 backdrop-blur border border-[#E2E8F0] rounded-xl px-3 py-1.5 text-[11px] text-[#475569] shadow-sm">
        <span>Inicio (azul)</span>
        <span aria-hidden="true">·</span>
        <span>Final (verde)</span>
        <span aria-hidden="true">·</span>
        <span>Retroceso / trampa (rojo discontinuo)</span>
      </div>
    </div>
  );
}
