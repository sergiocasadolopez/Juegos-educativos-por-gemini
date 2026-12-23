import { CLASS_DEFINITIONS, type PowerId } from './classes';
import {
  computeGridLayout,
  getAdjacentRooms,
  getCardinalDirection,
  getPageDisplayLabel,
  type CardinalDirection,
  type NormalizedGridLayout,
  type StoryData,
  type StoryGraphAnalysis,
} from './storyFormat';
import type { AssignedMember, BuiltTeam } from './teamBuilder';

export type TeamStatus = 'playing' | 'ended' | 'defeated';

export interface HistoryEntry {
  step: number;
  pageId: string;
  pageTitle: string;
  choiceText?: string;
  eventNote?: string;
  hpAfter: number;
  timestamp: number;
}

export interface TeamGameState {
  id: string;
  name: string;
  color: string;
  members: AssignedMember[];
  currentPageId: string;
  visitedPageIds: string[];
  backStack: string[]; // Previous rooms for Rogue's Sombra Sigilosa
  hp: number;
  maxHp: number;
  shieldActive: boolean;
  ganzuaArmed: boolean; // Tracks if Rogue used Ganzúa on current room for disadvantage check
  powersRemaining: Record<PowerId, number>;
  eliminatedChoicesByPage: Record<string, string[]>;
  hintsByPage: Record<string, string[]>;
  votes: Record<string, string>; // studentId -> choiceId
  activeChallengePageId: string | null;
  resolvedChallengePageIds: string[];
  challengeVotes: Record<string, number>; // studentId -> optionIndex
  eliminatedChallengeOptionsByPage: Record<string, number[]>;
  challengesPassed: number;
  challengesFailed: number;
  lastChallengeResult: {
    pageId: string;
    title: string;
    passed: boolean;
    message: string;
    hpDelta: number;
    blockedByShield: boolean;
  } | null;
  status: TeamStatus;
  trapsTriggered: number;
  powersUsed: number;
  powersUsedByMember: Record<string, number>;
  votesCastByMember: Record<string, number>;
  history: HistoryEntry[];
  lastFeedback: string | null;
  lastFeedbackTone: 'neutral' | 'good' | 'warning' | 'danger';
  finishedAt: number | null;
}

export function createTeamGameState(
  team: BuiltTeam,
  story: StoryData,
  now = Date.now(),
): TeamGameState {
  let maxHp = 100;
  for (const m of team.members) {
    maxHp += CLASS_DEFINITIONS[m.roleClass].hpBonus;
  }
  maxHp = Math.max(60, maxHp);

  const hasRole = (role: AssignedMember['roleClass']) =>
    team.members.some((m) => m.roleClass === role);

  const powersRemaining: Record<PowerId, number> = {
    escudo: hasRole('caballero') ? CLASS_DEFINITIONS.caballero.powers[0].charges : 0,
    vision_runica: hasRole('mago') ? CLASS_DEFINITIONS.mago.powers[0].charges : 0,
    plegaria: hasRole('sanador') ? CLASS_DEFINITIONS.sanador.powers[0].charges : 0,
    sombra_sigilosa: hasRole('picaro') ? CLASS_DEFINITIONS.picaro.powers[0].charges : 0,
    ganzua: hasRole('picaro') ? CLASS_DEFINITIONS.picaro.powers[1].charges : 0,
  };

  const firstPage = story.pages.find((p) => p.id === story.firstPageId);
  const firstLabel = getPageDisplayLabel(firstPage, 0);

  return {
    id: team.id,
    name: team.name,
    color: team.color,
    members: team.members,
    currentPageId: story.firstPageId,
    visitedPageIds: [story.firstPageId],
    backStack: [],
    hp: maxHp,
    maxHp,
    shieldActive: false,
    ganzuaArmed: false,
    powersRemaining,
    eliminatedChoicesByPage: {},
    hintsByPage: {},
    votes: {},
    activeChallengePageId: firstPage?.challenge ? firstPage.id : null,
    resolvedChallengePageIds: [],
    challengeVotes: {},
    eliminatedChallengeOptionsByPage: {},
    challengesPassed: 0,
    challengesFailed: 0,
    lastChallengeResult: null,
    status: firstPage?.isEnding ? 'ended' : 'playing',
    trapsTriggered: 0,
    powersUsed: 0,
    powersUsedByMember: {},
    votesCastByMember: {},
    history: [
      {
        step: 1,
        pageId: story.firstPageId,
        pageTitle: firstLabel,
        hpAfter: maxHp,
        timestamp: now,
      },
    ],
    lastFeedback: firstPage?.challenge
      ? `¡Prueba de aptitud (${firstPage.challenge.subject}): ${firstPage.challenge.title}! Resolved la pregunta para avanzar.`
      : null,
    lastFeedbackTone: firstPage?.challenge ? 'warning' : 'neutral',
    finishedAt: firstPage?.isEnding ? now : null,
  };
}

export interface MovementOption {
  id: string; // choiceId or `grid_${targetPageId}`
  text: string;
  leadsTo: string;
  direction?: CardinalDirection;
}

export function getTeamMovementOptions(
  team: TeamGameState,
  story: StoryData,
  graph: StoryGraphAnalysis,
  grid?: NormalizedGridLayout,
): MovementOption[] {
  const currentPage = graph.pageMap.get(team.currentPageId);
  if (!currentPage || currentPage.isEnding || team.status !== 'playing') return [];
  if (team.activeChallengePageId === currentPage.id) return [];

  const layout = grid ?? computeGridLayout(story);
  const myPos = layout.positions[currentPage.id];

  // If the story explicitly uses grid coordinates, normal movement is strictly to orthogonally adjacent rooms!
  if (layout.hasExplicitGrid && myPos) {
    const adjacent = getAdjacentRooms(story, currentPage.id, layout);
    const labelByTarget = new Map<string, { choiceId: string; text: string }>();
    for (const ch of currentPage.choices) {
      const targetPos = layout.positions[ch.leadsTo];
      if (targetPos && getCardinalDirection(myPos, targetPos)) {
        labelByTarget.set(ch.leadsTo, { choiceId: ch.id, text: ch.text });
      }
    }
    return adjacent.map(({ page, direction }) => {
      const custom = labelByTarget.get(page.id);
      return {
        id: custom ? custom.choiceId : `grid_${page.id}`,
        text: custom ? `${direction}: ${custom.text}` : `Ir al ${direction}`,
        leadsTo: page.id,
        direction,
      };
    });
  }

  // Legacy non-grid stories keep their original branching choices
  return currentPage.choices.map((ch) => {
    const targetPos = layout.positions[ch.leadsTo];
    const direction =
      myPos && targetPos ? getCardinalDirection(myPos, targetPos) ?? undefined : undefined;
    return {
      id: ch.id,
      text: ch.text,
      leadsTo: ch.leadsTo,
      direction,
    };
  });
}

export interface AdvanceResult {
  ok: boolean;
  error?: string;
  eventMessage?: string;
  wasTrap?: boolean;
  shieldBlocked?: boolean;
  healedPassive?: number;
  reachedEnding?: boolean;
  defeated?: boolean;
  triggeredChallenge?: boolean;
}

export function advanceTeamByChoice(
  team: TeamGameState,
  story: StoryData,
  graph: StoryGraphAnalysis,
  choiceId: string,
  now = Date.now(),
  grid?: NormalizedGridLayout,
): AdvanceResult {
  if (team.status !== 'playing') {
    return { ok: false, error: 'El equipo ya ha finalizado la aventura.' };
  }
  const currentPage = graph.pageMap.get(team.currentPageId);
  if (!currentPage) {
    return { ok: false, error: 'La sala actual no existe.' };
  }
  if (team.activeChallengePageId === currentPage.id) {
    return {
      ok: false,
      error: 'Debéis resolver la prueba de aptitud de esta sala antes de avanzar.',
    };
  }

  let choice = currentPage.choices.find((c) => c.id === choiceId);
  let targetPageId = choice?.leadsTo;
  let choiceLabel = choice?.text;

  // Support pure adjacent grid movement (id === `grid_${targetPageId}`)
  const layout = grid ?? computeGridLayout(story);
  if (!choice && choiceId.startsWith('grid_')) {
    const candidateId = choiceId.slice(5);
    const myPos = layout.positions[currentPage.id];
    const targetPos = layout.positions[candidateId];
    const dir = myPos && targetPos ? getCardinalDirection(myPos, targetPos) : null;
    if (!dir) {
      return { ok: false, error: 'Solo podéis moveros a salas adyacentes en la cuadrícula.' };
    }
    targetPageId = candidateId;
    choiceLabel = `Ir al ${dir}`;
  } else if (choice && layout.hasExplicitGrid) {
    const myPos = layout.positions[currentPage.id];
    const targetPos = layout.positions[choice.leadsTo];
    if (myPos && targetPos && !getCardinalDirection(myPos, targetPos)) {
      return { ok: false, error: 'Solo podéis moveros entre salas adyacentes.' };
    }
  }

  if (!targetPageId) {
    return { ok: false, error: 'Opción no encontrada en esta sala.' };
  }
  const eliminated = team.eliminatedChoicesByPage[currentPage.id] ?? [];
  if (eliminated.includes(choiceId)) {
    return { ok: false, error: 'Esta opción ya fue descartada con Ganzúa Maestra.' };
  }
  const nextPage = graph.pageMap.get(targetPageId);
  if (!nextPage) {
    return { ok: false, error: 'La puerta seleccionada no conduce a ninguna sala válida.' };
  }

  const prevPageId = team.currentPageId;
  const alreadyVisitedNext = team.visitedPageIds.includes(nextPage.id);
  const isBackEdge =
    !layout.hasExplicitGrid &&
    Boolean(choice) &&
    graph.backEdges.some((e) => e.fromPageId === prevPageId && e.choiceId === choice!.id);
  const isForcedRecoveryDoor = currentPage.choices.length === 1 && isBackEdge;
  const hasUnresolvedChallenge =
    Boolean(nextPage.challenge) && !team.resolvedChallengePageIds.includes(nextPage.id);

  // When a room uses an aptitude challenge, damage is determined by answering the question — NOT automatically on entry!
  const isTrap =
    !nextPage.challenge &&
    (Boolean(choice?.isTrap) ||
      Boolean(nextPage.isTrap) ||
      (typeof choice?.hpDelta === 'number' && choice.hpDelta < 0) ||
      (typeof nextPage.hpDelta === 'number' && nextPage.hpDelta < 0) ||
      (isBackEdge && !isForcedRecoveryDoor) ||
      (graph.trapPageIds.has(nextPage.id) &&
        !nextPage.isEnding &&
        !isForcedRecoveryDoor &&
        nextPage.choices.length <= 1));

  team.backStack.push(prevPageId);
  if (team.backStack.length > 25) team.backStack.shift();

  team.currentPageId = nextPage.id;
  if (!alreadyVisitedNext) {
    team.visitedPageIds.push(nextPage.id);
  }
  team.votes = {};
  team.challengeVotes = {};
  team.lastChallengeResult = null;
  team.activeChallengePageId = hasUnresolvedChallenge ? nextPage.id : null;

  // Compute HP changes
  let hpChange = 0;
  let shieldBlocked = false;
  let healedPassive = 0;
  const notes: string[] = [];

  if (typeof choice?.hpDelta === 'number' && choice.hpDelta !== 0) {
    hpChange += choice.hpDelta;
  } else if (isTrap && typeof nextPage.hpDelta !== 'number') {
    hpChange -= 15;
  }
  if (!nextPage.challenge && typeof nextPage.hpDelta === 'number' && nextPage.hpDelta !== 0) {
    hpChange += nextPage.hpDelta;
  }

  // Rogue disadvantage: if Ganzúa was used in this room and team still falls into a trap
  if (isTrap && team.ganzuaArmed) {
    hpChange -= 5;
    notes.push('El riesgo de la Ganzúa añade -5 PV.');
  }
  if (!hasUnresolvedChallenge) {
    team.ganzuaArmed = false;
  }

  if (hpChange < 0 && team.shieldActive) {
    team.shieldActive = false;
    shieldBlocked = true;
    hpChange = 0;
    notes.push('El Escudo de Hierro del Caballero bloqueó el daño de la trampa.');
  }

  if (isTrap) {
    team.trapsTriggered++;
  } else if (
    !hasUnresolvedChallenge &&
    !alreadyVisitedNext &&
    !nextPage.isEnding &&
    team.members.some((m) => m.roleClass === 'sanador') &&
    team.hp < team.maxHp
  ) {
    healedPassive = Math.min(5, team.maxHp - team.hp);
    hpChange += healedPassive;
    if (healedPassive > 0) {
      notes.push(`Vínculo Vital del Sanador: +${healedPassive} PV.`);
    }
  }

  team.hp = Math.max(0, Math.min(team.maxHp, team.hp + hpChange));

  if (nextPage.isEnding && !hasUnresolvedChallenge) {
    team.status = 'ended';
    team.finishedAt = now;
    notes.unshift('¡Habéis alcanzado un final de la historia!');
  } else if (team.hp <= 0) {
    team.status = 'defeated';
    team.finishedAt = now;
    notes.unshift(
      '¡Colapso del equipo (0 PV)! Sin puntos de vida, la expedición queda sellada en la sala y el equipo no puede avanzar ni votar hasta que el profesor intervenga o finalice la partida.',
    );
  } else if (hasUnresolvedChallenge && nextPage.challenge) {
    notes.unshift(
      `¡Prueba de aptitud (${nextPage.challenge.subject}): ${nextPage.challenge.title}! Debéis responder correctamente para evitar el peligro.`,
    );
  } else if (isTrap && !shieldBlocked) {
    notes.unshift(`¡Trampa o retroceso! (${hpChange} PV)`);
  } else if (alreadyVisitedNext && team.members.some((m) => m.roleClass === 'mago')) {
    notes.unshift('Claridad Mental del Mago: esta sala ya fue visitada anteriormente.');
  } else {
    notes.unshift(`Avanzasteis a "${getPageDisplayLabel(nextPage)}".`);
  }

  const eventMessage = notes.join(' ');
  team.lastFeedback = eventMessage;
  team.lastFeedbackTone =
    nextPage.isEnding && !hasUnresolvedChallenge
      ? 'good'
      : team.status === 'defeated' || (isTrap && !shieldBlocked)
        ? 'danger'
        : hasUnresolvedChallenge
          ? 'warning'
          : shieldBlocked || healedPassive > 0
            ? 'good'
            : 'neutral';

  team.history.push({
    step: team.history.length + 1,
    pageId: nextPage.id,
    pageTitle: getPageDisplayLabel(nextPage),
    choiceText: choiceLabel,
    eventNote: notes.slice(1).join(' ') || undefined,
    hpAfter: team.hp,
    timestamp: now,
  });

  return {
    ok: true,
    eventMessage,
    wasTrap: isTrap,
    shieldBlocked,
    healedPassive,
    reachedEnding: nextPage.isEnding && !hasUnresolvedChallenge,
    defeated: team.status === 'defeated',
    triggeredChallenge: hasUnresolvedChallenge,
  };
}

export interface ChallengeResolutionResult {
  ok: boolean;
  error?: string;
  passed?: boolean;
  message?: string;
  hpDelta?: number;
  blockedByShield?: boolean;
  movedToPageId?: string;
  reachedEnding?: boolean;
  defeated?: boolean;
}

export function resolveTeamChallenge(
  team: TeamGameState,
  _story: StoryData,
  graph: StoryGraphAnalysis,
  optionIndex: number,
  now = Date.now(),
): ChallengeResolutionResult {
  if (team.status !== 'playing') {
    return { ok: false, error: 'El equipo ya ha terminado la aventura.' };
  }
  const page = graph.pageMap.get(team.currentPageId);
  const challenge = page?.challenge;
  if (!page || !challenge || team.activeChallengePageId !== page.id) {
    return { ok: false, error: 'No hay ninguna prueba de aptitud activa en esta sala.' };
  }
  const eliminated = team.eliminatedChallengeOptionsByPage[page.id] ?? [];
  if (eliminated.includes(optionIndex)) {
    return { ok: false, error: 'Esta respuesta fue descartada con Ganzúa Maestra.' };
  }
  if (optionIndex < 0 || optionIndex >= challenge.options.length) {
    return { ok: false, error: 'Respuesta no válida.' };
  }

  const passed = optionIndex === challenge.correctOptionIndex;
  team.challengeVotes = {};
  team.activeChallengePageId = null;
  if (!team.resolvedChallengePageIds.includes(page.id)) {
    team.resolvedChallengePageIds.push(page.id);
  }

  let hpDelta = 0;
  let blockedByShield = false;
  let msg = '';
  let movedToPageId: string | undefined;

  if (passed) {
    team.challengesPassed++;
    hpDelta = challenge.successHpDelta ?? 0;
    team.ganzuaArmed = false;
    msg = `¡Prueba superada! ${challenge.onSuccessText}`;
    if (hpDelta > 0) {
      team.hp = Math.min(team.maxHp, team.hp + hpDelta);
      msg += ` (+${hpDelta} PV)`;
    }
    if (challenge.successLeadsTo && graph.pageMap.has(challenge.successLeadsTo)) {
      movedToPageId = challenge.successLeadsTo;
    }
  } else {
    team.challengesFailed++;
    team.trapsTriggered++;
    hpDelta = Math.min(0, challenge.failureHpDelta ?? -25);
    if (team.ganzuaArmed) {
      hpDelta -= 5;
      team.ganzuaArmed = false;
    }
    msg = `Respuesta incorrecta. ${challenge.onFailureText}`;
    if (hpDelta < 0 && team.shieldActive) {
      team.shieldActive = false;
      blockedByShield = true;
      hpDelta = 0;
      msg += ' El Escudo de Hierro del Caballero bloqueó todo el daño.';
    } else if (hpDelta < 0) {
      team.hp = Math.max(0, team.hp + hpDelta);
      msg += ` (${hpDelta} PV)`;
    }
    if (challenge.failureLeadsTo && graph.pageMap.has(challenge.failureLeadsTo)) {
      movedToPageId = challenge.failureLeadsTo;
    }
  }

  team.lastChallengeResult = {
    pageId: page.id,
    title: challenge.title,
    passed,
    message: msg,
    hpDelta,
    blockedByShield,
  };

  let reachedEnding = false;
  if (team.hp <= 0) {
    team.status = 'defeated';
    team.finishedAt = now;
    msg +=
      ' ¡Colapso del equipo (0 PV)! Sin puntos de vida, la expedición queda sellada y el equipo no puede avanzar ni votar hasta que el profesor intervenga.';
  } else if (movedToPageId) {
    const dest = graph.pageMap.get(movedToPageId)!;
    team.backStack.push(team.currentPageId);
    team.currentPageId = dest.id;
    if (!team.visitedPageIds.includes(dest.id)) {
      team.visitedPageIds.push(dest.id);
    }
    team.votes = {};
    if (dest.challenge && !team.resolvedChallengePageIds.includes(dest.id)) {
      team.activeChallengePageId = dest.id;
    }
    if (dest.isEnding && team.activeChallengePageId !== dest.id) {
      team.status = 'ended';
      team.finishedAt = now;
      reachedEnding = true;
    }
    msg += ` El equipo es trasladado a "${getPageDisplayLabel(dest)}".`;
  } else if (page.isEnding) {
    team.status = 'ended';
    team.finishedAt = now;
    reachedEnding = true;
  }

  team.lastFeedback = msg;
  team.lastFeedbackTone = passed ? 'good' : blockedByShield ? 'warning' : 'danger';

  team.history.push({
    step: team.history.length + 1,
    pageId: team.currentPageId,
    pageTitle: getPageDisplayLabel(graph.pageMap.get(team.currentPageId)),
    choiceText: passed
      ? `Prueba superada: ${challenge.title}`
      : `Prueba fallada: ${challenge.title}`,
    eventNote: msg,
    hpAfter: team.hp,
    timestamp: now,
  });

  return {
    ok: true,
    passed,
    message: msg,
    hpDelta,
    blockedByShield,
    movedToPageId,
    reachedEnding,
    defeated: team.status === 'defeated',
  };
}

export function forceMoveTeam(
  team: TeamGameState,
  graph: StoryGraphAnalysis,
  targetPageId: string,
  now = Date.now(),
): { ok: boolean; error?: string } {
  const page = graph.pageMap.get(targetPageId);
  if (!page) return { ok: false, error: 'Sala de destino no válida.' };
  team.backStack.push(team.currentPageId);
  team.currentPageId = page.id;
  if (!team.visitedPageIds.includes(page.id)) {
    team.visitedPageIds.push(page.id);
  }
  team.votes = {};
  team.challengeVotes = {};
  team.ganzuaArmed = false;
  team.activeChallengePageId =
    page.challenge && !team.resolvedChallengePageIds.includes(page.id) ? page.id : null;
  if (page.isEnding && !team.activeChallengePageId) {
    team.status = 'ended';
    team.finishedAt = now;
  } else if (team.status !== 'defeated') {
    team.status = 'playing';
    team.finishedAt = null;
  }
  team.lastFeedback = `El profesor movió al equipo a "${getPageDisplayLabel(page)}".`;
  team.lastFeedbackTone = 'neutral';
  team.history.push({
    step: team.history.length + 1,
    pageId: page.id,
    pageTitle: getPageDisplayLabel(page),
    choiceText: 'Reubicación del profesor',
    hpAfter: team.hp,
    timestamp: now,
  });
  return { ok: true };
}

function isChoiceRisky(
  pageId: string,
  choiceId: string,
  leadsTo: string,
  graph: StoryGraphAnalysis,
): boolean {
  const page = graph.pageMap.get(pageId);
  const choice = page?.choices.find((c) => c.id === choiceId);
  if (choice?.isTrap || (typeof choice?.hpDelta === 'number' && choice.hpDelta < 0)) {
    return true;
  }
  const target = graph.pageMap.get(leadsTo);
  if (target?.isTrap || (typeof target?.hpDelta === 'number' && target.hpDelta < 0)) {
    return true;
  }
  if (graph.backEdges.some((e) => e.fromPageId === pageId && e.choiceId === choiceId)) {
    return true;
  }
  if (target && graph.trapPageIds.has(target.id) && !target.isEnding) {
    return true;
  }
  return false;
}

export function activateTeamPower(
  team: TeamGameState,
  graph: StoryGraphAnalysis,
  studentId: string,
  powerId: PowerId,
  now = Date.now(),
): { ok: boolean; error?: string; message?: string } {
  if (team.status !== 'playing') {
    return { ok: false, error: 'La aventura ya ha terminado para tu equipo.' };
  }
  const member = team.members.find((m) => m.id === studentId);
  if (!member) {
    return { ok: false, error: 'No perteneces a este equipo.' };
  }
  const ownsPower = CLASS_DEFINITIONS[member.roleClass].powers.some(
    (p) => p.id === powerId,
  );
  if (!ownsPower) {
    return { ok: false, error: 'Este poder no pertenece a tu clase.' };
  }
  if ((team.powersRemaining[powerId] ?? 0) <= 0) {
    return { ok: false, error: 'No quedan usos de este poder.' };
  }

  const page = graph.pageMap.get(team.currentPageId);
  if (!page) {
    return { ok: false, error: 'Sala actual no encontrada.' };
  }

  switch (powerId) {
    case 'escudo': {
      if (team.shieldActive) {
        return { ok: false, error: 'El Escudo de Hierro ya está activo.' };
      }
      team.powersRemaining.escudo--;
      team.powersUsed++;
      team.powersUsedByMember[studentId] = (team.powersUsedByMember[studentId] ?? 0) + 1;
      team.shieldActive = true;
      const msg = `${member.name} activó Escudo de Hierro: el próximo daño de trampa quedará bloqueado.`;
      team.lastFeedback = msg;
      team.lastFeedbackTone = 'good';
      return { ok: true, message: msg };
    }

    case 'plegaria': {
      if (team.hp >= team.maxHp) {
        return { ok: false, error: 'El equipo ya tiene la salud al máximo.' };
      }
      const hasRogue = team.members.some((m) => m.roleClass === 'picaro');
      const healAmount = hasRogue ? 20 : 25;
      const actual = Math.min(healAmount, team.maxHp - team.hp);
      team.hp += actual;
      team.powersRemaining.plegaria--;
      team.powersUsed++;
      team.powersUsedByMember[studentId] = (team.powersUsedByMember[studentId] ?? 0) + 1;
      const msg = hasRogue
        ? `${member.name} usó Plegaria Curativa (+${actual} PV).`
        : `${member.name} usó Plegaria Curativa (+${actual} PV).`;
      team.lastFeedback = msg;
      team.lastFeedbackTone = 'good';
      return { ok: true, message: msg };
    }

    case 'vision_runica': {
      // During an active aptitude challenge, Visión Rúnica reveals the subject clue!
      if (page.challenge && team.activeChallengePageId === page.id) {
        team.powersRemaining.vision_runica--;
        team.powersUsed++;
        team.powersUsedByMember[studentId] = (team.powersUsedByMember[studentId] ?? 0) + 1;
        const clue =
          page.challenge.hint?.trim() ||
          `Pista arcana (${page.challenge.subject}): analizad con calma el enunciado antes de votar.`;
        const existing = team.hintsByPage[page.id] ?? [];
        team.hintsByPage[page.id] = [...existing, clue];
        team.lastFeedback = clue;
        team.lastFeedbackTone = 'neutral';
        return { ok: true, message: clue };
      }

      if (page.choices.length === 0) {
        return { ok: false, error: 'No hay bifurcaciones que analizar en esta sala.' };
      }
      team.powersRemaining.vision_runica--;
      team.powersUsed++;
      team.powersUsedByMember[studentId] = (team.powersUsedByMember[studentId] ?? 0) + 1;

      const riskyChoices = page.choices.filter((c) =>
        isChoiceRisky(page.id, c.id, c.leadsTo, graph),
      );
      const safeDist = page.choices
        .map((c) => ({
          c,
          d: graph.distanceToEnding.get(c.leadsTo) ?? Infinity,
          risky: riskyChoices.some((r) => r.id === c.id),
        }))
        .sort((a, b) => Number(a.risky) - Number(b.risky) || a.d - b.d);

      let clue: string;
      const explicitHint = page.choices.find((c) => c.hint)?.hint;
      if (explicitHint) {
        clue = explicitHint;
      } else if (riskyChoices.length > 0 && riskyChoices.length < page.choices.length) {
        clue = `Visión Rúnica detecta una prueba o peligro en ${riskyChoices.length} de las ${page.choices.length} opciones. La vía "${safeDist[0].c.text}" parece más segura.`;
      } else if (riskyChoices.length === page.choices.length) {
        clue = 'Todas las salidas de esta sala entrañan riesgo. Considerad activar un escudo.';
      } else {
        const best = safeDist[0];
        clue = Number.isFinite(best.d)
          ? `Las runas señalan que "${best.c.text}" os acerca más rápido a un desenlace (${best.d} sala${best.d === 1 ? '' : 's'}).`
          : 'No se perciben peligros inmediatos en las salidas de esta sala.';
      }

      const existing = team.hintsByPage[page.id] ?? [];
      team.hintsByPage[page.id] = [...existing, clue];
      team.lastFeedback = clue;
      team.lastFeedbackTone = 'neutral';
      return { ok: true, message: clue };
    }

    case 'sombra_sigilosa': {
      if (team.backStack.length === 0) {
        return { ok: false, error: 'No hay ninguna sala anterior a la que retroceder.' };
      }
      const prevId = team.backStack.pop()!;
      const prevPage = graph.pageMap.get(prevId);
      team.powersRemaining.sombra_sigilosa--;
      team.powersUsed++;
      team.powersUsedByMember[studentId] = (team.powersUsedByMember[studentId] ?? 0) + 1;
      team.currentPageId = prevId;
      team.activeChallengePageId = null;
      team.votes = {};
      team.challengeVotes = {};
      team.ganzuaArmed = false;
      const msg = `${member.name} usó Sombra Sigilosa: el equipo retrocede a "${getPageDisplayLabel(prevPage)}".`;
      team.lastFeedback = msg;
      team.lastFeedbackTone = 'good';
      team.history.push({
        step: team.history.length + 1,
        pageId: prevId,
        pageTitle: getPageDisplayLabel(prevPage),
        choiceText: 'Sombra Sigilosa (retroceso)',
        hpAfter: team.hp,
        timestamp: now,
      });
      return { ok: true, message: msg };
    }

    case 'ganzua': {
      // During an active aptitude challenge, Ganzúa discards one WRONG answer option!
      if (page.challenge && team.activeChallengePageId === page.id) {
        const alreadyElim = team.eliminatedChallengeOptionsByPage[page.id] ?? [];
        const wrongIndices = page.challenge.options
          .map((_, idx) => idx)
          .filter((idx) => idx !== page.challenge!.correctOptionIndex && !alreadyElim.includes(idx));
        if (wrongIndices.length === 0) {
          return { ok: false, error: 'No quedan respuestas incorrectas que descartar.' };
        }
        const dropIdx = wrongIndices[0];
        team.powersRemaining.ganzua--;
        team.powersUsed++;
        team.powersUsedByMember[studentId] = (team.powersUsedByMember[studentId] ?? 0) + 1;
        team.ganzuaArmed = true;
        team.eliminatedChallengeOptionsByPage[page.id] = [...alreadyElim, dropIdx];
        for (const [sid, vidx] of Object.entries(team.challengeVotes)) {
          if (vidx === dropIdx) delete team.challengeVotes[sid];
        }
        const msg = `${member.name} usó Ganzúa Maestra y descartó la respuesta "${page.challenge.options[dropIdx]}".`;
        team.lastFeedback = msg;
        team.lastFeedbackTone = 'good';
        return { ok: true, message: msg };
      }

      const alreadyElim = team.eliminatedChoicesByPage[page.id] ?? [];
      const available = page.choices.filter((c) => !alreadyElim.includes(c.id));
      if (available.length < 2) {
        return { ok: false, error: 'Se necesitan al menos 2 opciones activas para usar Ganzúa Maestra.' };
      }

      const candidate =
        available.find((c) => isChoiceRisky(page.id, c.id, c.leadsTo, graph)) ??
        [...available].sort(
          (a, b) =>
            (graph.distanceToEnding.get(b.leadsTo) ?? 0) -
            (graph.distanceToEnding.get(a.leadsTo) ?? 0),
        )[0];

      team.powersRemaining.ganzua--;
      team.powersUsed++;
      team.powersUsedByMember[studentId] = (team.powersUsedByMember[studentId] ?? 0) + 1;
      team.ganzuaArmed = true;
      team.eliminatedChoicesByPage[page.id] = [...alreadyElim, candidate.id];
      for (const [sid, cid] of Object.entries(team.votes)) {
        if (cid === candidate.id) delete team.votes[sid];
      }

      const msg = `${member.name} usó Ganzúa Maestra y descartó "${candidate.text}".`;
      team.lastFeedback = msg;
      team.lastFeedbackTone = 'good';
      return { ok: true, message: msg };
    }
  }
}

export interface VoteResolution {
  resolvedChoiceId: string | null;
  tied: boolean;
  counts: Record<string, number>;
  needed: number;
}

export function castTeamVote(
  team: TeamGameState,
  studentId: string,
  choiceId: string,
  activeMemberIds: string[],
  mode: 'majority' | 'any',
  pageChoiceIds: string[],
): VoteResolution {
  const eliminated = team.eliminatedChoicesByPage[team.currentPageId] ?? [];
  if (pageChoiceIds.includes(choiceId) && !eliminated.includes(choiceId)) {
    const previousVote = team.votes[studentId];
    team.votes[studentId] = choiceId;
    if (!previousVote) {
      team.votesCastByMember[studentId] = (team.votesCastByMember[studentId] ?? 0) + 1;
    }
  }

  const eligibleSet = new Set(
    activeMemberIds.length > 0
      ? activeMemberIds
      : team.members.map((m) => m.id),
  );
  const eligibleCount = Math.max(1, eligibleSet.size);
  const needed = mode === 'any' ? 1 : Math.floor(eligibleCount / 2) + 1;

  const counts: Record<string, number> = {};
  let totalVotes = 0;
  for (const [sid, cid] of Object.entries(team.votes)) {
    if (!eligibleSet.has(sid)) continue;
    counts[cid] = (counts[cid] ?? 0) + 1;
    totalVotes++;
  }

  let bestChoice: string | null = null;
  let bestCount = 0;
  let tie = false;

  for (const [cid, count] of Object.entries(counts)) {
    if (count > bestCount) {
      bestChoice = cid;
      bestCount = count;
      tie = false;
    } else if (count === bestCount && count > 0) {
      tie = true;
    }
  }

  if (bestChoice && bestCount >= needed) {
    return { resolvedChoiceId: bestChoice, tied: false, counts, needed };
  }

  return {
    resolvedChoiceId: null,
    tied: tie && totalVotes >= eligibleCount,
    counts,
    needed,
  };
}

export interface ChallengeVoteResolution {
  resolvedOptionIndex: number | null;
  tied: boolean;
  counts: Record<number, number>;
  needed: number;
}

export function castChallengeVote(
  team: TeamGameState,
  studentId: string,
  optionIndex: number,
  activeMemberIds: string[],
  mode: 'majority' | 'any',
  optionCount: number,
): ChallengeVoteResolution {
  const eliminated = team.eliminatedChallengeOptionsByPage[team.currentPageId] ?? [];
  if (optionIndex >= 0 && optionIndex < optionCount && !eliminated.includes(optionIndex)) {
    const prev = team.challengeVotes[studentId];
    team.challengeVotes[studentId] = optionIndex;
    if (prev === undefined) {
      team.votesCastByMember[studentId] = (team.votesCastByMember[studentId] ?? 0) + 1;
    }
  }

  const eligibleSet = new Set(
    activeMemberIds.length > 0 ? activeMemberIds : team.members.map((m) => m.id),
  );
  const eligibleCount = Math.max(1, eligibleSet.size);
  const needed = mode === 'any' ? 1 : Math.floor(eligibleCount / 2) + 1;

  const counts: Record<number, number> = {};
  let totalVotes = 0;
  for (const [sid, idx] of Object.entries(team.challengeVotes)) {
    if (!eligibleSet.has(sid)) continue;
    counts[idx] = (counts[idx] ?? 0) + 1;
    totalVotes++;
  }

  let bestIdx: number | null = null;
  let bestCount = 0;
  let tie = false;

  for (const [idxStr, count] of Object.entries(counts)) {
    const idx = Number(idxStr);
    if (count > bestCount) {
      bestIdx = idx;
      bestCount = count;
      tie = false;
    } else if (count === bestCount && count > 0) {
      tie = true;
    }
  }

  if (bestIdx !== null && bestCount >= needed) {
    return { resolvedOptionIndex: bestIdx, tied: false, counts, needed };
  }

  return {
    resolvedOptionIndex: null,
    tied: tie && totalVotes >= eligibleCount,
    counts,
    needed,
  };
}
