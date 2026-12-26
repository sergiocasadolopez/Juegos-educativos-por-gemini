import type {
  OrdenClassifyOverlayRow,
  OrdenClassifyRound,
  OrdenConnectOverlayRow,
  OrdenConnectRound,
  OrdenOrderOverlayRow,
  OrdenOrderRound,
  OrdenPack,
  OrdenRound,
  OrdenRoundHistoryRecord,
  OrdenRoundOverlay,
  OrdenRoundType,
  OrdenSubmissionPayload,
  OrdenTeamPublicDTO,
  OrdenTimelineOverlayRow,
  OrdenTimelineRound,
} from './protocol';

export const ORDEN_DEFAULT_TIMER_SEC = 90;

export const ORDEN_TEAM_COLORS = [
  '#4F46E5',
  '#0284C7',
  '#059669',
  '#D97706',
  '#DC2626',
  '#7C3AED',
  '#0D9488',
  '#DB2777',
  '#2563EB',
  '#65A30D',
  '#EA580C',
  '#475569',
];

export function formatClockOrden(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function roundTypeLabel(type: OrdenRoundType): string {
  if (type === 'order') return 'Ordenar secuencia';
  if (type === 'classify') return 'Clasificar en categorías';
  if (type === 'connect') return 'Conectar pares';
  return 'Línea temporal real';
}

export function roundTypeShortLabel(type: OrdenRoundType): string {
  if (type === 'order') return 'Orden';
  if (type === 'classify') return 'Clasificar';
  if (type === 'connect') return 'Conectar';
  return 'Línea temporal';
}

/** Formats negative years as "a. C." and positive years cleanly. */
export function formatYearEs(year: number): string {
  const rounded = Math.round(year);
  if (rounded < 0) return `${Math.abs(rounded)} a. C.`;
  return String(rounded);
}

/**
 * Splits [startYear, endYear] into equal segments where each segment <= 50 years.
 * Returns ticks (length = segments + 1) and exact stepYears.
 */
export function buildTimelineTicks(
  startYear: number,
  endYear: number,
): { ticks: number[]; stepYears: number; segments: number } {
  const start = Number.isFinite(startYear) ? startYear : 0;
  const end = Number.isFinite(endYear) && endYear > start ? endYear : start + 50;
  const range = end - start;
  const segments = Math.max(1, Math.ceil(range / 50));
  const stepYears = range / segments;
  const ticks: number[] = [];
  for (let i = 0; i <= segments; i++) {
    ticks.push(start + stepYears * i);
  }
  // Ensure exact endpoint avoiding floating drift
  ticks[0] = start;
  ticks[ticks.length - 1] = end;
  return { ticks, stepYears, segments };
}

export function defaultToleranceForPeriod(startYear: number, endYear: number): number {
  const { stepYears } = buildTimelineTicks(startYear, endYear);
  return Math.max(2, Math.round(stepYears * 0.2));
}

export function isYearOnExactTick(year: number, ticks: number[]): boolean {
  return ticks.some((t) => Math.abs(t - year) < 0.001);
}

export function getEffectiveTimelineTolerance(
  round: OrdenTimelineRound,
  itemYear: number,
  ticks: number[],
  showDates: boolean,
): { onExactTick: boolean; effectiveTolerance: number } {
  const onExactTick = showDates && isYearOnExactTick(itemYear, ticks);
  return {
    onExactTick,
    effectiveTolerance: onExactTick ? 0 : Math.max(0, round.toleranceYears),
  };
}

export interface SubmissionValidationResult {
  valid: boolean;
  error?: string;
}

export function validateSubmission(
  round: OrdenRound,
  payload: unknown,
): SubmissionValidationResult {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, error: 'Respuesta vacía o no válida.' };
  }
  const obj = payload as Record<string, unknown>;
  if (obj.type !== round.type) {
    return { valid: false, error: 'El tipo de respuesta no coincide con el reto actual.' };
  }

  if (round.type === 'order') {
    if (!Array.isArray(obj.orderedIds)) {
      return { valid: false, error: 'Falta la secuencia de tarjetas.' };
    }
    const validIds = new Set(round.items.map((i) => i.id));
    if (obj.orderedIds.length !== round.items.length) {
      return { valid: false, error: 'Debes ordenar todas las tarjetas.' };
    }
    const seen = new Set<string>();
    for (const id of obj.orderedIds) {
      if (typeof id !== 'string' || !validIds.has(id) || seen.has(id)) {
        return { valid: false, error: 'La secuencia contiene tarjetas inválidas o duplicadas.' };
      }
      seen.add(id);
    }
    return { valid: true };
  }

  if (round.type === 'classify') {
    if (!obj.assignments || typeof obj.assignments !== 'object' || Array.isArray(obj.assignments)) {
      return { valid: false, error: 'Falta la clasificación de tarjetas.' };
    }
    const map = obj.assignments as Record<string, unknown>;
    const validItems = new Set(round.items.map((i) => i.id));
    const validCats = new Set(round.categories.map((c) => c.id));
    for (const [itemId, catId] of Object.entries(map)) {
      if (!validItems.has(itemId)) {
        return { valid: false, error: 'Hay una tarjeta que no pertenece a este reto.' };
      }
      if (typeof catId !== 'string' || !validCats.has(catId)) {
        return { valid: false, error: 'Categoría seleccionada no válida.' };
      }
    }
    if (Object.keys(map).length < round.items.length) {
      return { valid: false, error: 'Clasifica todas las tarjetas antes de enviar.' };
    }
    return { valid: true };
  }

  if (round.type === 'timeline') {
    if (!obj.placements || typeof obj.placements !== 'object' || Array.isArray(obj.placements)) {
      return { valid: false, error: 'Faltan las posiciones de los eventos en la línea.' };
    }
    const map = obj.placements as Record<string, unknown>;
    const validIds = new Set(round.items.map((i) => i.id));
    for (const [itemId, val] of Object.entries(map)) {
      if (!validIds.has(itemId)) {
        return { valid: false, error: 'Hay un evento que no pertenece a este reto.' };
      }
      if (typeof val !== 'number' || !Number.isFinite(val)) {
        return { valid: false, error: 'La posición de un evento no es válida.' };
      }
      if (val < round.startYear || val > round.endYear) {
        return {
          valid: false,
          error: `Todas las fechas deben situarse entre ${formatYearEs(round.startYear)} y ${formatYearEs(round.endYear)}.`,
        };
      }
    }
    if (Object.keys(map).length < round.items.length) {
      return { valid: false, error: 'Coloca todos los eventos sobre la línea antes de enviar.' };
    }
    return { valid: true };
  }

  if (!obj.links || typeof obj.links !== 'object' || Array.isArray(obj.links)) {
    return { valid: false, error: 'Faltan las conexiones seleccionadas.' };
  }
  const map = obj.links as Record<string, unknown>;
  const validPairIds = new Set(round.pairs.map((p) => p.id));
  for (const [leftId, rightId] of Object.entries(map)) {
    if (!validPairIds.has(leftId) || typeof rightId !== 'string' || !validPairIds.has(rightId)) {
      return { valid: false, error: 'Una de las conexiones no pertenece a este reto.' };
    }
  }
  if (Object.keys(map).length < round.pairs.length) {
    return { valid: false, error: 'Conecta todos los elementos antes de enviar.' };
  }
  return { valid: true };
}

export interface ScoreResult {
  score: number;
  exactMatches: number;
  totalItems: number;
  itemResults: Record<string, boolean>;
}

/**
 * Scores an ordering round 0–100:
 * 70% exact position accuracy + 30% relative pairwise order accuracy (Kendall).
 */
export function scoreOrderRound(
  round: OrdenOrderRound,
  orderedIds: string[],
): ScoreResult {
  const n = round.items.length;
  const correctPos = new Map<string, number>();
  round.items.forEach((item, idx) => correctPos.set(item.id, idx));

  const itemResults: Record<string, boolean> = {};
  let exactMatches = 0;

  for (let i = 0; i < n; i++) {
    const id = round.items[i].id;
    const isExact = orderedIds[i] === id;
    itemResults[id] = isExact;
    if (isExact) exactMatches++;
  }

  if (n < 2) {
    return {
      score: exactMatches === n ? 100 : 0,
      exactMatches,
      totalItems: n,
      itemResults,
    };
  }

  let concordant = 0;
  let totalPairs = 0;
  for (let i = 0; i < orderedIds.length; i++) {
    const posI = correctPos.get(orderedIds[i]);
    if (posI === undefined) continue;
    for (let j = i + 1; j < orderedIds.length; j++) {
      const posJ = correctPos.get(orderedIds[j]);
      if (posJ === undefined) continue;
      totalPairs++;
      if (posI < posJ) concordant++;
    }
  }

  const exactRatio = exactMatches / n;
  const pairRatio = totalPairs > 0 ? concordant / totalPairs : 0;
  const score = Math.round((exactRatio * 0.7 + pairRatio * 0.3) * 100);

  return {
    score,
    exactMatches,
    totalItems: n,
    itemResults,
  };
}

export function scoreClassifyRound(
  round: OrdenClassifyRound,
  assignments: Record<string, string>,
): ScoreResult {
  const n = round.items.length;
  const itemResults: Record<string, boolean> = {};
  let exactMatches = 0;
  for (const item of round.items) {
    const ok = assignments[item.id] === item.categoryId;
    itemResults[item.id] = ok;
    if (ok) exactMatches++;
  }
  const score = n > 0 ? Math.round((exactMatches / n) * 100) : 0;
  return { score, exactMatches, totalItems: n, itemResults };
}

export function scoreConnectRound(
  round: OrdenConnectRound,
  links: Record<string, string>,
): ScoreResult {
  const n = round.pairs.length;
  const itemResults: Record<string, boolean> = {};
  let exactMatches = 0;
  for (const pair of round.pairs) {
    const ok = links[pair.id] === pair.id;
    itemResults[pair.id] = ok;
    if (ok) exactMatches++;
  }
  const score = n > 0 ? Math.round((exactMatches / n) * 100) : 0;
  return { score, exactMatches, totalItems: n, itemResults };
}

export interface TimelineItemScore {
  score: number;
  actualYear: number;
  submittedYear: number;
  signedError: number;
  absError: number;
  onExactTick: boolean;
  effectiveTolerance: number;
  withinMargin: boolean;
}

export function scoreTimelineItem(
  round: OrdenTimelineRound,
  actualYear: number,
  submittedYear: number,
  ticks: number[],
  stepYears: number,
  showDates: boolean,
): TimelineItemScore {
  const { onExactTick, effectiveTolerance } = getEffectiveTimelineTolerance(
    round,
    actualYear,
    ticks,
    showDates,
  );
  const roundedSub = Math.round(submittedYear);
  const signedError = roundedSub - Math.round(actualYear);
  const absError = Math.abs(signedError);
  const withinMargin = absError <= effectiveTolerance;

  let score = 0;
  if (withinMargin) {
    score = 100;
  } else {
    const range = Math.max(1, round.endYear - round.startYear);
    const falloff = Math.max(stepYears * 2, range * 0.35);
    const excess = absError - effectiveTolerance;
    score = Math.max(0, Math.round(100 * (1 - excess / falloff)));
  }

  return {
    score,
    actualYear: Math.round(actualYear),
    submittedYear: roundedSub,
    signedError,
    absError,
    onExactTick,
    effectiveTolerance,
    withinMargin,
  };
}

export function scoreTimelineRound(
  round: OrdenTimelineRound,
  placements: Record<string, number>,
  showDatesOverride?: boolean,
): ScoreResult & { perItem: Record<string, TimelineItemScore> } {
  const showDates = showDatesOverride ?? round.showDates;
  const { ticks, stepYears } = buildTimelineTicks(round.startYear, round.endYear);
  const n = round.items.length;
  const itemResults: Record<string, boolean> = {};
  const perItem: Record<string, TimelineItemScore> = {};
  let exactMatches = 0;
  let scoreSum = 0;

  for (const item of round.items) {
    const placed = placements[item.id];
    if (typeof placed !== 'number' || !Number.isFinite(placed)) {
      itemResults[item.id] = false;
      continue;
    }
    const detail = scoreTimelineItem(round, item.year, placed, ticks, stepYears, showDates);
    perItem[item.id] = detail;
    itemResults[item.id] = detail.withinMargin;
    if (detail.withinMargin) exactMatches++;
    scoreSum += detail.score;
  }

  const score = n > 0 ? Math.round(scoreSum / n) : 0;
  return { score, exactMatches, totalItems: n, itemResults, perItem };
}

export function scoreRoundSubmission(
  round: OrdenRound,
  submission: OrdenSubmissionPayload | null,
  showDatesOverride?: boolean,
): ScoreResult {
  if (!submission) {
    const total =
      round.type === 'connect' ? round.pairs.length : round.items.length;
    const itemResults: Record<string, boolean> = {};
    const ids =
      round.type === 'connect'
        ? round.pairs.map((p) => p.id)
        : round.items.map((i) => i.id);
    for (const id of ids) itemResults[id] = false;
    return { score: 0, exactMatches: 0, totalItems: total, itemResults };
  }

  if (round.type === 'order' && submission.type === 'order') {
    return scoreOrderRound(round, submission.orderedIds);
  }
  if (round.type === 'classify' && submission.type === 'classify') {
    return scoreClassifyRound(round, submission.assignments);
  }
  if (round.type === 'connect' && submission.type === 'connect') {
    return scoreConnectRound(round, submission.links);
  }
  if (round.type === 'timeline' && submission.type === 'timeline') {
    const { score, exactMatches, totalItems, itemResults } = scoreTimelineRound(
      round,
      submission.placements,
      showDatesOverride,
    );
    return { score, exactMatches, totalItems, itemResults };
  }
  return scoreRoundSubmission(round, null);
}

export function computeFeedbackLine(score: number, type: OrdenRoundType, submitted: boolean): string {
  if (!submitted) return 'No enviaste respuesta antes de cerrarse la ronda.';
  if (score === 100) {
    if (type === 'order') return 'Secuencia exacta: colocaste todas las tarjetas en su lugar correcto.';
    if (type === 'classify') return 'Clasificación perfecta: todas las tarjetas en su categoría.';
    if (type === 'timeline') return 'Precisión total: todos los eventos cayeron en su fecha o dentro del margen.';
    return 'Conexiones exactas: relacionaste todas las parejas sin fallos.';
  }
  if (score >= 70) {
    if (type === 'order') return 'Muy buen orden general; revisa en el proyector el cruce concreto que falló.';
    if (type === 'classify') return 'Casi todo bien clasificado; fíjate en los elementos límite entre categorías.';
    if (type === 'timeline') return 'Muy buena estimación cronológica; revisa en la línea los eventos que se desviaron más.';
    return 'Buena lectura de las relaciones; repasa el par que se cruzó.';
  }
  if (score >= 40) {
    return 'Acierto parcial: compara tu propuesta con la superposición de la clase para afinar el criterio.';
  }
  return 'Ronda exigente: aprovecha la explicación del profesor para fijar el patrón clave.';
}

export function aggregateRoundOverlay(
  round: OrdenRound,
  submissions: { submission: OrdenSubmissionPayload | null; score: number }[],
  showDatesOverride?: boolean,
): OrdenRoundOverlay {
  const validSubs = submissions.filter((s) => s.submission !== null);
  const totalResponses = validSubs.length;
  const avgScore =
    totalResponses > 0
      ? Math.round(validSubs.reduce((acc, s) => acc + s.score, 0) / totalResponses)
      : 0;

  if (round.type === 'order') {
    const n = round.items.length;
    const rows: OrdenOrderOverlayRow[] = round.items.map((item, correctPos) => {
      const slotCounts = Array<number>(n).fill(0);
      for (const s of validSubs) {
        if (s.submission?.type !== 'order') continue;
        const pos = s.submission.orderedIds.indexOf(item.id);
        if (pos >= 0 && pos < n) slotCounts[pos]++;
      }
      const slotPcts = slotCounts.map((c) =>
        totalResponses > 0 ? Math.round((c / totalResponses) * 100) : 0,
      );
      let mostCommonWrongSlot: number | null = null;
      let mostCommonWrongCount = 0;
      for (let slot = 0; slot < n; slot++) {
        if (slot === correctPos) continue;
        if (slotCounts[slot] > mostCommonWrongCount) {
          mostCommonWrongCount = slotCounts[slot];
          mostCommonWrongSlot = slot;
        }
      }
      return {
        itemId: item.id,
        label: item.label,
        correctPosition: correctPos,
        slotCounts,
        slotPcts,
        correctPct: slotPcts[correctPos] ?? 0,
        mostCommonWrongSlot,
        mostCommonWrongPct:
          totalResponses > 0 ? Math.round((mostCommonWrongCount / totalResponses) * 100) : 0,
      };
    });

    const worstWrong = [...rows]
      .filter((r) => r.mostCommonWrongSlot !== null && r.mostCommonWrongPct >= 20)
      .sort((a, b) => b.mostCommonWrongPct - a.mostCommonWrongPct)[0];

    const topMisconception = worstWrong
      ? `El ${worstWrong.mostCommonWrongPct} % colocó «${worstWrong.label}» en la posición ${worstWrong.mostCommonWrongSlot! + 1} en lugar de la ${worstWrong.correctPosition + 1}.`
      : null;

    const discussionPrompt =
      totalResponses === 0
        ? 'Aún no hay respuestas registradas; repasad juntos el criterio de ordenación.'
        : avgScore === 100
          ? 'Pleno de la clase: ¿qué pista o criterio os permitió asegurar el orden tan rápido?'
          : worstWrong
            ? `¿Por qué creéis que tantos equipos situaron «${worstWrong.label}» en la posición ${worstWrong.mostCommonWrongSlot! + 1}?`
            : 'Comparad las columnas con más dispersión: ¿qué dos elementos os costó más distinguir?';

    return {
      type: 'order',
      totalResponses,
      avgScore,
      rows,
      correctOrder: round.items.map((i) => ({ id: i.id, label: i.label })),
      topMisconception,
      discussionPrompt,
    };
  }

  if (round.type === 'classify') {
    const catLabelMap = new Map(round.categories.map((c) => [c.id, c.label]));
    const rows: OrdenClassifyOverlayRow[] = round.items.map((item) => {
      const categoryCounts: Record<string, number> = {};
      for (const c of round.categories) categoryCounts[c.id] = 0;
      for (const s of validSubs) {
        if (s.submission?.type !== 'classify') continue;
        const chosen = s.submission.assignments[item.id];
        if (chosen && chosen in categoryCounts) {
          categoryCounts[chosen]++;
        }
      }
      const categoryPcts: Record<string, number> = {};
      for (const c of round.categories) {
        categoryPcts[c.id] =
          totalResponses > 0
            ? Math.round((categoryCounts[c.id] / totalResponses) * 100)
            : 0;
      }
      let mostCommonWrongCatId: string | null = null;
      let mostCommonWrongCount = 0;
      for (const c of round.categories) {
        if (c.id === item.categoryId) continue;
        if (categoryCounts[c.id] > mostCommonWrongCount) {
          mostCommonWrongCount = categoryCounts[c.id];
          mostCommonWrongCatId = c.id;
        }
      }
      return {
        itemId: item.id,
        label: item.label,
        correctCategoryId: item.categoryId,
        correctCategoryLabel: catLabelMap.get(item.categoryId) ?? '',
        categoryCounts,
        categoryPcts,
        correctPct: categoryPcts[item.categoryId] ?? 0,
        mostCommonWrongCategoryLabel: mostCommonWrongCatId
          ? catLabelMap.get(mostCommonWrongCatId) ?? null
          : null,
        mostCommonWrongPct:
          totalResponses > 0 ? Math.round((mostCommonWrongCount / totalResponses) * 100) : 0,
      };
    });

    const worstWrong = [...rows]
      .filter((r) => r.mostCommonWrongCategoryLabel && r.mostCommonWrongPct >= 20)
      .sort((a, b) => b.mostCommonWrongPct - a.mostCommonWrongPct)[0];

    const topMisconception = worstWrong
      ? `El ${worstWrong.mostCommonWrongPct} % clasificó «${worstWrong.label}» en «${worstWrong.mostCommonWrongCategoryLabel}» en lugar de «${worstWrong.correctCategoryLabel}».`
      : null;

    const discussionPrompt =
      totalResponses === 0
        ? 'No se enviaron respuestas; repasad la regla que define cada categoría.'
        : avgScore === 100
          ? 'Todos los equipos clasificaron sin errores: proponed un nuevo ejemplo frontera para comprobarlo.'
          : worstWrong
            ? `¿Qué rasgo hace que «${worstWrong.label}» pertenezca a «${worstWrong.correctCategoryLabel}» y no a «${worstWrong.mostCommonWrongCategoryLabel}»?`
            : 'Revisad las tarjetas con menos del 75 % de acierto: ¿qué criterio evita la duda?';

    return {
      type: 'classify',
      totalResponses,
      avgScore,
      categories: round.categories.map((c) => ({ ...c })),
      rows,
      topMisconception,
      discussionPrompt,
    };
  }

  if (round.type === 'timeline') {
    const showDates = showDatesOverride ?? round.showDates;
    const { ticks, stepYears } = buildTimelineTicks(round.startYear, round.endYear);
    const rows: OrdenTimelineOverlayRow[] = round.items.map((item) => {
      const { onExactTick, effectiveTolerance } = getEffectiveTimelineTolerance(
        round,
        item.year,
        ticks,
        showDates,
      );
      const submittedYears: number[] = [];
      let scoreAcc = 0;
      for (const s of validSubs) {
        if (s.submission?.type !== 'timeline') continue;
        const val = s.submission.placements[item.id];
        if (typeof val !== 'number' || !Number.isFinite(val)) continue;
        const detail = scoreTimelineItem(round, item.year, val, ticks, stepYears, showDates);
        submittedYears.push(detail.submittedYear);
        scoreAcc += detail.score;
      }
      const count = submittedYears.length;
      const avgSubmittedYear =
        count > 0
          ? Math.round(submittedYears.reduce((a, b) => a + b, 0) / count)
          : null;
      const avgSignedError =
        avgSubmittedYear !== null ? avgSubmittedYear - Math.round(item.year) : null;
      const avgAbsError =
        count > 0
          ? Math.round(
              submittedYears.reduce((a, y) => a + Math.abs(y - Math.round(item.year)), 0) / count,
            )
          : null;
      return {
        itemId: item.id,
        label: item.label,
        actualYear: Math.round(item.year),
        onExactTick,
        effectiveTolerance,
        avgSubmittedYear,
        avgAbsError,
        avgSignedError,
        avgScore: count > 0 ? Math.round(scoreAcc / count) : 0,
        submittedYears,
      };
    });

    const worst = [...rows]
      .filter((r) => r.avgAbsError !== null && r.avgAbsError > r.effectiveTolerance)
      .sort((a, b) => (b.avgAbsError ?? 0) - (a.avgAbsError ?? 0))[0];

    const topMisconception = worst
      ? `Mayor desvío en «${worst.label}» (${formatYearEs(worst.actualYear)}): la clase lo situó unos ${worst.avgAbsError} años ${
          (worst.avgSignedError ?? 0) >= 0 ? 'más tarde' : 'antes'
        } de media.`
      : null;

    const discussionPrompt =
      totalResponses === 0
        ? 'No se enviaron estimaciones; situad juntos cada evento sobre la escala.'
        : avgScore >= 95
          ? 'Precisión extraordinaria de toda la clase: ¿qué referencias de la línea usasteis para orientaros?'
          : worst
            ? `¿Qué hecho cercano nos ayuda a recordar que «${worst.label}» ocurrió en ${formatYearEs(worst.actualYear)} y no en ${formatYearEs(worst.avgSubmittedYear ?? worst.actualYear)}?`
            : 'Observad los puntos de cada equipo: ¿en qué evento hubo mayor dispersión?';

    return {
      type: 'timeline',
      totalResponses,
      avgScore,
      startYear: round.startYear,
      endYear: round.endYear,
      ticks,
      stepYears,
      showDates,
      toleranceYears: round.toleranceYears,
      rows,
      topMisconception,
      discussionPrompt,
    };
  }

  const rightLabelMap = new Map(round.pairs.map((p) => [p.id, p.right]));
  const rows: OrdenConnectOverlayRow[] = round.pairs.map((pair) => {
    const targetCounts: Record<string, number> = {};
    for (const p of round.pairs) targetCounts[p.id] = 0;
    for (const s of validSubs) {
      if (s.submission?.type !== 'connect') continue;
      const chosen = s.submission.links[pair.id];
      if (chosen && chosen in targetCounts) {
        targetCounts[chosen]++;
      }
    }
    const targetPcts: Record<string, number> = {};
    for (const p of round.pairs) {
      targetPcts[p.id] =
        totalResponses > 0 ? Math.round((targetCounts[p.id] / totalResponses) * 100) : 0;
    }
    let mostCommonWrongId: string | null = null;
    let mostCommonWrongCount = 0;
    for (const p of round.pairs) {
      if (p.id === pair.id) continue;
      if (targetCounts[p.id] > mostCommonWrongCount) {
        mostCommonWrongCount = targetCounts[p.id];
        mostCommonWrongId = p.id;
      }
    }
    return {
      pairId: pair.id,
      left: pair.left,
      correctRight: pair.right,
      targetCounts,
      targetPcts,
      correctPct: targetPcts[pair.id] ?? 0,
      mostCommonWrongRightLabel: mostCommonWrongId
        ? rightLabelMap.get(mostCommonWrongId) ?? null
        : null,
      mostCommonWrongPct:
        totalResponses > 0 ? Math.round((mostCommonWrongCount / totalResponses) * 100) : 0,
    };
  });

  const worstWrong = [...rows]
    .filter((r) => r.mostCommonWrongRightLabel && r.mostCommonWrongPct >= 20)
    .sort((a, b) => b.mostCommonWrongPct - a.mostCommonWrongPct)[0];

  const topMisconception = worstWrong
    ? `El ${worstWrong.mostCommonWrongPct} % unió «${worstWrong.left}» con «${worstWrong.mostCommonWrongRightLabel}» en vez de «${worstWrong.correctRight}».`
    : null;

  const discussionPrompt =
    totalResponses === 0
      ? 'No se enviaron respuestas; repasad cada relación paso a paso.'
      : avgScore === 100
        ? 'Conexiones impecables en toda la clase: ¿cuál diríais que es la relación más fácil de confundir?'
        : worstWrong
          ? `¿Por qué es fácil confundir «${worstWrong.left}» con «${worstWrong.mostCommonWrongRightLabel}»?`
          : 'Revisad las parejas con menor porcentaje de acierto y buscád una regla mnemotécnica.';

  return {
    type: 'connect',
    totalResponses,
    avgScore,
    rightItems: round.pairs.map((p) => ({ id: p.id, label: p.right })),
    rows,
    topMisconception,
    discussionPrompt,
  };
}

function csvCell(val: string | number): string {
  const s = String(val).replace(/\r?\n/g, ' ');
  if (s.includes(';') || s.includes('"')) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function generateOrdenCsv(
  pack: OrdenPack,
  teams: OrdenTeamPublicDTO[],
  history: OrdenRoundHistoryRecord[],
): string {
  const header = [
    'Posicion',
    'Equipo',
    'Puntuacion_total',
    'Media_pct',
    'Rondas_enviadas',
    'Rondas_perfectas',
    ...history.map((h) => `R${h.roundIdx + 1}_${h.type}`),
  ];
  const ranking = [...teams].sort(
    (a, b) =>
      b.totalScore - a.totalScore ||
      b.perfectRounds - a.perfectRounds ||
      a.nombre.localeCompare(b.nombre),
  );
  const rows: string[] = [header.map(csvCell).join(';')];
  ranking.forEach((team, idx) => {
    const perRound = history.map((h) => {
      const rec = h.teamResults.find((tr) => tr.teamId === team.id);
      return rec ? rec.score : 0;
    });
    rows.push(
      [
        idx + 1,
        team.nombre,
        team.totalScore,
        team.avgScore,
        team.roundsSubmitted,
        team.perfectRounds,
        ...perRound,
      ]
        .map(csvCell)
        .join(';'),
    );
  });

  rows.push('');
  rows.push(
    ['Resumen_reto', 'Tipo', 'Asignatura', 'Respuestas', 'Media_clase_pct', 'Error_comun']
      .map(csvCell)
      .join(';'),
  );
  for (const h of history) {
    rows.push(
      [
        h.title,
        roundTypeLabel(h.type),
        h.subject,
        h.overlay.totalResponses,
        h.overlay.avgScore,
        h.overlay.topMisconception ?? 'Sin error dominante',
      ]
        .map(csvCell)
        .join(';'),
    );
  }

  // Keep unused reference clean in case pack metadata is useful later
  void pack;
  return `\uFEFF${rows.join('\n')}`;
}

export function generateOrdenReport(
  pack: OrdenPack,
  teams: OrdenTeamPublicDTO[],
  history: OrdenRoundHistoryRecord[],
): string {
  const lines: string[] = [];
  lines.push('======================================================');
  lines.push('  LÍNEA DE ORDEN Y CONEXIONES — INFORME DE SESIÓN');
  lines.push('======================================================');
  lines.push(`Paquete: ${pack.title}`);
  lines.push(`Asignatura: ${pack.subject}${pack.level ? ` · ${pack.level}` : ''}`);
  lines.push(`Retos completados: ${history.length} / ${pack.rounds.length}`);
  lines.push('');

  lines.push('--- CLASIFICACIÓN FINAL ---');
  const ranking = [...teams].sort(
    (a, b) =>
      b.totalScore - a.totalScore ||
      b.perfectRounds - a.perfectRounds ||
      a.nombre.localeCompare(b.nombre),
  );
  if (ranking.length === 0) {
    lines.push('Sin equipos registrados.');
  } else {
    ranking.forEach((t, idx) => {
      lines.push(
        `${idx + 1}. ${t.nombre} — ${t.totalScore} pts (media: ${t.avgScore} %, perfectas: ${t.perfectRounds}/${history.length})`,
      );
    });
  }

  lines.push('');
  lines.push('--- ANÁLISIS POR RETO ---');
  for (const h of history) {
    lines.push('');
    lines.push(
      `Reto ${h.roundIdx + 1}: ${h.title} [${roundTypeLabel(h.type)} · ${h.subject}]`,
    );
    lines.push(`Consigna: ${h.prompt}`);
    lines.push(
      `Participación: ${h.overlay.totalResponses} equipos · Media de clase: ${h.overlay.avgScore} %`,
    );
    if (h.overlay.topMisconception) {
      lines.push(`Error más frecuente: ${h.overlay.topMisconception}`);
    }
    if (h.explanation) {
      lines.push(`Explicación: ${h.explanation}`);
    }
  }

  return lines.join('\n');
}
