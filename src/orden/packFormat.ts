import type {
  OrdenCard,
  OrdenClassifyCategory,
  OrdenClassifyItem,
  OrdenClassifyRound,
  OrdenConnectPair,
  OrdenConnectRound,
  OrdenOrderRound,
  OrdenPack,
  OrdenPublicRound,
  OrdenRound,
  OrdenTimelineItem,
  OrdenTimelineRound,
} from './protocol';
import { buildTimelineTicks, defaultToleranceForPeriod } from './ordenLogic';

export const ORDEN_PACK_FORMAT = 'orden-conexiones-v1' as const;

export const ORDEN_SUBJECT_OPTIONS = [
  'Multiasignatura',
  'Historia',
  'Geografía',
  'Lengua',
  'Inglés',
  'Matemáticas',
  'Física',
  'Química',
  'Filosofía',
  'Biología',
  'Economía',
  'Tecnología',
] as const;

export interface PackValidationResult {
  valid: boolean;
  errors: string[];
  pack: OrdenPack | null;
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

function slugId(prefix: string, index: number, raw: unknown): string {
  const cleaned =
    typeof raw === 'string'
      ? raw
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '')
          .slice(0, 32)
      : '';
  return cleaned || `${prefix}_${index + 1}`;
}

function ensureUniqueIds<T extends { id: string }>(items: T[], prefix: string): T[] {
  const seen = new Set<string>();
  return items.map((item, idx) => {
    let id = item.id || `${prefix}_${idx + 1}`;
    let counter = 2;
    while (seen.has(id)) {
      id = `${item.id || prefix}_${counter}`;
      counter++;
    }
    seen.add(id);
    return { ...item, id };
  });
}

export function validateAndNormalizePack(raw: unknown): PackValidationResult {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      errors: ['El archivo no contiene un objeto de paquete válido.'],
      pack: null,
    };
  }

  const obj = raw as Record<string, unknown>;
  const title = cleanText(obj.title, 100);
  if (title.length < 2) {
    errors.push('El título del paquete debe tener al menos 2 caracteres.');
  }

  const subject = cleanText(obj.subject, 50) || 'Multiasignatura';
  const description = cleanText(obj.description, 260);
  const level = cleanText(obj.level, 50) || undefined;
  const id = slugId('pack', 0, obj.id || title);

  if (!Array.isArray(obj.rounds) || obj.rounds.length === 0) {
    errors.push('El paquete debe incluir al menos 1 reto en la lista "rounds".');
    return { valid: false, errors, pack: null };
  }

  if (obj.rounds.length > 20) {
    errors.push('El paquete no puede tener más de 20 retos.');
  }

  const normalizedRounds: OrdenRound[] = [];

  obj.rounds.slice(0, 20).forEach((rawRound, rIdx) => {
    const rLabel = `Reto ${rIdx + 1}`;
    if (!rawRound || typeof rawRound !== 'object' || Array.isArray(rawRound)) {
      errors.push(`${rLabel}: formato inválido.`);
      return;
    }
    const rObj = rawRound as Record<string, unknown>;
    const rType = rObj.type;
    const rTitle = cleanText(rObj.title, 100);
    const rPrompt = cleanText(rObj.prompt, 240);
    const rSubject = cleanText(rObj.subject, 50) || subject;
    const rExplanation = cleanText(rObj.explanation, 400) || undefined;
    const rId = slugId('reto', rIdx, rObj.id);

    if (rTitle.length < 2) {
      errors.push(`${rLabel}: falta un título descriptivo (mín. 2 caracteres).`);
    }
    if (rPrompt.length < 4) {
      errors.push(`${rLabel}: falta la consigna o pregunta (mín. 4 caracteres).`);
    }

    if (rType === 'order') {
      if (!Array.isArray(rObj.items) || rObj.items.length < 3) {
        errors.push(`${rLabel} (Ordenar): necesita al menos 3 tarjetas.`);
        return;
      }
      if (rObj.items.length > 8) {
        errors.push(`${rLabel} (Ordenar): máximo 8 tarjetas por reto.`);
      }
      const items: OrdenCard[] = [];
      rObj.items.slice(0, 8).forEach((rawItem, iIdx) => {
        if (!rawItem || typeof rawItem !== 'object') {
          errors.push(`${rLabel}: tarjeta ${iIdx + 1} inválida.`);
          return;
        }
        const iObj = rawItem as Record<string, unknown>;
        const label = cleanText(iObj.label, 120);
        if (!label) {
          errors.push(`${rLabel}: la tarjeta ${iIdx + 1} está vacía.`);
          return;
        }
        items.push({
          id: slugId('item', iIdx, iObj.id),
          label,
          hint: cleanText(iObj.hint, 120) || undefined,
        });
      });

      const round: OrdenOrderRound = {
        id: rId,
        type: 'order',
        title: rTitle,
        prompt: rPrompt,
        subject: rSubject,
        explanation: rExplanation,
        axisLeft: cleanText(rObj.axisLeft, 40) || undefined,
        axisRight: cleanText(rObj.axisRight, 40) || undefined,
        items: ensureUniqueIds(items, 'item'),
      };
      if (round.items.length >= 3) {
        normalizedRounds.push(round);
      }
      return;
    }

    if (rType === 'classify') {
      if (!Array.isArray(rObj.categories) || rObj.categories.length < 2) {
        errors.push(`${rLabel} (Clasificar): necesita al menos 2 categorías.`);
        return;
      }
      if (rObj.categories.length > 5) {
        errors.push(`${rLabel} (Clasificar): máximo 5 categorías por reto.`);
      }
      const categories: OrdenClassifyCategory[] = [];
      rObj.categories.slice(0, 5).forEach((rawCat, cIdx) => {
        if (!rawCat || typeof rawCat !== 'object') {
          errors.push(`${rLabel}: categoría ${cIdx + 1} inválida.`);
          return;
        }
        const cObj = rawCat as Record<string, unknown>;
        const label = cleanText(cObj.label, 60);
        if (!label) {
          errors.push(`${rLabel}: la categoría ${cIdx + 1} está vacía.`);
          return;
        }
        categories.push({
          id: slugId('cat', cIdx, cObj.id),
          label,
        });
      });
      const uniqueCats = ensureUniqueIds(categories, 'cat');
      const catIdSet = new Set(uniqueCats.map((c) => c.id));

      if (!Array.isArray(rObj.items) || rObj.items.length < 3) {
        errors.push(`${rLabel} (Clasificar): necesita al menos 3 tarjetas.`);
        return;
      }
      if (rObj.items.length > 12) {
        errors.push(`${rLabel} (Clasificar): máximo 12 tarjetas por reto.`);
      }

      const items: OrdenClassifyItem[] = [];
      rObj.items.slice(0, 12).forEach((rawItem, iIdx) => {
        if (!rawItem || typeof rawItem !== 'object') {
          errors.push(`${rLabel}: tarjeta ${iIdx + 1} inválida.`);
          return;
        }
        const iObj = rawItem as Record<string, unknown>;
        const label = cleanText(iObj.label, 120);
        const categoryId = slugId('cat', 0, iObj.categoryId);
        if (!label) {
          errors.push(`${rLabel}: la tarjeta ${iIdx + 1} está vacía.`);
          return;
        }
        if (!catIdSet.has(categoryId)) {
          errors.push(
            `${rLabel}: la tarjeta "${label}" referencia una categoría inexistente (${String(iObj.categoryId ?? '')}).`,
          );
          return;
        }
        items.push({
          id: slugId('item', iIdx, iObj.id),
          label,
          hint: cleanText(iObj.hint, 120) || undefined,
          categoryId,
        });
      });

      const round: OrdenClassifyRound = {
        id: rId,
        type: 'classify',
        title: rTitle,
        prompt: rPrompt,
        subject: rSubject,
        explanation: rExplanation,
        categories: uniqueCats,
        items: ensureUniqueIds(items, 'item'),
      };
      if (round.categories.length >= 2 && round.items.length >= 3) {
        normalizedRounds.push(round);
      }
      return;
    }

    if (rType === 'connect') {
      if (!Array.isArray(rObj.pairs) || rObj.pairs.length < 3) {
        errors.push(`${rLabel} (Conectar): necesita al menos 3 parejas.`);
        return;
      }
      if (rObj.pairs.length > 8) {
        errors.push(`${rLabel} (Conectar): máximo 8 parejas por reto.`);
      }
      const pairs: OrdenConnectPair[] = [];
      const seenRight = new Set<string>();
      rObj.pairs.slice(0, 8).forEach((rawPair, pIdx) => {
        if (!rawPair || typeof rawPair !== 'object') {
          errors.push(`${rLabel}: pareja ${pIdx + 1} inválida.`);
          return;
        }
        const pObj = rawPair as Record<string, unknown>;
        const left = cleanText(pObj.left, 110);
        const right = cleanText(pObj.right, 110);
        if (!left || !right) {
          errors.push(`${rLabel}: la pareja ${pIdx + 1} necesita ambos lados.`);
          return;
        }
        const rightKey = right.toLowerCase();
        if (seenRight.has(rightKey)) {
          errors.push(`${rLabel}: la opción derecha "${right}" está duplicada.`);
          return;
        }
        seenRight.add(rightKey);
        pairs.push({
          id: slugId('pair', pIdx, pObj.id),
          left,
          right,
          hint: cleanText(pObj.hint, 120) || undefined,
        });
      });

      const round: OrdenConnectRound = {
        id: rId,
        type: 'connect',
        title: rTitle,
        prompt: rPrompt,
        subject: rSubject,
        explanation: rExplanation,
        leftLabel: cleanText(rObj.leftLabel, 40) || undefined,
        rightLabel: cleanText(rObj.rightLabel, 40) || undefined,
        pairs: ensureUniqueIds(pairs, 'pair'),
      };
      if (round.pairs.length >= 3) {
        normalizedRounds.push(round);
      }
      return;
    }

    if (rType === 'timeline') {
      const startYear = Number(rObj.startYear);
      const endYear = Number(rObj.endYear);
      if (!Number.isFinite(startYear) || !Number.isFinite(endYear) || endYear <= startYear) {
        errors.push(`${rLabel} (Línea temporal): el año final debe ser mayor que el inicial.`);
        return;
      }
      if (endYear - startYear > 5000) {
        errors.push(`${rLabel} (Línea temporal): el rango máximo permitido es de 5000 años.`);
        return;
      }
      if (!Array.isArray(rObj.items) || rObj.items.length < 2) {
        errors.push(`${rLabel} (Línea temporal): necesita al menos 2 eventos con fecha.`);
        return;
      }
      if (rObj.items.length > 8) {
        errors.push(`${rLabel} (Línea temporal): máximo 8 eventos por reto.`);
      }
      const items: OrdenTimelineItem[] = [];
      rObj.items.slice(0, 8).forEach((rawItem, iIdx) => {
        if (!rawItem || typeof rawItem !== 'object') {
          errors.push(`${rLabel}: evento ${iIdx + 1} inválido.`);
          return;
        }
        const iObj = rawItem as Record<string, unknown>;
        const label = cleanText(iObj.label, 120);
        const year = Number(iObj.year);
        if (!label) {
          errors.push(`${rLabel}: el evento ${iIdx + 1} está vacío.`);
          return;
        }
        if (!Number.isFinite(year) || year < startYear || year > endYear) {
          errors.push(
            `${rLabel}: el evento "${label}" debe tener un año entre ${Math.round(startYear)} y ${Math.round(endYear)}.`,
          );
          return;
        }
        items.push({
          id: slugId('ev', iIdx, iObj.id),
          label,
          year: Math.round(year),
          hint: cleanText(iObj.hint, 120) || undefined,
        });
      });

      const showDates = typeof rObj.showDates === 'boolean' ? rObj.showDates : true;
      const rawTol = Number(rObj.toleranceYears);
      const toleranceYears =
        Number.isFinite(rawTol) && rawTol >= 0
          ? Math.min(Math.round(rawTol), Math.max(0, Math.round((endYear - startYear) / 2)))
          : defaultToleranceForPeriod(startYear, endYear);

      const round: OrdenTimelineRound = {
        id: rId,
        type: 'timeline',
        title: rTitle,
        prompt: rPrompt,
        subject: rSubject,
        explanation: rExplanation,
        startYear: Math.round(startYear),
        endYear: Math.round(endYear),
        showDates,
        toleranceYears,
        items: ensureUniqueIds(items, 'ev'),
      };
      if (round.items.length >= 2) {
        normalizedRounds.push(round);
      }
      return;
    }

    errors.push(`${rLabel}: tipo "${String(rType)}" no reconocido (usa order, classify, connect o timeline).`);
  });

  if (errors.length > 0 || normalizedRounds.length === 0) {
    return {
      valid: false,
      errors: errors.length > 0 ? errors : ['No hay retos válidos en el paquete.'],
      pack: null,
    };
  }

  return {
    valid: true,
    errors: [],
    pack: {
      format: ORDEN_PACK_FORMAT,
      id,
      title,
      subject,
      description,
      level,
      rounds: ensureUniqueIds(normalizedRounds, 'reto'),
    },
  };
}

export function parsePackJson(rawJson: string): PackValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      valid: false,
      errors: ['El archivo JSON tiene errores de sintaxis y no se pudo leer.'],
      pack: null,
    };
  }
  return validateAndNormalizePack(parsed);
}

export function serializePackJson(pack: OrdenPack): string {
  return JSON.stringify({ ...pack, format: ORDEN_PACK_FORMAT }, null, 2);
}

/** Deterministic PRNG seeded by string so shuffles are reproducible in tests & rounds. */
export function seededRandom(seedStr: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function deterministicShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  const rand = seededRandom(seedStr);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Ensures shuffled cards never start in the exact solved order (when n >= 2). */
export function shuffleAvoidingOriginalOrder<T extends { id: string }>(
  items: T[],
  seedStr: string,
): T[] {
  if (items.length < 2) return [...items];
  let shuffled = deterministicShuffle(items, seedStr);
  const same = shuffled.every((item, idx) => item.id === items[idx].id);
  if (same) {
    shuffled = [...shuffled.slice(1), shuffled[0]];
  }
  return shuffled;
}

export function toPublicRound(
  round: OrdenRound,
  seed: string,
  showDatesOverride?: boolean,
): OrdenPublicRound {
  if (round.type === 'order') {
    return {
      id: round.id,
      type: 'order',
      title: round.title,
      prompt: round.prompt,
      subject: round.subject,
      axisLeft: round.axisLeft,
      axisRight: round.axisRight,
      items: shuffleAvoidingOriginalOrder(round.items, `${seed}:${round.id}:order`),
    };
  }
  if (round.type === 'classify') {
    return {
      id: round.id,
      type: 'classify',
      title: round.title,
      prompt: round.prompt,
      subject: round.subject,
      categories: round.categories.map((c) => ({ ...c })),
      items: deterministicShuffle(
        round.items.map(({ id, label, hint }) => ({ id, label, hint })),
        `${seed}:${round.id}:classify`,
      ),
    };
  }
  if (round.type === 'timeline') {
    const { ticks, stepYears } = buildTimelineTicks(round.startYear, round.endYear);
    return {
      id: round.id,
      type: 'timeline',
      title: round.title,
      prompt: round.prompt,
      subject: round.subject,
      startYear: round.startYear,
      endYear: round.endYear,
      ticks,
      stepYears,
      showDates: showDatesOverride ?? round.showDates,
      toleranceYears: round.toleranceYears,
      items: deterministicShuffle(
        round.items.map(({ id, label, hint }) => ({ id, label, hint })),
        `${seed}:${round.id}:timeline`,
      ),
    };
  }
  const leftItems = round.pairs.map((p) => ({
    id: p.id,
    label: p.left,
    hint: p.hint,
  }));
  const rightItems = shuffleAvoidingOriginalOrder(
    round.pairs.map((p) => ({ id: p.id, label: p.right })),
    `${seed}:${round.id}:connect`,
  );
  return {
    id: round.id,
    type: 'connect',
    title: round.title,
    prompt: round.prompt,
    subject: round.subject,
    leftLabel: round.leftLabel,
    rightLabel: round.rightLabel,
    leftItems,
    rightItems,
  };
}

function escapeCsvCell(value: string): string {
  const clean = value.replace(/\r?\n/g, ' ').trim();
  if (clean.includes(';') || clean.includes('"')) {
    return `"${clean.replace(/"/g, '""')}"`;
  }
  return clean;
}

/**
 * Simple spreadsheet CSV format (semicolon-separated for Spanish Excel):
 * Header: tipo;reto;consigna;asignatura;elemento;categoria_o_pareja;pista;explicacion
 * - order: rows in correct order; elemento = card label
 * - classify: elemento = card label; categoria_o_pareja = category label
 * - connect: elemento = left label; categoria_o_pareja = right label
 */
export function exportPackToCsv(pack: OrdenPack): string {
  const rows: string[] = [
    'tipo;reto;consigna;asignatura;elemento;categoria_o_pareja;pista;explicacion;anio_inicio;anio_fin;margen;mostrar_fechas',
  ];
  for (const round of pack.rounds) {
    if (round.type === 'order') {
      for (const item of round.items) {
        rows.push(
          [
            'order',
            round.title,
            round.prompt,
            round.subject,
            item.label,
            '',
            item.hint ?? '',
            round.explanation ?? '',
            '',
            '',
            '',
            '',
          ]
            .map(escapeCsvCell)
            .join(';'),
        );
      }
    } else if (round.type === 'classify') {
      const catMap = new Map(round.categories.map((c) => [c.id, c.label]));
      for (const item of round.items) {
        rows.push(
          [
            'classify',
            round.title,
            round.prompt,
            round.subject,
            item.label,
            catMap.get(item.categoryId) ?? '',
            item.hint ?? '',
            round.explanation ?? '',
            '',
            '',
            '',
            '',
          ]
            .map(escapeCsvCell)
            .join(';'),
        );
      }
    } else if (round.type === 'timeline') {
      for (const item of round.items) {
        rows.push(
          [
            'timeline',
            round.title,
            round.prompt,
            round.subject,
            item.label,
            String(item.year),
            item.hint ?? '',
            round.explanation ?? '',
            String(round.startYear),
            String(round.endYear),
            String(round.toleranceYears),
            round.showDates ? '1' : '0',
          ]
            .map(escapeCsvCell)
            .join(';'),
        );
      }
    } else {
      for (const pair of round.pairs) {
        rows.push(
          [
            'connect',
            round.title,
            round.prompt,
            round.subject,
            pair.left,
            pair.right,
            pair.hint ?? '',
            round.explanation ?? '',
            '',
            '',
            '',
            '',
          ]
            .map(escapeCsvCell)
            .join(';'),
        );
      }
    }
  }
  return `\uFEFF${rows.join('\n')}`;
}

function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function importPackFromCsv(
  rawCsv: string,
  meta?: { title?: string; subject?: string; description?: string },
): PackValidationResult {
  const cleaned = rawCsv.replace(/^\uFEFF/, '');
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    return {
      valid: false,
      errors: ['El archivo CSV debe incluir una cabecera y al menos una fila de datos.'],
      pack: null,
    };
  }
  const sep = lines[0].includes(';') ? ';' : ',';
  const header = splitCsvLine(lines[0], sep).map((h) => h.toLowerCase());
  const idx = (name: string) => header.indexOf(name);
  const iTipo = idx('tipo');
  const iReto = idx('reto');
  const iConsigna = idx('consigna');
  const iAsig = idx('asignatura');
  const iElem = idx('elemento');
  const iTarget = idx('categoria_o_pareja');
  const iPista = idx('pista');
  const iExp = idx('explicacion');
  const iStart = idx('anio_inicio');
  const iEnd = idx('anio_fin');
  const iMargin = idx('margen');
  const iShowDates = idx('mostrar_fechas');

  if (iTipo === -1 || iReto === -1 || iElem === -1) {
    return {
      valid: false,
      errors: [
        'Faltan columnas obligatorias en el CSV: "tipo", "reto" y "elemento".',
      ],
      pack: null,
    };
  }

  type Group = {
    type: string;
    title: string;
    prompt: string;
    subject: string;
    explanation: string;
    startYear?: string;
    endYear?: string;
    toleranceYears?: string;
    showDates?: string;
    rows: { elem: string; target: string; hint: string }[];
  };
  const groups = new Map<string, Group>();

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], sep);
    const type = (cols[iTipo] ?? '').toLowerCase();
    const title = cols[iReto] ?? '';
    const prompt = iConsigna >= 0 ? cols[iConsigna] ?? '' : '';
    const subject = iAsig >= 0 ? cols[iAsig] ?? '' : '';
    const elem = cols[iElem] ?? '';
    const target = iTarget >= 0 ? cols[iTarget] ?? '' : '';
    const hint = iPista >= 0 ? cols[iPista] ?? '' : '';
    const explanation = iExp >= 0 ? cols[iExp] ?? '' : '';
    const startYear = iStart >= 0 ? cols[iStart] ?? '' : '';
    const endYear = iEnd >= 0 ? cols[iEnd] ?? '' : '';
    const toleranceYears = iMargin >= 0 ? cols[iMargin] ?? '' : '';
    const showDates = iShowDates >= 0 ? cols[iShowDates] ?? '' : '';
    if (!title || !elem) continue;

    const key = `${type}::${title.toLowerCase()}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        type,
        title,
        prompt: prompt || `Resuelve el reto: ${title}`,
        subject: subject || meta?.subject || 'Multiasignatura',
        explanation,
        startYear: startYear || undefined,
        endYear: endYear || undefined,
        toleranceYears: toleranceYears || undefined,
        showDates: showDates || undefined,
        rows: [],
      };
      groups.set(key, g);
    } else {
      if (!g.explanation && explanation) g.explanation = explanation;
      if (!g.startYear && startYear) g.startYear = startYear;
      if (!g.endYear && endYear) g.endYear = endYear;
      if (!g.toleranceYears && toleranceYears) g.toleranceYears = toleranceYears;
      if (!g.showDates && showDates) g.showDates = showDates;
    }
    g.rows.push({ elem, target, hint });
  }

  const rounds: unknown[] = [];
  let rIdx = 0;
  for (const g of groups.values()) {
    rIdx++;
    if (g.type === 'order') {
      rounds.push({
        id: `reto_${rIdx}`,
        type: 'order',
        title: g.title,
        prompt: g.prompt,
        subject: g.subject,
        explanation: g.explanation || undefined,
        items: g.rows.map((r, k) => ({
          id: `item_${k + 1}`,
          label: r.elem,
          hint: r.hint || undefined,
        })),
      });
    } else if (g.type === 'classify') {
      const catMap = new Map<string, string>();
      const categories: OrdenClassifyCategory[] = [];
      for (const r of g.rows) {
        if (!r.target) continue;
        const cKey = r.target.toLowerCase();
        if (!catMap.has(cKey)) {
          const cid = `cat_${categories.length + 1}`;
          catMap.set(cKey, cid);
          categories.push({ id: cid, label: r.target });
        }
      }
      rounds.push({
        id: `reto_${rIdx}`,
        type: 'classify',
        title: g.title,
        prompt: g.prompt,
        subject: g.subject,
        explanation: g.explanation || undefined,
        categories,
        items: g.rows.map((r, k) => ({
          id: `item_${k + 1}`,
          label: r.elem,
          categoryId: catMap.get(r.target.toLowerCase()) ?? '',
          hint: r.hint || undefined,
        })),
      });
    } else if (g.type === 'connect') {
      rounds.push({
        id: `reto_${rIdx}`,
        type: 'connect',
        title: g.title,
        prompt: g.prompt,
        subject: g.subject,
        explanation: g.explanation || undefined,
        pairs: g.rows.map((r, k) => ({
          id: `pair_${k + 1}`,
          left: r.elem,
          right: r.target,
          hint: r.hint || undefined,
        })),
      });
    } else if (g.type === 'timeline') {
      const years = g.rows.map((r) => Number(r.target)).filter((n) => Number.isFinite(n));
      const minY = years.length > 0 ? Math.min(...years) : 0;
      const maxY = years.length > 0 ? Math.max(...years) : 100;
      const startYear = g.startYear !== undefined ? Number(g.startYear) : Math.floor(minY / 10) * 10;
      const endYear = g.endYear !== undefined ? Number(g.endYear) : Math.ceil(maxY / 10) * 10;
      const showDates =
        g.showDates === undefined ? true : !['0', 'false', 'no'].includes(g.showDates.toLowerCase());
      rounds.push({
        id: `reto_${rIdx}`,
        type: 'timeline',
        title: g.title,
        prompt: g.prompt,
        subject: g.subject,
        explanation: g.explanation || undefined,
        startYear,
        endYear,
        toleranceYears: g.toleranceYears !== undefined ? Number(g.toleranceYears) : undefined,
        showDates,
        items: g.rows.map((r, k) => ({
          id: `ev_${k + 1}`,
          label: r.elem,
          year: Number(r.target),
          hint: r.hint || undefined,
        })),
      });
    } else {
      return {
        valid: false,
        errors: [`Tipo desconocido "${g.type}" en el reto "${g.title}". Usa order, classify, connect o timeline.`],
        pack: null,
      };
    }
  }

  return validateAndNormalizePack({
    format: ORDEN_PACK_FORMAT,
    id: slugId('csv', 0, meta?.title || 'importado'),
    title: meta?.title?.trim() || 'Paquete importado CSV',
    subject: meta?.subject?.trim() || 'Multiasignatura',
    description: meta?.description?.trim() || 'Importado desde hoja de cálculo CSV.',
    rounds,
  });
}

export function slugifyFilename(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'paquete_orden'
  );
}
