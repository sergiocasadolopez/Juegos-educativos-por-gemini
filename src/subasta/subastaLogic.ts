import type {
  SubastaLeaderboardEntryDTO,
  SubastaLeaderboardsDTO,
  SubastaLot,
  SubastaLotTier,
  SubastaPack,
  SubastaRoomConfigDTO,
  SubastaRound,
  SubastaRoundTeamRecord,
  SubastaRoundType,
  SubastaSubmission,
  SubastaTeamPublicDTO,
} from './protocol.ts';

export const SUBASTA_DEFAULT_CONFIG: SubastaRoomConfigDTO = {
  startingBudget: 1000,
  rewardDefault: 600,
  penaltyDefault: 200,
  bidIncrement: 50,
  auctionDurationSec: 120,
  solvingDurationSec: 120,
  blindMode: 'hide_identity',
  showLotTiers: true,
  pedagogicalPause: true,
  autoCloseAllSubmitted: true,
  currencySymbol: '€',
};

export const SUBASTA_TEAM_COLORS = [
  '#9F1239',
  '#0284C7',
  '#059669',
  '#B45309',
  '#4F46E5',
  '#0F766E',
  '#7C3AED',
  '#DC2626',
  '#0369A1',
  '#CA8A04',
];

export const ALL_SUBASTA_ROUND_TYPES: SubastaRoundType[] = [
  'choice',
  'multiselect',
  'number',
  'word',
  'fill',
  'order',
  'match',
  'manual',
];

export function roundTypeLabel(type: SubastaRoundType): string {
  switch (type) {
    case 'choice':
      return 'Opción múltiple';
    case 'multiselect':
      return 'Selección múltiple';
    case 'number':
      return 'Cálculo numérico';
    case 'word':
      return 'Palabra clave';
    case 'fill':
      return 'Completar huecos';
    case 'order':
      return 'Secuencia en orden';
    case 'match':
      return 'Conectar parejas';
    case 'manual':
      return 'Evaluación del profesor';
  }
}

export function lotTierLabel(tier: SubastaLotTier): string {
  switch (tier) {
    case 'direct':
      return 'Directo';
    case 'intermediate':
      return 'Intermedio';
    case 'indirect':
      return 'Indirecto';
  }
}

export function fmtMoney(value: number, symbol = '€'): string {
  const safe = Math.round(Number.isFinite(value) ? value : 0);
  const abs = Math.abs(safe).toLocaleString('es-ES');
  const sign = safe < 0 ? '−' : '';
  return `${sign}${abs} ${symbol}`.trim();
}

export function fmtPct(value: number): string {
  if (!Number.isFinite(value)) return '0,0 %';
  const rounded = Math.round(value * 10) / 10;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toLocaleString('es-ES', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} %`;
}

export function formatClockSubasta(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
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

export function parseDecimalNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!cleaned) return null;
  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function splitFillTemplate(template: string): {
  segments: string[];
  blankCount: number;
} {
  const segments = template.split(/\{\{[^}]*\}\}/g);
  return {
    segments,
    blankCount: Math.max(0, segments.length - 1),
  };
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

export function getRoundReward(round: SubastaRound, config: SubastaRoomConfigDTO): number {
  return typeof round.reward === 'number' && Number.isFinite(round.reward) && round.reward >= 0
    ? Math.round(round.reward)
    : config.rewardDefault;
}

export function getRoundPenalty(round: SubastaRound, config: SubastaRoomConfigDTO): number {
  return typeof round.penalty === 'number' && Number.isFinite(round.penalty) && round.penalty >= 0
    ? Math.round(round.penalty)
    : config.penaltyDefault;
}

export interface LotBidState {
  lotId: string;
  startingBid: number;
  leaderTeamId: string | null;
  leaderBid: number;
  bidCount: number;
  /** Última puja realizada por cada equipo (para mostrarle su propio importe si fue superada) */
  lastBidByTeam: Record<string, number>;
}

export function initLotBidStates(lots: SubastaLot[]): Record<string, LotBidState> {
  const out: Record<string, LotBidState> = {};
  for (const lot of lots) {
    out[lot.id] = {
      lotId: lot.id,
      startingBid: Math.max(0, Math.round(lot.startingBid)),
      leaderTeamId: null,
      leaderBid: 0,
      bidCount: 0,
      lastBidByTeam: {},
    };
  }
  return out;
}

export function computeTeamReserved(
  bidStates: Record<string, LotBidState>,
  teamId: string,
): number {
  let sum = 0;
  for (const st of Object.values(bidStates)) {
    if (st.leaderTeamId === teamId) {
      sum += st.leaderBid;
    }
  }
  return sum;
}

export function getMinBidForLot(
  state: LotBidState,
  bidIncrement: number,
): number {
  if (!state.leaderTeamId) {
    return state.startingBid;
  }
  return state.leaderBid + Math.max(1, Math.round(bidIncrement));
}

export interface PlaceBlindBidResult {
  ok: boolean;
  error?: string;
  status?: 'winning' | 'still_outbid';
  outbidTeamId?: string | null;
  previousLeaderBid?: number;
  newMinNextBid?: number;
}

/**
 * Aplica una puja ciega validando saldo disponible, mínimo y retención de presupuesto.
 * En modo `hide_price_and_identity`, si el equipo puja >= startingBid pero no supera
 * la puja oculta actual, no le revela la cifra exacta: solo le indica que sigue superada.
 */
export function applyBlindBid(params: {
  bidStates: Record<string, LotBidState>;
  lotId: string;
  teamId: string;
  teamCash: number;
  amount: number;
  bidIncrement: number;
  blindMode: SubastaRoomConfigDTO['blindMode'];
}): PlaceBlindBidResult {
  const { bidStates, lotId, teamId, teamCash, bidIncrement, blindMode } = params;
  const amount = Math.round(params.amount);
  const state = bidStates[lotId];
  if (!state) {
    return { ok: false, error: 'El lote no existe en esta ronda.' };
  }
  if (!Number.isFinite(amount) || amount < 0) {
    return { ok: false, error: 'Introduce una cantidad válida.' };
  }

  const currentReserved = computeTeamReserved(bidStates, teamId);
  const currentlyLeadingThisLot = state.leaderTeamId === teamId;
  const reservedElsewhere = currentReserved - (currentlyLeadingThisLot ? state.leaderBid : 0);
  const availableForThisLot = Math.max(0, teamCash - reservedElsewhere);

  if (amount > availableForThisLot) {
    return {
      ok: false,
      error: `Presupuesto disponible insuficiente (máximo ${availableForThisLot}).`,
    };
  }

  if (currentlyLeadingThisLot) {
    const minRaise = state.leaderBid + Math.max(1, Math.round(bidIncrement));
    if (amount < minRaise) {
      return {
        ok: false,
        error: `Ya lideras este lote. Para subir tu puja, introduce al menos ${minRaise}.`,
      };
    }
    state.leaderBid = amount;
    state.bidCount += 1;
    state.lastBidByTeam[teamId] = amount;
    return {
      ok: true,
      status: 'winning',
      outbidTeamId: null,
      newMinNextBid: getMinBidForLot(state, bidIncrement),
    };
  }

  if (!state.leaderTeamId) {
    if (amount < state.startingBid) {
      return {
        ok: false,
        error: `La puja inicial mínima es ${state.startingBid}.`,
      };
    }
    state.leaderTeamId = teamId;
    state.leaderBid = amount;
    state.bidCount += 1;
    state.lastBidByTeam[teamId] = amount;
    return {
      ok: true,
      status: 'winning',
      outbidTeamId: null,
      newMinNextBid: getMinBidForLot(state, bidIncrement),
    };
  }

  // Hay otro líder actualmente
  const minNeeded = getMinBidForLot(state, bidIncrement);
  if (blindMode === 'hide_price_and_identity') {
    if (amount < state.startingBid) {
      return {
        ok: false,
        error: `La puja mínima de salida es ${state.startingBid}.`,
      };
    }
    state.lastBidByTeam[teamId] = amount;
    state.bidCount += 1;
    if (amount < minNeeded) {
      return {
        ok: true,
        status: 'still_outbid',
        outbidTeamId: null,
      };
    }
  } else if (amount < minNeeded) {
    return {
      ok: false,
      error: `Tu puja debe ser al menos ${minNeeded} para superar la puja actual.`,
    };
  }

  const prevLeaderId = state.leaderTeamId;
  const prevLeaderBid = state.leaderBid;
  state.leaderTeamId = teamId;
  state.leaderBid = amount;
  state.lastBidByTeam[teamId] = amount;
  if (blindMode !== 'hide_price_and_identity') {
    state.bidCount += 1;
  }

  return {
    ok: true,
    status: 'winning',
    outbidTeamId: prevLeaderId,
    previousLeaderBid: prevLeaderBid,
    newMinNextBid: getMinBidForLot(state, bidIncrement),
  };
}

export interface RoundAttemptCheck {
  ok: boolean;
  validFormat: boolean;
  summary: string;
  message: string;
}

export function summarizeSubmission(
  round: SubastaRound,
  submission: SubastaSubmission,
): string {
  switch (round.type) {
    case 'choice': {
      if (submission.type !== 'choice') return '—';
      const opt = round.options.find((o) => o.id === submission.optionId);
      return opt ? opt.label : submission.optionId;
    }
    case 'multiselect': {
      if (submission.type !== 'multiselect') return '—';
      const labels = round.options
        .filter((o) => submission.optionIds.includes(o.id))
        .map((o) => o.label);
      return labels.length > 0 ? labels.join(', ') : 'Sin selección';
    }
    case 'number':
      return submission.type === 'number' ? submission.value.trim() || '—' : '—';
    case 'word':
      return submission.type === 'word' ? submission.value.trim() || '—' : '—';
    case 'fill':
      return submission.type === 'fill'
        ? submission.values.map((v) => v.trim() || '___').join(' · ')
        : '—';
    case 'order': {
      if (submission.type !== 'order') return '—';
      const map = new Map(round.items.map((i) => [i.id, i.label]));
      return submission.orderedIds
        .map((id, idx) => `${idx + 1}. ${map.get(id) ?? id}`)
        .join(' → ');
    }
    case 'match': {
      if (submission.type !== 'match') return '—';
      const leftMap = new Map(round.pairs.map((p) => [p.id, p.left]));
      const rightMap = new Map(round.pairs.map((p) => [p.id, p.right]));
      return Object.entries(submission.links)
        .map(([lId, rId]) => `${leftMap.get(lId) ?? lId} ↔ ${rightMap.get(rId) ?? rId}`)
        .join(' · ');
    }
    case 'manual':
      if (submission.type !== 'manual') return '—';
      return submission.note.trim()
        ? `Entregado: ${submission.note.trim()}`
        : 'Listo para evaluación del profesor';
  }
}

export function checkRoundAttempt(
  round: SubastaRound,
  attempt: SubastaSubmission,
): RoundAttemptCheck {
  if (round.type === 'manual') {
    if (attempt.type !== 'manual') {
      return {
        ok: false,
        validFormat: false,
        summary: '—',
        message: 'Formato no válido para evaluación del profesor.',
      };
    }
    return {
      ok: false,
      validFormat: true,
      summary: summarizeSubmission(round, attempt),
      message: 'Registrado como listo para revisión del profesor.',
    };
  }

  if (!attempt || attempt.type !== round.type) {
    return {
      ok: false,
      validFormat: false,
      summary: '—',
      message: 'El formato de respuesta no coincide con el reto.',
    };
  }

  const summary = summarizeSubmission(round, attempt);

  switch (round.type) {
    case 'choice': {
      if (attempt.type !== 'choice' || !attempt.optionId) {
        return {
          ok: false,
          validFormat: false,
          summary,
          message: 'Selecciona una opción antes de enviar.',
        };
      }
      return {
        ok: attempt.optionId === round.correctOptionId,
        validFormat: true,
        summary,
        message: attempt.optionId === round.correctOptionId ? 'Respuesta correcta.' : 'Respuesta incorrecta.',
      };
    }

    case 'multiselect': {
      if (attempt.type !== 'multiselect') {
        return { ok: false, validFormat: false, summary, message: 'Formato inválido.' };
      }
      const selected = [...new Set(attempt.optionIds ?? [])];
      if (selected.length === 0) {
        return {
          ok: false,
          validFormat: false,
          summary,
          message: 'Marca al menos una opción antes de enviar.',
        };
      }
      const expected = new Set(round.correctOptionIds);
      const exact =
        selected.length === expected.size && selected.every((id) => expected.has(id));
      return {
        ok: exact,
        validFormat: true,
        summary,
        message: exact ? 'Selección correcta.' : 'Selección incorrecta.',
      };
    }

    case 'number': {
      if (attempt.type !== 'number') {
        return { ok: false, validFormat: false, summary, message: 'Formato inválido.' };
      }
      const parsed = parseDecimalNumber(attempt.value ?? '');
      if (parsed === null) {
        return {
          ok: false,
          validFormat: false,
          summary,
          message: 'Introduce un número válido (coma o punto decimal).',
        };
      }
      const ok = Math.abs(parsed - round.solution) <= Math.max(0, round.tolerance) + 1e-9;
      return {
        ok,
        validFormat: true,
        summary,
        message: ok ? 'Cálculo correcto.' : 'Valor numérico incorrecto.',
      };
    }

    case 'word': {
      if (attempt.type !== 'word') {
        return { ok: false, validFormat: false, summary, message: 'Formato inválido.' };
      }
      const provided = normalizeTextAnswer(attempt.value ?? '');
      if (!provided) {
        return {
          ok: false,
          validFormat: false,
          summary,
          message: 'Escribe tu respuesta antes de enviar.',
        };
      }
      const ok = round.acceptedAnswers.some(
        (ans) => normalizeTextAnswer(ans) === provided,
      );
      return {
        ok,
        validFormat: true,
        summary,
        message: ok ? 'Respuesta correcta.' : 'Respuesta incorrecta.',
      };
    }

    case 'fill': {
      if (attempt.type !== 'fill') {
        return { ok: false, validFormat: false, summary, message: 'Formato inválido.' };
      }
      const values = Array.isArray(attempt.values) ? attempt.values : [];
      if (
        values.length !== round.answers.length ||
        values.some((v) => !normalizeTextAnswer(v ?? ''))
      ) {
        return {
          ok: false,
          validFormat: false,
          summary,
          message: 'Completa todos los huecos antes de enviar.',
        };
      }
      const ok = round.answers.every((rawAccepted, idx) => {
        const accepted = rawAccepted
          .split('|')
          .map((s) => normalizeTextAnswer(s))
          .filter(Boolean);
        return accepted.includes(normalizeTextAnswer(values[idx] ?? ''));
      });
      return {
        ok,
        validFormat: true,
        summary,
        message: ok ? 'Todos los huecos correctos.' : 'Al menos un hueco es incorrecto.',
      };
    }

    case 'order': {
      if (attempt.type !== 'order') {
        return { ok: false, validFormat: false, summary, message: 'Formato inválido.' };
      }
      const expected = round.items.map((it) => it.id);
      const submitted = Array.isArray(attempt.orderedIds) ? attempt.orderedIds : [];
      if (
        submitted.length !== expected.length ||
        new Set(submitted).size !== expected.length ||
        !expected.every((id) => submitted.includes(id))
      ) {
        return {
          ok: false,
          validFormat: false,
          summary,
          message: 'Ordena todos los elementos sin repetir.',
        };
      }
      const ok = expected.every((id, idx) => submitted[idx] === id);
      return {
        ok,
        validFormat: true,
        summary,
        message: ok ? 'Secuencia correcta.' : 'El orden no es correcto.',
      };
    }

    case 'match': {
      if (attempt.type !== 'match') {
        return { ok: false, validFormat: false, summary, message: 'Formato inválido.' };
      }
      const pairIds = round.pairs.map((p) => p.id);
      const links = attempt.links && typeof attempt.links === 'object' ? attempt.links : {};
      if (pairIds.some((id) => !links[id])) {
        return {
          ok: false,
          validFormat: false,
          summary,
          message: 'Conecta todas las parejas antes de enviar.',
        };
      }
      const ok = pairIds.every((id) => links[id] === id);
      return {
        ok,
        validFormat: true,
        summary,
        message: ok ? 'Todas las parejas correctas.' : 'Hay parejas incorrectas.',
      };
    }
  }
}

export function buildRoundSolutionSummary(round: SubastaRound): string {
  switch (round.type) {
    case 'choice': {
      const opt = round.options.find((o) => o.id === round.correctOptionId);
      return opt ? opt.label : round.correctOptionId;
    }
    case 'multiselect':
      return round.options
        .filter((o) => round.correctOptionIds.includes(o.id))
        .map((o) => o.label)
        .join(' · ');
    case 'number':
      return `${round.solution}${round.unit ? ` ${round.unit}` : ''}${
        round.tolerance > 0 ? ` (±${round.tolerance})` : ''
      }`;
    case 'word':
      return round.acceptedAnswers.join(' / ');
    case 'fill':
      return round.answers
        .map((a, i) => `[${i + 1}] ${a.replace(/\|/g, ' / ')}`)
        .join(' · ');
    case 'order':
      return round.items.map((it, idx) => `${idx + 1}. ${it.label}`).join(' → ');
    case 'match':
      return round.pairs.map((p) => `${p.left} ↔ ${p.right}`).join(' · ');
    case 'manual':
      return round.rubric?.trim() || 'Corrección presencial a criterio del profesor.';
  }
}

/**
 * Calcula beneficio neto y rentabilidad (%) de una ronda.
 * Si el gasto fue > 0: rentabilidad = (beneficioNeto / gasto) * 100.
 * Si el equipo no compró lotes (gasto === 0): usa el premio de la ronda como base de referencia
 * (mínimo 1) para premiar la eficiencia sin provocar división por cero ni infinitos.
 */
export function computeRoundProfitability(params: {
  spent: number;
  correct: boolean;
  reward: number;
  penalty: number;
}): {
  rewardApplied: number;
  penaltyApplied: number;
  netProfit: number;
  profitabilityPct: number;
} {
  const spent = Math.max(0, Math.round(params.spent));
  const reward = Math.max(0, Math.round(params.reward));
  const penalty = Math.max(0, Math.round(params.penalty));
  const rewardApplied = params.correct ? reward : 0;
  const penaltyApplied = params.correct ? 0 : penalty;
  const netProfit = rewardApplied - penaltyApplied - spent;
  const base = spent > 0 ? spent : Math.max(1, reward);
  const profitabilityPct = Math.round((netProfit / base) * 1000) / 10;
  return { rewardApplied, penaltyApplied, netProfit, profitabilityPct };
}

export function computeAvgProfitability(history: SubastaRoundTeamRecord[]): number {
  const graded = history.filter((h) => h.graded);
  if (graded.length === 0) return 0;
  const sum = graded.reduce((acc, h) => acc + h.profitabilityPct, 0);
  return Math.round((sum / graded.length) * 10) / 10;
}

/**
 * Modifica retroactivamente el resultado de una ronda ya registrada (por ejemplo,
 * si el profesor valida una respuesta equivalente no contemplada al crear el reto).
 * Recalcula beneficio, rentabilidad, caja total y el `cashAfter` de todas las rondas posteriores.
 */
export function overrideTeamRoundHistory(params: {
  history: SubastaRoundTeamRecord[];
  roundId: string;
  currentCash: number;
  correct: boolean;
  roundReward: number;
  roundPenalty: number;
  customReward?: number;
  customPenalty?: number;
}): {
  history: SubastaRoundTeamRecord[];
  cash: number;
  updatedRecord: SubastaRoundTeamRecord | null;
} {
  const idx = params.history.findIndex((h) => h.roundId === params.roundId);
  if (idx < 0) {
    return {
      history: params.history,
      cash: params.currentCash,
      updatedRecord: null,
    };
  }

  const prevRec = params.history[idx];
  const reward =
    typeof params.customReward === 'number' &&
    Number.isFinite(params.customReward) &&
    params.customReward >= 0
      ? Math.round(params.customReward)
      : Math.max(0, Math.round(params.roundReward));
  const penalty =
    typeof params.customPenalty === 'number' &&
    Number.isFinite(params.customPenalty) &&
    params.customPenalty >= 0
      ? Math.round(params.customPenalty)
      : Math.max(0, Math.round(params.roundPenalty));

  const res = computeRoundProfitability({
    spent: prevRec.spent,
    correct: params.correct,
    reward,
    penalty,
  });

  const prevDelta = prevRec.graded
    ? prevRec.rewardApplied - prevRec.penaltyApplied
    : 0;
  const nextDelta = res.rewardApplied - res.penaltyApplied;
  const cashShift = nextDelta - prevDelta;

  const updatedRecord: SubastaRoundTeamRecord = {
    ...prevRec,
    graded: true,
    correct: params.correct,
    manualOverride: true,
    rewardApplied: res.rewardApplied,
    penaltyApplied: res.penaltyApplied,
    netProfit: res.netProfit,
    profitabilityPct: res.profitabilityPct,
    cashAfter: prevRec.cashAfter + cashShift,
  };

  const nextHistory = params.history.map((rec, i) => {
    if (i < idx) return rec;
    if (i === idx) return updatedRecord;
    return { ...rec, cashAfter: rec.cashAfter + cashShift };
  });

  return {
    history: nextHistory,
    cash: params.currentCash + cashShift,
    updatedRecord,
  };
}

function assignCompetitionRanks<T>(
  sorted: T[],
  getValue: (item: T) => number,
): Map<T, number> {
  const ranks = new Map<T, number>();
  let prevVal: number | null = null;
  let prevRank = 0;
  sorted.forEach((item, idx) => {
    const val = getValue(item);
    const rank = prevVal !== null && Math.abs(val - prevVal) < 1e-9 ? prevRank : idx + 1;
    ranks.set(item, rank);
    prevVal = val;
    prevRank = rank;
  });
  return ranks;
}

/**
 * Genera las 4 clasificaciones oficiales:
 * - Dinero en posesión
 * - Cantidad de respuestas correctas
 * - Media de rentabilidad (%)
 * - Clasificación global combinada por suma de posiciones (menor suma = mejor puesto)
 */
export function computeLeaderboards(
  teams: SubastaTeamPublicDTO[],
): SubastaLeaderboardsDTO {
  const base: SubastaLeaderboardEntryDTO[] = teams.map((t) => ({
    teamId: t.id,
    nombre: t.nombre,
    color: t.color,
    cash: t.cash,
    correctCount: t.correctCount,
    answeredCount: t.answeredCount,
    totalSpent: t.totalSpent,
    totalNetProfit: t.totalNetProfit,
    avgProfitabilityPct: t.avgProfitabilityPct,
    rankCash: 1,
    rankCorrect: 1,
    rankProfitability: 1,
    rankSum: 3,
    rankGlobal: 1,
  }));

  const byCash = [...base].sort((a, b) => {
    if (b.cash !== a.cash) return b.cash - a.cash;
    return a.nombre.localeCompare(b.nombre, 'es');
  });
  const cashRanks = assignCompetitionRanks(byCash, (e) => e.cash);

  const byCorrect = [...base].sort((a, b) => {
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    if (b.cash !== a.cash) return b.cash - a.cash;
    return a.nombre.localeCompare(b.nombre, 'es');
  });
  const correctRanks = assignCompetitionRanks(byCorrect, (e) => e.correctCount);

  const byProfitability = [...base].sort((a, b) => {
    if (Math.abs(b.avgProfitabilityPct - a.avgProfitabilityPct) > 1e-9) {
      return b.avgProfitabilityPct - a.avgProfitabilityPct;
    }
    if (b.cash !== a.cash) return b.cash - a.cash;
    return a.nombre.localeCompare(b.nombre, 'es');
  });
  const profRanks = assignCompetitionRanks(
    byProfitability,
    (e) => e.avgProfitabilityPct,
  );

  for (const entry of base) {
    entry.rankCash = cashRanks.get(entry) ?? 1;
    entry.rankCorrect = correctRanks.get(entry) ?? 1;
    entry.rankProfitability = profRanks.get(entry) ?? 1;
    entry.rankSum = entry.rankCash + entry.rankCorrect + entry.rankProfitability;
  }

  const global = [...base].sort((a, b) => {
    if (a.rankSum !== b.rankSum) return a.rankSum - b.rankSum;
    if (b.cash !== a.cash) return b.cash - a.cash;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    if (Math.abs(b.avgProfitabilityPct - a.avgProfitabilityPct) > 1e-9) {
      return b.avgProfitabilityPct - a.avgProfitabilityPct;
    }
    return a.nombre.localeCompare(b.nombre, 'es');
  });

  let prevSum: number | null = null;
  let prevRank = 0;
  global.forEach((entry, idx) => {
    if (prevSum !== null && entry.rankSum === prevSum) {
      entry.rankGlobal = prevRank;
    } else {
      entry.rankGlobal = idx + 1;
      prevSum = entry.rankSum;
      prevRank = entry.rankGlobal;
    }
  });

  return { byCash, byCorrect, byProfitability, global };
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const guarded = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r;]/.test(guarded)) {
    return `"${guarded.replace(/"/g, '""')}"`;
  }
  return guarded;
}

export function generateSubastaCsv(
  pack: SubastaPack,
  teams: SubastaTeamPublicDTO[],
  currencySymbol = '€',
): string {
  const lb = computeLeaderboards(teams);
  const roundHeaders = pack.rounds.flatMap((r, i) => [
    `R${i + 1} (${r.title}) · Lotes`,
    `R${i + 1} · Gasto (${currencySymbol})`,
    `R${i + 1} · Resultado`,
    `R${i + 1} · Beneficio (${currencySymbol})`,
    `R${i + 1} · Rentabilidad (%)`,
  ]);
  const headers = [
    'Puesto Global',
    'Suma Posiciones',
    'Equipo',
    `Dinero Final (${currencySymbol})`,
    'Puesto Dinero',
    'Aciertos',
    'Puesto Aciertos',
    'Rentabilidad Media (%)',
    'Puesto Rentabilidad',
    `Gasto Total (${currencySymbol})`,
    `Beneficio Neto (${currencySymbol})`,
    ...roundHeaders,
  ];

  const rows = lb.global.map((entry) => {
    const team = teams.find((t) => t.id === entry.teamId);
    const roundCells = pack.rounds.flatMap((r) => {
      const rec = team?.history.find((h) => h.roundId === r.id);
      if (!rec) return ['—', 0, 'Sin jugar', 0, 0];
      return [
        rec.wonLotTitles.length > 0 ? rec.wonLotTitles.join(' | ') : 'Ninguno',
        rec.spent,
        rec.graded
          ? rec.correct
            ? rec.manualOverride
              ? 'Correcta (ajustada)'
              : 'Correcta'
            : rec.manualOverride
              ? 'Incorrecta (ajustada)'
              : 'Incorrecta'
          : 'Pendiente',
        rec.netProfit,
        rec.profitabilityPct,
      ];
    });
    return [
      entry.rankGlobal,
      entry.rankSum,
      entry.nombre,
      entry.cash,
      entry.rankCash,
      entry.correctCount,
      entry.rankCorrect,
      entry.avgProfitabilityPct,
      entry.rankProfitability,
      entry.totalSpent,
      entry.totalNetProfit,
      ...roundCells,
    ];
  });

  return [headers, ...rows]
    .map((row) => row.map(escapeCsvCell).join(';'))
    .join('\r\n');
}

export function generateSubastaReport(
  pack: SubastaPack,
  teams: SubastaTeamPublicDTO[],
  config: SubastaRoomConfigDTO,
): string {
  const sym = config.currencySymbol;
  const lb = computeLeaderboards(teams);
  const lines: string[] = [
    `INFORME DE SUBASTA DEL CONOCIMIENTO — ${pack.title}`,
    `Asignatura: ${pack.subject}${pack.level ? ` · Nivel: ${pack.level}` : ''}`,
    `Presupuesto inicial: ${fmtMoney(config.startingBudget, sym)} | Premio base: ${fmtMoney(config.rewardDefault, sym)} | Penalización base: ${fmtMoney(config.penaltyDefault, sym)}`,
    `Modo de subasta ciega: ${config.blindMode === 'hide_identity' ? 'Oculta identidad del rival' : 'Oculta identidad y precio líder'}`,
    '',
    '1. CLASIFICACIÓN GLOBAL (Suma de posiciones: Dinero + Aciertos + Rentabilidad)',
    '---------------------------------------------------------------------------',
  ];

  if (lb.global.length === 0) {
    lines.push('Sin equipos participantes.');
  } else {
    lb.global.forEach((e) => {
      lines.push(
        `${e.rankGlobal}. ${e.nombre} — Suma ${e.rankSum} (#${e.rankCash} dinero · #${e.rankCorrect} aciertos · #${e.rankProfitability} rent.) | ${fmtMoney(e.cash, sym)} | ${e.correctCount} aciertos | ${fmtPct(e.avgProfitabilityPct)}`,
      );
    });
  }

  lines.push('', '2. CLASIFICACIÓN POR DINERO EN POSESIÓN', '---------------------------------------');
  lb.byCash.forEach((e) => {
    lines.push(`${e.rankCash}. ${e.nombre} — ${fmtMoney(e.cash, sym)} (gasto total ${fmtMoney(e.totalSpent, sym)})`);
  });

  lines.push('', '3. CLASIFICACIÓN POR RESPUESTAS CORRECTAS', '-----------------------------------------');
  lb.byCorrect.forEach((e) => {
    lines.push(`${e.rankCorrect}. ${e.nombre} — ${e.correctCount} de ${pack.rounds.length} correctas`);
  });

  lines.push('', '4. CLASIFICACIÓN POR MEDIA DE RENTABILIDAD', '------------------------------------------');
  lb.byProfitability.forEach((e) => {
    lines.push(`${e.rankProfitability}. ${e.nombre} — ${fmtPct(e.avgProfitabilityPct)} (beneficio neto ${fmtMoney(e.totalNetProfit, sym)})`);
  });

  lines.push('', '5. DETALLE DE RONDAS Y SOLUCIONES', '---------------------------------');
  pack.rounds.forEach((round, idx) => {
    lines.push(
      `Ronda ${idx + 1}: ${round.title} [${roundTypeLabel(round.type)}]`,
      `  Enunciado: ${round.prompt}`,
      `  Solución: ${buildRoundSolutionSummary(round)}`,
    );
    if (round.explanation) {
      lines.push(`  Explicación: ${round.explanation}`);
    }
    round.lots.forEach((lot) => {
      lines.push(`  · Lote «${lot.title}» (${lotTierLabel(lot.tier)}, salida ${fmtMoney(lot.startingBid, sym)}): ${lot.content}`);
    });
    lines.push('');
  });

  return lines.join('\n');
}
