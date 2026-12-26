import type {
  EscapeLock,
  EscapeLockSolutionDTO,
  EscapeLockSubmission,
  EscapeLockSummaryDTO,
  EscapeLockType,
  EscapePack,
  EscapeTeamPublicDTO,
} from './protocol.ts';

export const ESCAPE_DEFAULT_DURATION_SEC = 1800;
export const ESCAPE_DEFAULT_HINT_PENALTY_SEC = 60;
export const ESCAPE_DEFAULT_WRONG_PENALTY_SEC = 15;

export const ESCAPE_TEAM_COLORS = [
  '#0D9488',
  '#0284C7',
  '#D97706',
  '#7C3AED',
  '#059669',
  '#E11D48',
  '#2563EB',
  '#CA8A04',
  '#0891B2',
  '#4F46E5',
];

export function lockTypeLabel(type: EscapeLockType): string {
  switch (type) {
    case 'code':
      return 'Código';
    case 'word':
      return 'Palabra clave';
    case 'order':
      return 'Secuencia';
    case 'match':
      return 'Conexiones';
  }
}

export function pluralizeEs(
  count: number,
  singular: string,
  plural: string,
): string {
  return count === 1 ? `1 ${singular}` : `${count} ${plural}`;
}

export function formatClockEscape(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationLabel(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return `${secs}s`;
  if (secs === 0) return `${mins} min`;
  return `${mins} min ${secs}s`;
}

export function normalizeTextAnswer(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[.,;:!?¿¡"'`´()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeCodeAnswer(raw: string): string {
  return raw.replace(/[\s\-_]/g, '').toUpperCase().trim();
}

export function safeImageUrl(raw: string | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\/[^\s]+$/i.test(trimmed)) return trimmed;
  if (
    /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(
      trimmed,
    )
  ) {
    return trimmed;
  }
  return null;
}

export interface LockCheckResult {
  ok: boolean;
  matchedCount?: number;
  totalCount?: number;
  message: string;
}

export function checkLockAttempt(
  lock: EscapeLock,
  attempt: EscapeLockSubmission,
): LockCheckResult {
  if (!attempt || attempt.type !== lock.type) {
    return { ok: false, message: 'El formato de la respuesta no coincide con el candado.' };
  }

  switch (lock.type) {
    case 'code': {
      if (attempt.type !== 'code') {
        return { ok: false, message: 'El formato de la respuesta no coincide con el candado.' };
      }
      const provided = normalizeCodeAnswer(attempt.value ?? '');
      const expected = normalizeCodeAnswer(lock.solution);
      if (!provided) {
        return { ok: false, message: 'Introduce un código antes de probar el candado.' };
      }
      if (provided === expected) {
        return { ok: true, message: 'Candado abierto. El código es correcto.' };
      }
      return { ok: false, message: 'Código incorrecto. Revisa la pista y vuelve a intentarlo.' };
    }

    case 'word': {
      if (attempt.type !== 'word') {
        return { ok: false, message: 'El formato de la respuesta no coincide con el candado.' };
      }
      const provided = normalizeTextAnswer(attempt.value ?? '');
      if (!provided) {
        return { ok: false, message: 'Escribe una palabra o frase antes de comprobar.' };
      }
      const matches = lock.acceptedAnswers.some(
        (ans) => normalizeTextAnswer(ans) === provided,
      );
      if (matches) {
        return { ok: true, message: 'Candado abierto. Respuesta correcta.' };
      }
      return { ok: false, message: 'No es la palabra clave. Comprueba el enunciado o pide una pista.' };
    }

    case 'order': {
      if (attempt.type !== 'order') {
        return { ok: false, message: 'El formato de la respuesta no coincide con el candado.' };
      }
      const expectedIds = lock.items.map((it) => it.id);
      const submittedIds = Array.isArray(attempt.orderedIds) ? attempt.orderedIds : [];
      if (
        submittedIds.length !== expectedIds.length ||
        new Set(submittedIds).size !== expectedIds.length ||
        !expectedIds.every((id) => submittedIds.includes(id))
      ) {
        return { ok: false, message: 'Debes ordenar todos los elementos sin repetir ninguno.' };
      }
      let matched = 0;
      for (let i = 0; i < expectedIds.length; i++) {
        if (submittedIds[i] === expectedIds[i]) matched += 1;
      }
      if (matched === expectedIds.length) {
        return {
          ok: true,
          matchedCount: matched,
          totalCount: expectedIds.length,
          message: 'Candado abierto. La secuencia está en el orden exacto.',
        };
      }
      return {
        ok: false,
        matchedCount: matched,
        totalCount: expectedIds.length,
        message: `${matched} de ${expectedIds.length} elementos en su posición correcta. Ajusta el orden y vuelve a probar.`,
      };
    }

    case 'match': {
      if (attempt.type !== 'match') {
        return { ok: false, message: 'El formato de la respuesta no coincide con el candado.' };
      }
      const links =
        attempt.links && typeof attempt.links === 'object' ? attempt.links : {};
      const pairIds = lock.pairs.map((p) => p.id);
      const missing = pairIds.filter((id) => !links[id]);
      if (missing.length > 0) {
        return {
          ok: false,
          message: 'Conecta todos los conceptos antes de comprobar el candado.',
        };
      }
      let matched = 0;
      for (const id of pairIds) {
        if (links[id] === id) matched += 1;
      }
      if (matched === pairIds.length) {
        return {
          ok: true,
          matchedCount: matched,
          totalCount: pairIds.length,
          message: 'Candado abierto. Todas las conexiones son correctas.',
        };
      }
      return {
        ok: false,
        matchedCount: matched,
        totalCount: pairIds.length,
        message: `${matched} de ${pairIds.length} parejas correctas. Revisa las conexiones y vuelve a intentarlo.`,
      };
    }
  }
}

export function computeTeamEffectiveTimeSec(
  elapsedSec: number,
  penaltySec: number,
): number {
  return Math.max(0, Math.round(elapsedSec) + Math.max(0, Math.round(penaltySec)));
}

export function computeTeamScore(params: {
  solvedCount: number;
  totalLocks: number;
  escaped: boolean;
  effectiveTimeSec: number;
  durationSec: number;
  failedAttempts: number;
  hintsUsed: number;
}): number {
  const {
    solvedCount,
    totalLocks,
    escaped,
    effectiveTimeSec,
    durationSec,
    failedAttempts,
    hintsUsed,
  } = params;
  if (totalLocks <= 0) return 0;
  const base = Math.round((solvedCount / totalLocks) * 700);
  const escapeBonus = escaped ? 150 : 0;
  const speedRatio =
    escaped && durationSec > 0
      ? Math.max(0, Math.min(1, 1 - effectiveTimeSec / (durationSec * 1.25)))
      : 0;
  const speedBonus = Math.round(speedRatio * 150);
  const penalty = failedAttempts * 15 + hintsUsed * 35;
  return Math.max(0, Math.min(1000, base + escapeBonus + speedBonus - penalty));
}

export function sortEscapeRanking(
  teams: EscapeTeamPublicDTO[],
): EscapeTeamPublicDTO[] {
  return [...teams].sort((a, b) => {
    if (a.escaped !== b.escaped) return a.escaped ? -1 : 1;
    if (a.escaped && b.escaped) {
      if (a.effectiveTimeSec !== b.effectiveTimeSec) {
        return a.effectiveTimeSec - b.effectiveTimeSec;
      }
    }
    if (b.solvedCount !== a.solvedCount) return b.solvedCount - a.solvedCount;
    if (b.score !== a.score) return b.score - a.score;
    if (a.totalPenaltySec !== b.totalPenaltySec) {
      return a.totalPenaltySec - b.totalPenaltySec;
    }
    return a.nombre.localeCompare(b.nombre, 'es');
  });
}

export function buildLockSolutionSummary(lock: EscapeLock): string {
  switch (lock.type) {
    case 'code':
      return lock.solution;
    case 'word':
      return lock.acceptedAnswers.join(' / ');
    case 'order':
      return lock.items.map((it, idx) => `${idx + 1}. ${it.label}`).join(' → ');
    case 'match':
      return lock.pairs.map((p) => `${p.left} ↔ ${p.right}`).join(' · ');
  }
}

export function buildSolutionReview(
  locks: EscapeLock[],
): EscapeLockSolutionDTO[] {
  return locks.map((lock, index) => ({
    lockId: lock.id,
    index,
    title: lock.title,
    type: lock.type,
    subject: lock.subject,
    prompt: lock.prompt,
    solutionSummary: buildLockSolutionSummary(lock),
    explanation: lock.explanation ?? '',
    hints: lock.hints.map((h) => ({ ...h })),
  }));
}

export function computeLockSummaries(
  locks: EscapeLock[],
  teams: EscapeTeamPublicDTO[],
): EscapeLockSummaryDTO[] {
  return locks.map((lock, index) => {
    let solvedBy = 0;
    let totalAttempts = 0;
    let totalWrongAttempts = 0;
    let totalHintsUsed = 0;
    const solvedTimes: number[] = [];

    for (const team of teams) {
      const ls = team.lockStates.find((s) => s.lockId === lock.id);
      if (!ls) continue;
      totalAttempts += ls.attempts;
      totalWrongAttempts += ls.wrongAttempts;
      totalHintsUsed += ls.hintsUsed;
      if (ls.solved) {
        solvedBy += 1;
        if (ls.solvedAtElapsedSec !== null) {
          solvedTimes.push(ls.solvedAtElapsedSec);
        }
      }
    }

    const avgSolvedSec =
      solvedTimes.length > 0
        ? Math.round(solvedTimes.reduce((acc, v) => acc + v, 0) / solvedTimes.length)
        : null;

    return {
      lockId: lock.id,
      index,
      title: lock.title,
      type: lock.type,
      subject: lock.subject,
      solvedBy,
      totalTeams: teams.length,
      totalAttempts,
      totalWrongAttempts,
      totalHintsUsed,
      avgSolvedSec,
    };
  });
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const guarded = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r;]/.test(guarded)) {
    return `"${guarded.replace(/"/g, '""')}"`;
  }
  return guarded;
}

export function generateEscapeCsv(
  pack: EscapePack,
  teams: EscapeTeamPublicDTO[],
): string {
  const ranked = sortEscapeRanking(teams);
  const lockHeaders = pack.locks.map(
    (lock, i) => `Candado ${i + 1}: ${lock.title}`,
  );
  const headers = [
    'Posición',
    'Equipo',
    'Estado',
    'Candados resueltos',
    'Total candados',
    'Fallos',
    'Pistas usadas',
    'Penalización (s)',
    'Tiempo efectivo',
    'Puntuación',
    ...lockHeaders,
  ];
  const rows = ranked.map((team, idx) => {
    const lockCells = pack.locks.map((lock) => {
      const ls = team.lockStates.find((s) => s.lockId === lock.id);
      if (!ls) return 'Pendiente';
      if (!ls.solved) {
        return ls.attempts > 0 ? `Bloqueado (${ls.wrongAttempts} fallos)` : 'Pendiente';
      }
      const timeLabel =
        ls.solvedAtElapsedSec !== null
          ? formatClockEscape(ls.solvedAtElapsedSec)
          : '—';
      return `Abierto (${timeLabel}, ${ls.wrongAttempts}f, ${ls.hintsUsed}p)`;
    });
    return [
      idx + 1,
      team.nombre,
      team.escaped ? 'Escapó' : 'En curso / Tiempo agotado',
      team.solvedCount,
      team.totalLocks,
      team.failedAttempts,
      team.hintsUsed,
      team.totalPenaltySec,
      formatClockEscape(team.effectiveTimeSec),
      team.score,
      ...lockCells,
    ];
  });

  return [headers, ...rows]
    .map((row) => row.map(escapeCsvCell).join(';'))
    .join('\r\n');
}

export function generateEscapeReport(
  pack: EscapePack,
  teams: EscapeTeamPublicDTO[],
  elapsedSec: number,
): string {
  const ranked = sortEscapeRanking(teams);
  const escapedCount = ranked.filter((t) => t.escaped).length;
  const summaries = computeLockSummaries(pack.locks, ranked);
  const lines: string[] = [
    `INFORME DE SALA DE ESCAPE — ${pack.title}`,
    `Asignatura: ${pack.subject}${pack.level ? ` · Nivel: ${pack.level}` : ''}`,
    `Tiempo transcurrido: ${formatClockEscape(elapsedSec)}`,
    `Equipos escapados: ${escapedCount} de ${ranked.length}`,
    '',
    'CLASIFICACIÓN FINAL',
    '-------------------',
  ];

  if (ranked.length === 0) {
    lines.push('No participaron equipos.');
  } else {
    ranked.forEach((t, idx) => {
      lines.push(
        `${idx + 1}. ${t.nombre} — ${t.escaped ? 'ESCAPÓ' : `${t.solvedCount}/${t.totalLocks} candados`} | Tiempo efectivo: ${formatClockEscape(t.effectiveTimeSec)} (penalización +${t.totalPenaltySec}s) | ${pluralizeEs(t.failedAttempts, 'fallo', 'fallos')} | ${pluralizeEs(t.hintsUsed, 'pista', 'pistas')} | ${t.score} pts`,
      );
    });
  }

  lines.push('', 'ESTADÍSTICA POR CANDADO', '-----------------------');
  summaries.forEach((s) => {
    const avg = s.avgSolvedSec !== null ? formatClockEscape(s.avgSolvedSec) : '—';
    lines.push(
      `Candado ${s.index + 1} (${lockTypeLabel(s.type)}) — ${s.title}: ${s.solvedBy}/${s.totalTeams} equipos · ${pluralizeEs(s.totalWrongAttempts, 'fallo', 'fallos')} · ${pluralizeEs(s.totalHintsUsed, 'pista', 'pistas')} · Media: ${avg}`,
    );
  });

  lines.push('', 'CLAVES Y EXPLICACIONES', '----------------------');
  pack.locks.forEach((lock, idx) => {
    lines.push(
      `${idx + 1}. ${lock.title} [${lockTypeLabel(lock.type)}] -> ${buildLockSolutionSummary(lock)}`,
    );
    if (lock.explanation) {
      lines.push(`   Explicación: ${lock.explanation}`);
    }
  });

  return lines.join('\n');
}
