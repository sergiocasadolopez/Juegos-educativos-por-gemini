import { Compass } from 'lucide-react';
import type { StudentFogMapDTO } from '../../rol/sessionExtras';

interface StudentMiniMapProps {
  fogMap: StudentFogMapDTO;
  teamColor: string;
  compact?: boolean;
}

export function StudentMiniMap({
  fogMap,
  teamColor,
  compact = false,
}: StudentMiniMapProps) {
  const cellW = compact ? 36 : 52;
  const cellH = compact ? 28 : 38;
  const gap = compact ? 10 : 14;
  const pad = compact ? 8 : 12;

  const width = Math.max(120, pad * 2 + fogMap.cols * cellW + (fogMap.cols - 1) * gap);
  const height = Math.max(76, pad * 2 + fogMap.rows * cellH + (fogMap.rows - 1) * gap);

  const cx = (col: number) => pad + col * (cellW + gap) + cellW / 2;
  const cy = (row: number) => pad + row * (cellH + gap) + cellH / 2;

  const exploredCount = fogMap.cells.filter((c) => c.explored).length;

  return (
    <div
      data-testid="student-fog-minimap"
      className={`rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] ${
        compact ? 'p-2 space-y-1.5' : 'p-3.5 space-y-2'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1 font-bold text-[#334155] ${
            compact ? 'text-[10px]' : 'text-xs'
          }`}
        >
          <Compass className={compact ? 'w-3 h-3 text-[#B45309]' : 'w-3.5 h-3.5 text-[#B45309]'} />
          Minimapa explorado
        </span>
        <span
          className={`font-mono tabular-nums text-[#64748B] ${
            compact ? 'text-[9px]' : 'text-[11px]'
          }`}
        >
          {exploredCount} sala{exploredCount === 1 ? '' : 's'}
        </span>
      </div>

      <div className="w-full overflow-x-auto flex justify-center bg-white border border-[#E2E8F0] rounded-lg py-1.5">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Minimapa del equipo con ${exploredCount} salas exploradas`}
          className={compact ? 'max-h-[108px] w-auto' : 'max-h-[168px] w-auto'}
        >
          {/* Subtle unexplored background grid dots (no room info leaked) */}
          {Array.from({ length: fogMap.rows }).map((_, r) =>
            Array.from({ length: fogMap.cols }).map((__, c) => (
              <rect
                key={`bg-${c}-${r}`}
                x={cx(c) - cellW / 2}
                y={cy(r) - cellH / 2}
                width={cellW}
                height={cellH}
                rx={compact ? 5 : 7}
                fill="#F8FAFC"
                stroke="#F1F5F9"
                strokeWidth={1}
              />
            )),
          )}

          {/* Orthogonal connections between explored rooms and immediate exits */}
          {fogMap.edges.map((edge, idx) => (
            <line
              key={idx}
              x1={cx(edge.fromCol)}
              y1={cy(edge.fromRow)}
              x2={cx(edge.toCol)}
              y2={cy(edge.toRow)}
              stroke={edge.explored ? '#64748B' : '#CBD5E1'}
              strokeWidth={edge.explored ? 2.5 : 1.5}
              strokeDasharray={edge.explored ? undefined : '3 3'}
            />
          ))}

          {/* Explored cells + anonymous adjacent "?" frontier cells */}
          {fogMap.cells.map((cell) => {
            const x = cx(cell.col) - cellW / 2;
            const y = cy(cell.row) - cellH / 2;
            if (!cell.explored) {
              return (
                <g key={`f-${cell.col}-${cell.row}`}>
                  <rect
                    x={x}
                    y={y}
                    width={cellW}
                    height={cellH}
                    rx={compact ? 5 : 7}
                    fill="#FFFFFF"
                    stroke="#CBD5E1"
                    strokeWidth={1.5}
                    strokeDasharray="3 3"
                  />
                  <text
                    x={cx(cell.col)}
                    y={cy(cell.row) + 1}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={compact ? 10 : 12}
                    fontWeight={700}
                    fill="#94A3B8"
                  >
                    ?
                  </text>
                </g>
              );
            }
            return (
              <g key={`e-${cell.col}-${cell.row}`}>
                <title>
                  {cell.coordLabel}
                  {cell.label ? ` · ${cell.label}` : ''}
                  {cell.isCurrent ? ' (actual)' : ''}
                </title>
                <rect
                  x={x}
                  y={y}
                  width={cellW}
                  height={cellH}
                  rx={compact ? 5 : 7}
                  fill={cell.isCurrent ? teamColor : '#FEF3C7'}
                  stroke={cell.isCurrent ? '#0F172A' : '#D97706'}
                  strokeWidth={cell.isCurrent ? 2 : 1.2}
                />
                <text
                  x={cx(cell.col)}
                  y={cy(cell.row) + 1}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={compact ? 9.5 : 11}
                  fontWeight={700}
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                  fill={cell.isCurrent ? '#FFFFFF' : '#92400E'}
                >
                  {cell.coordLabel}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
