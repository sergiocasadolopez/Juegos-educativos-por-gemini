import {
  escapeCsvCell,
  getRoundPenalty,
  getRoundReward,
  parseDecimalNumber,
  safeImageUrl,
  splitFillTemplate,
  SUBASTA_DEFAULT_CONFIG,
} from './subastaLogic.ts';
import {
  SUBASTA_MAX_LOTS_PER_ROUND,
  SUBASTA_MAX_ROUNDS,
  SUBASTA_MIN_LOTS_PER_ROUND,
  SUBASTA_MIN_ROUNDS,
  type SubastaLot,
  type SubastaLotTier,
  type SubastaMatchPair,
  type SubastaOptionItem,
  type SubastaOrderItem,
  type SubastaPack,
  type SubastaPublicRoundMetaDTO,
  type SubastaRoomConfigDTO,
  type SubastaRound,
  type SubastaRoundType,
} from './protocol.ts';

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function seededShuffle<T>(
  items: T[],
  seed: string,
  avoidIdentity = true,
): T[] {
  const arr = [...items];
  if (arr.length <= 1) return arr;
  let state = hashString(seed) || 1;
  const nextRand = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (avoidIdentity && arr.every((val, idx) => val === items[idx])) {
    arr.push(arr.shift() as T);
  }
  return arr;
}

export function slugifySubastaFilename(title: string): string {
  return (
    title
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'subasta-conocimiento'
  );
}

export function toPublicSubastaRound(
  round: SubastaRound,
  index: number,
  seed: string,
  config: SubastaRoomConfigDTO,
): SubastaPublicRoundMetaDTO {
  const common: SubastaPublicRoundMetaDTO = {
    id: round.id,
    index,
    title: round.title,
    subject: round.subject,
    type: round.type,
    auctionSummary: round.auctionSummary,
    prompt: round.prompt,
    showPromptInAuction: round.showPromptInAuction,
    reward: getRoundReward(round, config),
    penalty: getRoundPenalty(round, config),
  };

  switch (round.type) {
    case 'choice':
      return {
        ...common,
        options: seededShuffle(round.options, `${seed}:${round.id}:choice`, true),
      };
    case 'multiselect':
      return {
        ...common,
        options: seededShuffle(round.options, `${seed}:${round.id}:multi`, true),
        expectedCountHint: round.correctOptionIds.length,
      };
    case 'number':
      return {
        ...common,
        unit: round.unit,
        placeholder: round.placeholder || 'Introduce el valor numérico',
      };
    case 'word':
      return {
        ...common,
        placeholder: round.placeholder || 'Escribe la palabra o término clave...',
      };
    case 'fill': {
      const { segments, blankCount } = splitFillTemplate(round.template);
      return {
        ...common,
        segments,
        blankCount,
      };
    }
    case 'order':
      return {
        ...common,
        items: seededShuffle(round.items, `${seed}:${round.id}:order`, true),
      };
    case 'match': {
      const leftItems = round.pairs.map((p) => ({ id: p.id, label: p.left }));
      const rawRight = round.pairs.map((p) => ({ id: p.id, label: p.right }));
      return {
        ...common,
        leftItems,
        rightItems: seededShuffle(rawRight, `${seed}:${round.id}:match`, true),
      };
    }
    case 'manual':
      return {
        ...common,
        rubric: round.rubric,
        placeholder:
          round.placeholder ||
          'Nota breve opcional (ej. «Listo en la mesa 3» o resumen de entrega)...',
      };
  }
}

export interface SubastaPackValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  pack: SubastaPack | null;
}

function asStr(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function parseTier(raw: unknown): SubastaLotTier {
  const v = String(raw ?? '').trim().toLowerCase();
  if (v === 'direct' || v === 'directo' || v === 'facil' || v === 'fácil') return 'direct';
  if (v === 'indirect' || v === 'indirecto' || v === 'dificil' || v === 'difícil') return 'indirect';
  return 'intermediate';
}

export function validateAndNormalizeSubastaPack(
  raw: unknown,
): SubastaPackValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!raw || typeof raw !== 'object') {
    return {
      valid: false,
      errors: ['El archivo no contiene un objeto JSON válido.'],
      warnings,
      pack: null,
    };
  }

  const obj = raw as Record<string, unknown>;
  const id = asStr(obj.id, 64) || 'subasta-personalizada';
  const title = asStr(obj.title, 90);
  const subject = asStr(obj.subject, 60) || 'Multidisciplinar';
  const description = asStr(obj.description, 280);
  const level = asStr(obj.level, 50) || undefined;

  if (title.length < 2) {
    errors.push('El título del paquete es obligatorio (mínimo 2 caracteres).');
  }

  const defaultStartingBudget = clampInt(
    obj.defaultStartingBudget,
    100,
    100000,
    SUBASTA_DEFAULT_CONFIG.startingBudget,
  );
  const defaultReward = clampInt(
    obj.defaultReward,
    0,
    100000,
    SUBASTA_DEFAULT_CONFIG.rewardDefault,
  );
  const defaultPenalty = clampInt(
    obj.defaultPenalty,
    0,
    100000,
    SUBASTA_DEFAULT_CONFIG.penaltyDefault,
  );
  const defaultBidIncrement = clampInt(
    obj.defaultBidIncrement,
    1,
    10000,
    SUBASTA_DEFAULT_CONFIG.bidIncrement,
  );
  const defaultAuctionDurationSec = clampInt(
    obj.defaultAuctionDurationSec,
    20,
    3600,
    SUBASTA_DEFAULT_CONFIG.auctionDurationSec,
  );
  const defaultSolvingDurationSec = clampInt(
    obj.defaultSolvingDurationSec,
    20,
    3600,
    SUBASTA_DEFAULT_CONFIG.solvingDurationSec,
  );

  if (!Array.isArray(obj.rounds)) {
    errors.push('El paquete debe incluir un array «rounds» con las rondas.');
    return { valid: false, errors, warnings, pack: null };
  }
  if (obj.rounds.length < SUBASTA_MIN_ROUNDS) {
    errors.push(`El paquete debe incluir al menos ${SUBASTA_MIN_ROUNDS} ronda.`);
  }
  if (obj.rounds.length > SUBASTA_MAX_ROUNDS) {
    errors.push(`El paquete admite un máximo de ${SUBASTA_MAX_ROUNDS} rondas.`);
  }

  const seenRoundIds = new Set<string>();
  const normalizedRounds: SubastaRound[] = [];

  obj.rounds.slice(0, SUBASTA_MAX_ROUNDS).forEach((rawRound, rIdx) => {
    const label = `Ronda ${rIdx + 1}`;
    if (!rawRound || typeof rawRound !== 'object') {
      errors.push(`${label}: formato inválido.`);
      return;
    }
    const ro = rawRound as Record<string, unknown>;
    const rawId = asStr(ro.id, 64) || `ronda-${rIdx + 1}`;
    const roundId = seenRoundIds.has(rawId) ? `${rawId}-${rIdx + 1}` : rawId;
    seenRoundIds.add(roundId);

    const roundTitle = asStr(ro.title, 90);
    const roundSubject = asStr(ro.subject, 50) || subject;
    const prompt = asStr(ro.prompt, 520);
    const auctionSummary = asStr(ro.auctionSummary, 240) || prompt.slice(0, 180);
    const showPromptInAuction =
      typeof ro.showPromptInAuction === 'boolean' ? ro.showPromptInAuction : true;
    const explanation = asStr(ro.explanation, 460) || undefined;
    const reward =
      ro.reward !== undefined && ro.reward !== null && ro.reward !== ''
        ? clampInt(ro.reward, 0, 100000, defaultReward)
        : undefined;
    const penalty =
      ro.penalty !== undefined && ro.penalty !== null && ro.penalty !== ''
        ? clampInt(ro.penalty, 0, 100000, defaultPenalty)
        : undefined;

    if (roundTitle.length < 2) {
      errors.push(`${label}: falta el título.`);
    }
    if (prompt.length < 4) {
      errors.push(`${label}: falta el enunciado del reto.`);
    }

    const lots: SubastaLot[] = [];
    const seenLotIds = new Set<string>();
    if (Array.isArray(ro.lots)) {
      ro.lots.slice(0, SUBASTA_MAX_LOTS_PER_ROUND).forEach((rawLot, lIdx) => {
        if (!rawLot || typeof rawLot !== 'object') return;
        const lo = rawLot as Record<string, unknown>;
        const rawLotId = asStr(lo.id, 64) || `lote-${rIdx + 1}-${lIdx + 1}`;
        const lotId = seenLotIds.has(rawLotId) ? `${rawLotId}-${lIdx + 1}` : rawLotId;
        seenLotIds.add(lotId);

        const lotTitle = asStr(lo.title, 80);
        const teaser = asStr(lo.teaser, 220);
        const content = asStr(lo.content, 520);
        const tier = parseTier(lo.tier);
        const startingBid = clampInt(lo.startingBid, 0, 100000, 50);

        let imageUrl: string | undefined;
        if (typeof lo.imageUrl === 'string' && lo.imageUrl.trim()) {
          const checked = safeImageUrl(lo.imageUrl);
          if (!checked) {
            errors.push(`${label} · Lote ${lIdx + 1}: URL de imagen no válida.`);
          } else {
            imageUrl = checked;
          }
        }

        if (lotTitle.length < 2 || content.length < 2) {
          errors.push(
            `${label} · Lote ${lIdx + 1}: indica título y contenido secreto.`,
          );
          return;
        }
        lots.push({
          id: lotId,
          title: lotTitle,
          teaser: teaser || 'Dato o pista sobre el reto de esta ronda.',
          tier,
          startingBid,
          content,
          imageUrl,
        });
      });
    }

    if (lots.length < SUBASTA_MIN_LOTS_PER_ROUND) {
      errors.push(`${label}: incluye al menos ${SUBASTA_MIN_LOTS_PER_ROUND} lote subastable.`);
    }

    const type = ro.type as SubastaRoundType;
    const base = {
      id: roundId,
      title: roundTitle || label,
      subject: roundSubject,
      auctionSummary,
      prompt,
      showPromptInAuction,
      explanation,
      reward,
      penalty,
      lots,
    };

    if (type === 'choice' || type === 'multiselect') {
      const options: SubastaOptionItem[] = [];
      const seenOptIds = new Set<string>();
      if (Array.isArray(ro.options)) {
        ro.options.slice(0, 8).forEach((rawOpt, oIdx) => {
          if (!rawOpt || typeof rawOpt !== 'object') return;
          const oo = rawOpt as Record<string, unknown>;
          const optLabel = asStr(oo.label, 140);
          if (!optLabel) return;
          const rawOId = asStr(oo.id, 48) || `opt-${rIdx + 1}-${oIdx + 1}`;
          const oId = seenOptIds.has(rawOId) ? `${rawOId}-${oIdx + 1}` : rawOId;
          seenOptIds.add(oId);
          options.push({ id: oId, label: optLabel });
        });
      }
      if (options.length < 2) {
        errors.push(`${label}: indica al menos 2 opciones.`);
        return;
      }
      if (type === 'choice') {
        const correctOptionId = asStr(ro.correctOptionId, 48);
        if (!options.some((o) => o.id === correctOptionId)) {
          errors.push(`${label}: selecciona la opción correcta.`);
          return;
        }
        normalizedRounds.push({ ...base, type: 'choice', options, correctOptionId });
      } else {
        const rawIds = Array.isArray(ro.correctOptionIds) ? ro.correctOptionIds : [];
        const correctOptionIds = [
          ...new Set(
            rawIds
              .map((v) => asStr(v, 48))
              .filter((oid) => options.some((o) => o.id === oid)),
          ),
        ];
        if (correctOptionIds.length === 0) {
          errors.push(`${label}: marca al menos una opción correcta.`);
          return;
        }
        normalizedRounds.push({
          ...base,
          type: 'multiselect',
          options,
          correctOptionIds,
        });
      }
    } else if (type === 'number') {
      const sol =
        typeof ro.solution === 'number' && Number.isFinite(ro.solution)
          ? ro.solution
          : typeof ro.solution === 'string'
            ? parseDecimalNumber(ro.solution)
            : null;
      if (sol === null) {
        errors.push(`${label}: indica una solución numérica válida.`);
        return;
      }
      const rawTol = ro.tolerance !== undefined ? Number(ro.tolerance) : 0;
      const tolerance =
        Number.isFinite(rawTol) && rawTol >= 0 && rawTol <= 1e6 ? rawTol : 0;
      normalizedRounds.push({
        ...base,
        type: 'number',
        solution: sol,
        tolerance,
        unit: asStr(ro.unit, 24) || undefined,
        placeholder: asStr(ro.placeholder, 80) || undefined,
      });
    } else if (type === 'word') {
      const rawAnswers = Array.isArray(ro.acceptedAnswers)
        ? ro.acceptedAnswers
        : typeof ro.acceptedAnswers === 'string'
          ? ro.acceptedAnswers.split(/[,;/|\n]/)
          : [];
      const acceptedAnswers = [
        ...new Set(
          rawAnswers.map((a) => asStr(a, 100)).filter((s) => s.length > 0),
        ),
      ];
      if (acceptedAnswers.length === 0) {
        errors.push(`${label}: indica al menos una palabra clave válida.`);
        return;
      }
      normalizedRounds.push({
        ...base,
        type: 'word',
        acceptedAnswers: acceptedAnswers.slice(0, 12),
        placeholder: asStr(ro.placeholder, 80) || undefined,
      });
    } else if (type === 'fill') {
      const template = asStr(ro.template, 520);
      const { blankCount } = splitFillTemplate(template);
      if (blankCount < 1 || blankCount > 6) {
        errors.push(
          `${label}: incluye entre 1 y 6 huecos con el formato {{hueco}}.`,
        );
        return;
      }
      const answers = (Array.isArray(ro.answers) ? ro.answers : [])
        .slice(0, blankCount)
        .map((a) => asStr(a, 120));
      if (answers.length !== blankCount || answers.some((a) => !a)) {
        errors.push(`${label}: indica una respuesta para cada hueco.`);
        return;
      }
      normalizedRounds.push({
        ...base,
        type: 'fill',
        template,
        answers,
      });
    } else if (type === 'order') {
      const items: SubastaOrderItem[] = [];
      const seenItemIds = new Set<string>();
      if (Array.isArray(ro.items)) {
        ro.items.slice(0, 8).forEach((rawIt, iIdx) => {
          if (!rawIt || typeof rawIt !== 'object') return;
          const io = rawIt as Record<string, unknown>;
          const itemLabel = asStr(io.label, 120);
          if (!itemLabel) return;
          const rawIId = asStr(io.id, 48) || `it-${rIdx + 1}-${iIdx + 1}`;
          const iId = seenItemIds.has(rawIId) ? `${rawIId}-${iIdx + 1}` : rawIId;
          seenItemIds.add(iId);
          items.push({ id: iId, label: itemLabel });
        });
      }
      if (items.length < 3) {
        errors.push(`${label}: añade al menos 3 elementos para ordenar.`);
        return;
      }
      normalizedRounds.push({ ...base, type: 'order', items });
    } else if (type === 'match') {
      const pairs: SubastaMatchPair[] = [];
      const seenPairIds = new Set<string>();
      if (Array.isArray(ro.pairs)) {
        ro.pairs.slice(0, 8).forEach((rawP, pIdx) => {
          if (!rawP || typeof rawP !== 'object') return;
          const po = rawP as Record<string, unknown>;
          const left = asStr(po.left, 100);
          const right = asStr(po.right, 100);
          if (!left || !right) return;
          const rawPId = asStr(po.id, 48) || `p-${rIdx + 1}-${pIdx + 1}`;
          const pId = seenPairIds.has(rawPId) ? `${rawPId}-${pIdx + 1}` : rawPId;
          seenPairIds.add(pId);
          pairs.push({ id: pId, left, right });
        });
      }
      if (pairs.length < 3) {
        errors.push(`${label}: añade al menos 3 parejas para conectar.`);
        return;
      }
      normalizedRounds.push({ ...base, type: 'match', pairs });
    } else if (type === 'manual') {
      normalizedRounds.push({
        ...base,
        type: 'manual',
        rubric: asStr(ro.rubric, 380) || undefined,
        placeholder: asStr(ro.placeholder, 100) || undefined,
      });
    } else {
      errors.push(`${label}: tipo de reto no reconocido (${String(type)}).`);
    }
  });

  if (normalizedRounds.length === 0) {
    errors.push('No se pudo validar ninguna ronda.');
  }

  if (errors.length > 0) {
    return { valid: false, errors, warnings, pack: null };
  }

  if (
    normalizedRounds.some((r) => r.lots.length < 2)
  ) {
    warnings.push(
      'Algunas rondas tienen solo 1 lote; con 3–5 lotes de distinta claridad la subasta es mucho más estratégica.',
    );
  }

  return {
    valid: true,
    errors: [],
    warnings,
    pack: {
      format: 'subasta-conocimiento-v1',
      id,
      title,
      subject,
      description,
      level,
      defaultStartingBudget,
      defaultReward,
      defaultPenalty,
      defaultBidIncrement,
      defaultAuctionDurationSec,
      defaultSolvingDurationSec,
      rounds: normalizedRounds,
    },
  };
}

export function parseSubastaPackJson(jsonText: string): SubastaPackValidationResult {
  try {
    const parsed = JSON.parse(jsonText) as unknown;
    return validateAndNormalizeSubastaPack(parsed);
  } catch {
    return {
      valid: false,
      errors: ['El archivo no contiene un JSON válido. Revisa comas y comillas.'],
      warnings: [],
      pack: null,
    };
  }
}

export function serializeSubastaPackJson(pack: SubastaPack): string {
  return JSON.stringify(pack, null, 2);
}

/**
 * Parser CSV sencillo con soporte para delimitador `;` o `,` y celdas entrecomilladas.
 */
function parseCsvRows(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const firstLine = cleaned.split('\n')[0] ?? '';
  const semicolonCount = (firstLine.match(/;/g) ?? []).length;
  const commaCount = (firstLine.match(/,/g) ?? []).length;
  const delimiter = semicolonCount >= commaCount ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim().length > 0)) rows.push(row);
  return rows;
}

/**
 * Exporta un paquete a CSV compatible con Excel/Sheets usando filas `ROUND` y `LOT`.
 * Columnas:
 * fila;ronda_num;tipo;titulo;asignatura;resumen_subasta;enunciado;solucion;opciones_o_items;premio;penalizacion;explicacion;lote_nivel;lote_salida;lote_contenido
 */
export function exportSubastaPackCsv(pack: SubastaPack): string {
  const headers = [
    'fila',
    'ronda_num',
    'tipo',
    'titulo',
    'asignatura',
    'resumen_subasta',
    'enunciado',
    'solucion',
    'opciones_o_items',
    'premio',
    'penalizacion',
    'explicacion',
    'lote_nivel',
    'lote_salida',
    'lote_contenido',
  ];

  const rows: (string | number)[][] = [headers];

  pack.rounds.forEach((round, idx) => {
    const rNum = idx + 1;
    let solution = '';
    let optionsOrItems = '';

    switch (round.type) {
      case 'choice': {
        optionsOrItems = round.options.map((o) => o.label).join('|');
        const cIdx = round.options.findIndex((o) => o.id === round.correctOptionId);
        solution = cIdx >= 0 ? String(cIdx + 1) : '1';
        break;
      }
      case 'multiselect': {
        optionsOrItems = round.options.map((o) => o.label).join('|');
        solution = round.options
          .map((o, i) => (round.correctOptionIds.includes(o.id) ? String(i + 1) : null))
          .filter(Boolean)
          .join('|');
        break;
      }
      case 'number':
        solution = `${round.solution}${round.tolerance > 0 ? `±${round.tolerance}` : ''}`;
        optionsOrItems = round.unit ?? '';
        break;
      case 'word':
        solution = round.acceptedAnswers.join('|');
        break;
      case 'fill':
        optionsOrItems = round.template;
        solution = round.answers.join('||');
        break;
      case 'order':
        optionsOrItems = round.items.map((it) => it.label).join('|');
        solution = round.items.map((_, i) => String(i + 1)).join('|');
        break;
      case 'match':
        optionsOrItems = round.pairs.map((p) => `${p.left}=${p.right}`).join('|');
        solution = 'pares';
        break;
      case 'manual':
        solution = round.rubric ?? '';
        break;
    }

    rows.push([
      'ROUND',
      rNum,
      round.type,
      round.title,
      round.subject,
      round.auctionSummary,
      round.prompt,
      solution,
      optionsOrItems,
      round.reward ?? pack.defaultReward,
      round.penalty ?? pack.defaultPenalty,
      round.explanation ?? '',
      round.showPromptInAuction ? 'si' : 'no',
      '',
      '',
    ]);

    round.lots.forEach((lot) => {
      rows.push([
        'LOT',
        rNum,
        '',
        lot.title,
        '',
        lot.teaser,
        '',
        '',
        '',
        '',
        '',
        '',
        lot.tier,
        lot.startingBid,
        lot.content,
      ]);
    });
  });

  return rows.map((r) => r.map(escapeCsvCell).join(';')).join('\r\n');
}

export function parseSubastaPackCsv(
  csvText: string,
  metaTitle = 'Paquete importado desde CSV',
): SubastaPackValidationResult {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return {
      valid: false,
      errors: ['El CSV está vacío o no contiene filas de rondas/lotes.'],
      warnings: [],
      pack: null,
    };
  }

  const dataRows = rows.slice(1);
  const roundMap = new Map<number, Record<string, unknown>>();
  const lotMap = new Map<number, Record<string, unknown>[]>();

  dataRows.forEach((cols) => {
    const kind = (cols[0] ?? '').trim().toUpperCase();
    const rNum = clampInt(cols[1], 1, 50, 0);
    if (!rNum) return;

    if (kind === 'ROUND') {
      const tipo = (cols[2] ?? '').trim().toLowerCase() as SubastaRoundType;
      const titulo = (cols[3] ?? '').trim();
      const asignatura = (cols[4] ?? '').trim() || 'General';
      const resumen = (cols[5] ?? '').trim();
      const enunciado = (cols[6] ?? '').trim();
      const sol = (cols[7] ?? '').trim();
      const extra = (cols[8] ?? '').trim();
      const premio = cols[9] !== undefined && cols[9].trim() !== '' ? Number(cols[9]) : undefined;
      const pen = cols[10] !== undefined && cols[10].trim() !== '' ? Number(cols[10]) : undefined;
      const explicacion = (cols[11] ?? '').trim() || undefined;
      const showPrompt = (cols[12] ?? '').trim().toLowerCase() !== 'no';

      const base: Record<string, unknown> = {
        id: `csv-r-${rNum}`,
        type: tipo,
        title: titulo,
        subject: asignatura,
        auctionSummary: resumen || enunciado.slice(0, 160),
        prompt: enunciado,
        showPromptInAuction: showPrompt,
        reward: premio,
        penalty: pen,
        explanation: explicacion,
        lots: [],
      };

      if (tipo === 'choice') {
        const opts = extra
          .split('|')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((label, idx) => ({ id: `opt-${rNum}-${idx + 1}`, label }));
        const cIdx = clampInt(sol, 1, Math.max(1, opts.length), 1) - 1;
        base.options = opts;
        base.correctOptionId = opts[cIdx]?.id ?? '';
      } else if (tipo === 'multiselect') {
        const opts = extra
          .split('|')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((label, idx) => ({ id: `opt-${rNum}-${idx + 1}`, label }));
        const idxs = sol
          .split(/[|,]/)
          .map((s) => clampInt(s.trim(), 1, Math.max(1, opts.length), 0) - 1)
          .filter((i) => i >= 0);
        base.options = opts;
        base.correctOptionIds = idxs.map((i) => opts[i]?.id).filter(Boolean);
      } else if (tipo === 'number') {
        const [numPart, tolPart] = sol.split('±');
        base.solution = numPart?.trim() ?? '';
        base.tolerance = tolPart ? parseDecimalNumber(tolPart) ?? 0 : 0;
        base.unit = extra || undefined;
      } else if (tipo === 'word') {
        base.acceptedAnswers = sol
          .split('|')
          .map((s) => s.trim())
          .filter(Boolean);
      } else if (tipo === 'fill') {
        base.template = extra;
        base.answers = sol.split('||').map((s) => s.trim());
      } else if (tipo === 'order') {
        base.items = extra
          .split('|')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((label, idx) => ({ id: `it-${rNum}-${idx + 1}`, label }));
      } else if (tipo === 'match') {
        base.pairs = extra
          .split('|')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((chunk, idx) => {
            const [left, ...rest] = chunk.split('=');
            return {
              id: `p-${rNum}-${idx + 1}`,
              left: (left ?? '').trim(),
              right: rest.join('=').trim(),
            };
          });
      } else if (tipo === 'manual') {
        base.rubric = sol || undefined;
      }

      roundMap.set(rNum, base);
    } else if (kind === 'LOT') {
      const list = lotMap.get(rNum) ?? [];
      list.push({
        id: `csv-l-${rNum}-${list.length + 1}`,
        title: (cols[3] ?? '').trim(),
        teaser: (cols[5] ?? '').trim(),
        tier: parseTier(cols[12]),
        startingBid: clampInt(cols[13], 0, 100000, 50),
        content: (cols[14] ?? '').trim(),
      });
      lotMap.set(rNum, list);
    }
  });

  const sortedKeys = [...roundMap.keys()].sort((a, b) => a - b);
  const rounds = sortedKeys.map((k) => {
    const round = roundMap.get(k)!;
    round.lots = lotMap.get(k) ?? [];
    return round;
  });

  return validateAndNormalizeSubastaPack({
    format: 'subasta-conocimiento-v1',
    id: `csv-${Date.now()}`,
    title: metaTitle,
    subject: String(rounds[0]?.subject ?? 'Multidisciplinar'),
    description: 'Paquete importado desde hoja de cálculo CSV.',
    defaultStartingBudget: SUBASTA_DEFAULT_CONFIG.startingBudget,
    defaultReward: SUBASTA_DEFAULT_CONFIG.rewardDefault,
    defaultPenalty: SUBASTA_DEFAULT_CONFIG.penaltyDefault,
    defaultBidIncrement: SUBASTA_DEFAULT_CONFIG.bidIncrement,
    defaultAuctionDurationSec: SUBASTA_DEFAULT_CONFIG.auctionDurationSec,
    defaultSolvingDurationSec: SUBASTA_DEFAULT_CONFIG.solvingDurationSec,
    rounds,
  });
}
