import {
  ESCAPE_DEFAULT_DURATION_SEC,
  ESCAPE_DEFAULT_HINT_PENALTY_SEC,
  ESCAPE_DEFAULT_WRONG_PENALTY_SEC,
  normalizeCodeAnswer,
  normalizeTextAnswer,
  parseDecimalNumber,
  safeImageUrl,
  splitFillTemplate,
} from './escapeLogic.ts';
import {
  ESCAPE_MAX_LOCKS,
  ESCAPE_MIN_LOCKS,
  type EscapeHint,
  type EscapeLock,
  type EscapeMatchPair,
  type EscapeOptionItem,
  type EscapeOrderItem,
  type EscapePack,
  type EscapePublicLock,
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

export function slugifyEscapeFilename(title: string): string {
  return (
    title
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'sala-escape'
  );
}

export function toPublicEscapeLock(
  lock: EscapeLock,
  seed: string,
  revealedHintIds: string[],
  defaultWrongPenaltySec = ESCAPE_DEFAULT_WRONG_PENALTY_SEC,
): EscapePublicLock {
  const revealedSet = new Set(revealedHintIds);
  const safeImg = safeImageUrl(lock.clueImageUrl) ?? undefined;
  const common = {
    id: lock.id,
    title: lock.title,
    subject: lock.subject,
    prompt: lock.prompt,
    clueText: lock.clueText,
    clueImageUrl: safeImg,
    wrongPenaltySec: lock.wrongPenaltySec ?? defaultWrongPenaltySec,
    hints: lock.hints.map((h) => {
      const revealed = revealedSet.has(h.id);
      return {
        id: h.id,
        penaltySec: h.penaltySec,
        revealed,
        text: revealed ? h.text : null,
      };
    }),
  };

  switch (lock.type) {
    case 'code': {
      const cleaned = normalizeCodeAnswer(lock.solution);
      return {
        ...common,
        type: 'code',
        numericOnly: lock.numericOnly ?? /^\d+$/.test(cleaned),
        lengthHint: cleaned.length,
        placeholder:
          lock.placeholder ||
          (lock.numericOnly ?? /^\d+$/.test(cleaned)
            ? `Código de ${cleaned.length} dígitos`
            : `Código de ${cleaned.length} caracteres`),
      };
    }
    case 'word':
      return {
        ...common,
        type: 'word',
        placeholder: lock.placeholder || 'Escribe la palabra clave...',
      };
    case 'number':
      return {
        ...common,
        type: 'number',
        unit: lock.unit,
        placeholder: lock.placeholder || 'Introduce el valor numérico',
      };
    case 'choice':
      return {
        ...common,
        type: 'choice',
        options: seededShuffle(lock.options, `${seed}:${lock.id}:choice`, true),
      };
    case 'multiselect':
      return {
        ...common,
        type: 'multiselect',
        options: seededShuffle(lock.options, `${seed}:${lock.id}:multi`, true),
        expectedCountHint: lock.correctOptionIds.length,
      };
    case 'fill': {
      const { segments, blankCount } = splitFillTemplate(lock.template);
      return {
        ...common,
        type: 'fill',
        segments,
        blankCount,
      };
    }
    case 'order':
      return {
        ...common,
        type: 'order',
        items: seededShuffle(lock.items, `${seed}:${lock.id}:order`, true),
      };
    case 'match': {
      const leftItems = lock.pairs.map((p) => ({ id: p.id, label: p.left }));
      const rawRight = lock.pairs.map((p) => ({ id: p.id, label: p.right }));
      return {
        ...common,
        type: 'match',
        leftItems,
        rightItems: seededShuffle(rawRight, `${seed}:${lock.id}:match`, true),
      };
    }
  }
}

export interface EscapePackValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  pack: EscapePack | null;
}

function asNonEmptyString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function validateAndNormalizeEscapePack(
  raw: unknown,
): EscapePackValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!raw || typeof raw !== 'object') {
    return {
      valid: false,
      errors: ['El contenido no es un objeto JSON válido.'],
      warnings,
      pack: null,
    };
  }

  const obj = raw as Record<string, unknown>;
  const id = asNonEmptyString(obj.id, 64) || 'pack-personalizado';
  const title = asNonEmptyString(obj.title, 90);
  const subject = asNonEmptyString(obj.subject, 60) || 'Multidisciplinar';
  const description = asNonEmptyString(obj.description, 260);
  const level = asNonEmptyString(obj.level, 50) || undefined;

  if (title.length < 2) {
    errors.push('El título de la sala de escape es obligatorio (mínimo 2 caracteres).');
  }

  const rawDuration = Number(obj.defaultDurationSec);
  const defaultDurationSec =
    Number.isFinite(rawDuration) && rawDuration >= 120 && rawDuration <= 7200
      ? Math.round(rawDuration)
      : ESCAPE_DEFAULT_DURATION_SEC;
  if (obj.defaultDurationSec !== undefined && defaultDurationSec !== Math.round(rawDuration)) {
    warnings.push('La duración debe estar entre 2 y 120 minutos; se ajustó al valor predeterminado.');
  }

  const rawWrongPenalty = Number(obj.defaultWrongPenaltySec);
  const defaultWrongPenaltySec =
    Number.isFinite(rawWrongPenalty) && rawWrongPenalty >= 0 && rawWrongPenalty <= 300
      ? Math.round(rawWrongPenalty)
      : ESCAPE_DEFAULT_WRONG_PENALTY_SEC;

  if (!Array.isArray(obj.locks)) {
    errors.push('El paquete debe incluir un array «locks» con los candados.');
    return { valid: false, errors, warnings, pack: null };
  }
  if (obj.locks.length < ESCAPE_MIN_LOCKS) {
    errors.push(`Una sala de escape debe tener al menos ${ESCAPE_MIN_LOCKS} candados.`);
  }
  if (obj.locks.length > ESCAPE_MAX_LOCKS) {
    errors.push(`Una sala de escape admite un máximo de ${ESCAPE_MAX_LOCKS} candados.`);
  }

  const seenLockIds = new Set<string>();
  const normalizedLocks: EscapeLock[] = [];

  obj.locks.slice(0, ESCAPE_MAX_LOCKS).forEach((rawLock, idx) => {
    const label = `Candado ${idx + 1}`;
    if (!rawLock || typeof rawLock !== 'object') {
      errors.push(`${label}: formato inválido.`);
      return;
    }
    const lk = rawLock as Record<string, unknown>;
    const rawId = asNonEmptyString(lk.id, 64) || `lock-${idx + 1}`;
    const lockId = seenLockIds.has(rawId) ? `${rawId}-${idx + 1}` : rawId;
    seenLockIds.add(lockId);

    const lockTitle = asNonEmptyString(lk.title, 80);
    const lockSubject = asNonEmptyString(lk.subject, 50) || subject;
    const prompt = asNonEmptyString(lk.prompt, 420);
    const clueText = asNonEmptyString(lk.clueText, 400) || undefined;
    const explanation = asNonEmptyString(lk.explanation, 420) || undefined;

    let clueImageUrl: string | undefined;
    if (typeof lk.clueImageUrl === 'string' && lk.clueImageUrl.trim()) {
      const checked = safeImageUrl(lk.clueImageUrl);
      if (!checked) {
        errors.push(
          `${label}: la URL de la imagen de pista debe comenzar por https://, http:// o ser una imagen base64 válida.`,
        );
      } else {
        clueImageUrl = checked;
      }
    }

    if (lockTitle.length < 2) {
      errors.push(`${label}: falta el título.`);
    }
    if (prompt.length < 4) {
      errors.push(`${label}: falta el enunciado del enigma.`);
    }

    const rawWrong =
      lk.wrongPenaltySec !== undefined ? Number(lk.wrongPenaltySec) : defaultWrongPenaltySec;
    const wrongPenaltySec =
      Number.isFinite(rawWrong) && rawWrong >= 0 && rawWrong <= 300
        ? Math.round(rawWrong)
        : defaultWrongPenaltySec;

    const hints: EscapeHint[] = [];
    if (Array.isArray(lk.hints)) {
      const seenHintIds = new Set<string>();
      lk.hints.slice(0, 4).forEach((rawH, hIdx) => {
        if (!rawH || typeof rawH !== 'object') return;
        const ho = rawH as Record<string, unknown>;
        const text = asNonEmptyString(ho.text, 280);
        if (!text) return;
        const hIdRaw = asNonEmptyString(ho.id, 48) || `h-${idx + 1}-${hIdx + 1}`;
        const hId = seenHintIds.has(hIdRaw) ? `${hIdRaw}-${hIdx + 1}` : hIdRaw;
        seenHintIds.add(hId);
        const rawPen = Number(ho.penaltySec);
        const penaltySec =
          Number.isFinite(rawPen) && rawPen >= 0 && rawPen <= 600
            ? Math.round(rawPen)
            : ESCAPE_DEFAULT_HINT_PENALTY_SEC;
        hints.push({ id: hId, text, penaltySec });
      });
    }
    if (hints.length === 0) {
      warnings.push(`${label}: no tiene pistas configuradas.`);
    }

    const type = lk.type;
    if (type === 'code') {
      const solution = normalizeCodeAnswer(asNonEmptyString(lk.solution, 24));
      if (!solution || solution.length < 1 || solution.length > 16) {
        errors.push(`${label}: el código solución debe tener entre 1 y 16 caracteres.`);
        return;
      }
      normalizedLocks.push({
        id: lockId,
        type: 'code',
        title: lockTitle || label,
        subject: lockSubject,
        prompt,
        clueText,
        clueImageUrl,
        explanation,
        hints,
        wrongPenaltySec,
        solution,
        numericOnly:
          typeof lk.numericOnly === 'boolean' ? lk.numericOnly : /^\d+$/.test(solution),
        placeholder: asNonEmptyString(lk.placeholder, 60) || undefined,
      });
    } else if (type === 'word') {
      const rawAnswers = Array.isArray(lk.acceptedAnswers)
        ? lk.acceptedAnswers
        : typeof lk.acceptedAnswers === 'string'
          ? lk.acceptedAnswers.split(/[,;/\n]/)
          : [];
      const cleaned: string[] = [];
      const seenNorm = new Set<string>();
      for (const item of rawAnswers) {
        const s = asNonEmptyString(item, 80);
        const norm = normalizeTextAnswer(s);
        if (!norm || seenNorm.has(norm)) continue;
        seenNorm.add(norm);
        cleaned.push(s);
      }
      if (cleaned.length === 0) {
        errors.push(`${label}: indica al menos una palabra clave válida.`);
        return;
      }
      normalizedLocks.push({
        id: lockId,
        type: 'word',
        title: lockTitle || label,
        subject: lockSubject,
        prompt,
        clueText,
        clueImageUrl,
        explanation,
        hints,
        wrongPenaltySec,
        acceptedAnswers: cleaned.slice(0, 12),
        placeholder: asNonEmptyString(lk.placeholder, 60) || undefined,
      });
    } else if (type === 'order') {
      const items: EscapeOrderItem[] = [];
      const seenItemIds = new Set<string>();
      if (Array.isArray(lk.items)) {
        lk.items.slice(0, 8).forEach((rawIt, itIdx) => {
          if (!rawIt || typeof rawIt !== 'object') return;
          const io = rawIt as Record<string, unknown>;
          const itemLabel = asNonEmptyString(io.label, 120);
          if (!itemLabel) return;
          const rawItId = asNonEmptyString(io.id, 48) || `it-${idx + 1}-${itIdx + 1}`;
          const itId = seenItemIds.has(rawItId) ? `${rawItId}-${itIdx + 1}` : rawItId;
          seenItemIds.add(itId);
          items.push({ id: itId, label: itemLabel });
        });
      }
      if (items.length < 3) {
        errors.push(`${label}: el candado de secuencia necesita al menos 3 elementos.`);
        return;
      }
      normalizedLocks.push({
        id: lockId,
        type: 'order',
        title: lockTitle || label,
        subject: lockSubject,
        prompt,
        clueText,
        clueImageUrl,
        explanation,
        hints,
        wrongPenaltySec,
        items,
      });
    } else if (type === 'match') {
      const pairs: EscapeMatchPair[] = [];
      const seenPairIds = new Set<string>();
      if (Array.isArray(lk.pairs)) {
        lk.pairs.slice(0, 8).forEach((rawPair, pIdx) => {
          if (!rawPair || typeof rawPair !== 'object') return;
          const po = rawPair as Record<string, unknown>;
          const left = asNonEmptyString(po.left, 100);
          const right = asNonEmptyString(po.right, 100);
          if (!left || !right) return;
          const rawPId = asNonEmptyString(po.id, 48) || `p-${idx + 1}-${pIdx + 1}`;
          const pId = seenPairIds.has(rawPId) ? `${rawPId}-${pIdx + 1}` : rawPId;
          seenPairIds.add(pId);
          pairs.push({ id: pId, left, right });
        });
      }
      if (pairs.length < 3) {
        errors.push(`${label}: el candado de conexiones necesita al menos 3 parejas.`);
        return;
      }
      normalizedLocks.push({
        id: lockId,
        type: 'match',
        title: lockTitle || label,
        subject: lockSubject,
        prompt,
        clueText,
        clueImageUrl,
        explanation,
        hints,
        wrongPenaltySec,
        pairs,
      });
    } else if (type === 'number') {
      const parsedSol =
        typeof lk.solution === 'number' && Number.isFinite(lk.solution)
          ? lk.solution
          : typeof lk.solution === 'string'
            ? parseDecimalNumber(lk.solution)
            : null;
      if (parsedSol === null) {
        errors.push(`${label}: el resultado numérico solución no es válido.`);
        return;
      }
      const rawTol = lk.tolerance !== undefined ? Number(lk.tolerance) : 0;
      const tolerance =
        Number.isFinite(rawTol) && rawTol >= 0 && rawTol <= 1e6 ? rawTol : 0;
      normalizedLocks.push({
        id: lockId,
        type: 'number',
        title: lockTitle || label,
        subject: lockSubject,
        prompt,
        clueText,
        clueImageUrl,
        explanation,
        hints,
        wrongPenaltySec,
        solution: parsedSol,
        tolerance,
        unit: asNonEmptyString(lk.unit, 24) || undefined,
        placeholder: asNonEmptyString(lk.placeholder, 60) || undefined,
      });
    } else if (type === 'choice' || type === 'multiselect') {
      const options: EscapeOptionItem[] = [];
      const seenOptIds = new Set<string>();
      if (Array.isArray(lk.options)) {
        lk.options.slice(0, 8).forEach((rawOpt, oIdx) => {
          if (!rawOpt || typeof rawOpt !== 'object') return;
          const oo = rawOpt as Record<string, unknown>;
          const optLabel = asNonEmptyString(oo.label, 140);
          if (!optLabel) return;
          const rawOId = asNonEmptyString(oo.id, 48) || `opt-${idx + 1}-${oIdx + 1}`;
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
        const correctOptionId = asNonEmptyString(lk.correctOptionId, 48);
        if (!options.some((o) => o.id === correctOptionId)) {
          errors.push(`${label}: debes seleccionar cuál es la opción correcta.`);
          return;
        }
        normalizedLocks.push({
          id: lockId,
          type: 'choice',
          title: lockTitle || label,
          subject: lockSubject,
          prompt,
          clueText,
          clueImageUrl,
          explanation,
          hints,
          wrongPenaltySec,
          options,
          correctOptionId,
        });
      } else {
        const rawIds = Array.isArray(lk.correctOptionIds) ? lk.correctOptionIds : [];
        const correctOptionIds = [
          ...new Set(
            rawIds
              .map((v) => asNonEmptyString(v, 48))
              .filter((id) => options.some((o) => o.id === id)),
          ),
        ];
        if (correctOptionIds.length === 0) {
          errors.push(`${label}: marca al menos una opción correcta.`);
          return;
        }
        normalizedLocks.push({
          id: lockId,
          type: 'multiselect',
          title: lockTitle || label,
          subject: lockSubject,
          prompt,
          clueText,
          clueImageUrl,
          explanation,
          hints,
          wrongPenaltySec,
          options,
          correctOptionIds,
        });
      }
    } else if (type === 'fill') {
      const template = asNonEmptyString(lk.template, 500);
      const { blankCount } = splitFillTemplate(template);
      if (blankCount < 1 || blankCount > 6) {
        errors.push(
          `${label}: la frase debe incluir entre 1 y 6 huecos con el formato {{hueco}}.`,
        );
        return;
      }
      const rawAns = Array.isArray(lk.answers) ? lk.answers : [];
      const answers = rawAns
        .slice(0, blankCount)
        .map((a) => asNonEmptyString(a, 120));
      if (
        answers.length !== blankCount ||
        answers.some((a) => !normalizeTextAnswer(a))
      ) {
        errors.push(
          `${label}: indica una respuesta válida para cada hueco ({{hueco}}).`,
        );
        return;
      }
      normalizedLocks.push({
        id: lockId,
        type: 'fill',
        title: lockTitle || label,
        subject: lockSubject,
        prompt,
        clueText,
        clueImageUrl,
        explanation,
        hints,
        wrongPenaltySec,
        template,
        answers,
      });
    } else {
      errors.push(`${label}: tipo de candado no reconocido (${String(type)}).`);
    }
  });

  if (errors.length > 0) {
    return { valid: false, errors, warnings, pack: null };
  }

  return {
    valid: true,
    errors: [],
    warnings,
    pack: {
      format: 'escape-room-v1',
      id,
      title,
      subject,
      description,
      level,
      defaultDurationSec,
      defaultWrongPenaltySec,
      locks: normalizedLocks,
    },
  };
}

export function parseEscapePackJson(jsonText: string): EscapePackValidationResult {
  try {
    const parsed = JSON.parse(jsonText) as unknown;
    return validateAndNormalizeEscapePack(parsed);
  } catch {
    return {
      valid: false,
      errors: ['El archivo no contiene un JSON válido. Revisa comas y comillas.'],
      warnings: [],
      pack: null,
    };
  }
}

export function serializeEscapePackJson(pack: EscapePack): string {
  return JSON.stringify(pack, null, 2);
}
