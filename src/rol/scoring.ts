import { CLASS_DEFINITIONS, type RoleClass } from './classes';
import type { TeamGameState } from './gameEngine';
import {
  getPageDisplayLabel,
  inferEndingType,
  type StoryData,
} from './storyFormat';

export interface StudentSilenceStats {
  passed: number;
  failed: number;
}

export interface StudentScoreRecord {
  studentId: string;
  studentName: string;
  teamId: string;
  teamName: string;
  roleClass: RoleClass;
  roleLabel: string;
  isHiddenRole: boolean;
  teamStatus: TeamGameState['status'];
  endingType: 'good' | 'bad' | 'neutral' | 'defeated' | 'playing';
  endingLabel: string;
  hp: number;
  maxHp: number;
  visitedCount: number;
  totalStoryRooms: number;
  trapsTriggered: number;
  challengesPassed: number;
  challengesFailed: number;
  silencePassed: number;
  silenceFailed: number;
  powersUsedByStudent: number;
  votesCastByStudent: number;
  score: number;
  scoreBreakdown: {
    outcome: number;
    health: number;
    exploration: number;
    participation: number;
    trapPenalty: number;
    silencePenalty: number;
  };
}

export interface SessionResultSnapshot {
  sessionId: string;
  playedAt: string; // ISO date
  roomCode: string;
  storyTitle: string;
  storyAuthor: string;
  teamCount: number;
  studentCount: number;
  endedEarly?: boolean;
  endedReason?: 'all_finished' | 'teacher_closed' | 'timer_expired';
  students: StudentScoreRecord[];
}

export const SESSION_HISTORY_STORAGE_KEY = 'je_rpg_session_history_v1';

export function computeStudentScores(
  teams: TeamGameState[],
  story: StoryData,
  silenceStatsByStudent?: Record<string, StudentSilenceStats>,
): StudentScoreRecord[] {
  const totalRooms = Math.max(1, story.pages.length);
  const pageMap = new Map(story.pages.map((p) => [p.id, p]));
  const rows: StudentScoreRecord[] = [];

  for (const team of teams) {
    const endPage = pageMap.get(team.currentPageId);
    const inferredEnding: StudentScoreRecord['endingType'] =
      team.status === 'defeated'
        ? 'defeated'
        : team.status === 'ended'
          ? inferEndingType(endPage)
          : 'playing';

    const endingLabel =
      inferredEnding === 'good'
        ? `Final bueno (${getPageDisplayLabel(endPage)})`
        : inferredEnding === 'bad'
          ? `Final malo (${getPageDisplayLabel(endPage)})`
          : inferredEnding === 'defeated'
            ? 'Derrotado (0 PV)'
            : inferredEnding === 'neutral'
              ? `Final (${getPageDisplayLabel(endPage)})`
              : 'En curso (cierre)';

    // Outcome points (0–55)
    const outcome =
      inferredEnding === 'good'
        ? 55
        : inferredEnding === 'neutral'
          ? 40
          : inferredEnding === 'bad'
            ? 22
            : inferredEnding === 'defeated'
              ? 8
              : 18;

    // Health preservation bonus (0–20)
    const hpRatio = Math.max(0, Math.min(1, team.hp / Math.max(1, team.maxHp)));
    const health = Math.round(hpRatio * 20);

    // Exploration bonus (0–15)
    const expRatio = Math.max(0, Math.min(1, team.visitedPageIds.length / Math.min(totalRooms, 8)));
    const exploration = Math.round(expRatio * 15);

    // Trap penalty (0 to -18)
    const trapPenalty = -Math.min(18, team.trapsTriggered * 6);

    for (const member of team.members) {
      const powersUsedByStudent = team.powersUsedByMember[member.id] ?? 0;
      const votesCastByStudent = team.votesCastByMember[member.id] ?? 0;
      const sil = silenceStatsByStudent?.[member.id] ?? { passed: 0, failed: 0 };
      // Individual silence penalty (0 to -12)
      const silencePenalty = sil.failed > 0 ? -Math.min(12, sil.failed * 3) : 0;
      // Individual participation bonus (0–15): active votes + class powers + aptitude tests passed
      const challengeBonus = Math.min(8, team.challengesPassed * 4);
      const participation = Math.min(
        15,
        Math.min(6, votesCastByStudent * 2) +
          Math.min(9, powersUsedByStudent * 5) +
          challengeBonus,
      );

      const rawScore =
        outcome + health + exploration + participation + trapPenalty + silencePenalty;
      const score = Math.max(0, Math.min(100, rawScore));

      rows.push({
        studentId: member.id,
        studentName: member.name,
        teamId: team.id,
        teamName: team.name,
        roleClass: member.roleClass,
        roleLabel: CLASS_DEFINITIONS[member.roleClass].name,
        isHiddenRole: member.isHiddenRole,
        teamStatus: team.status,
        endingType: inferredEnding,
        endingLabel,
        hp: team.hp,
        maxHp: team.maxHp,
        visitedCount: team.visitedPageIds.length,
        totalStoryRooms: totalRooms,
        trapsTriggered: team.trapsTriggered,
        challengesPassed: team.challengesPassed,
        challengesFailed: team.challengesFailed,
        silencePassed: sil.passed,
        silenceFailed: sil.failed,
        powersUsedByStudent,
        votesCastByStudent,
        score,
        scoreBreakdown: {
          outcome,
          health,
          exploration,
          participation,
          trapPenalty,
          silencePenalty,
        },
      });
    }
  }

  return rows.sort((a, b) => b.score - a.score || a.studentName.localeCompare(b.studentName, 'es'));
}

function escapeCsvCell(val: string | number | boolean): string {
  const s = String(val);
  if (s.includes(';') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Generates an Excel-friendly UTF-8 BOM CSV (semicolon-delimited for Spanish locales).
 */
export function buildScoresCsv(snapshot: SessionResultSnapshot): string {
  const header = [
    'Fecha',
    'Sala',
    'Historia',
    'Alumno',
    'Equipo',
    'Clase',
    'Rol oculto',
    'Desenlace',
    'Salud final',
    'Salud max',
    'Salas visitadas',
    'Trampas',
    'Pruebas superadas',
    'Pruebas falladas',
    'Silencio superados',
    'Silencio fallados',
    'Poderes usados',
    'Votos realizados',
    'Puntuacion (0-100)',
  ];
  const lines = [header.join(';')];
  const dateLabel = new Date(snapshot.playedAt).toLocaleString('es-ES');

  for (const s of snapshot.students) {
    lines.push(
      [
        dateLabel,
        snapshot.roomCode,
        snapshot.storyTitle,
        s.studentName,
        s.teamName,
        s.roleLabel,
        s.isHiddenRole ? 'Sí' : 'No',
        s.endingLabel,
        s.hp,
        s.maxHp,
        s.visitedCount,
        s.trapsTriggered,
        s.challengesPassed ?? 0,
        s.challengesFailed ?? 0,
        s.silencePassed ?? 0,
        s.silenceFailed ?? 0,
        s.powersUsedByStudent,
        s.votesCastByStudent,
        s.score,
      ]
        .map(escapeCsvCell)
        .join(';'),
    );
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export function buildScoresFilename(
  storyTitle: string,
  roomCode: string,
  ext: 'csv' | 'json' | 'txt',
): string {
  const slug =
    storyTitle
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'aventura';
  const day = new Date().toISOString().slice(0, 10);
  return `resultados_rol_${slug}_${roomCode}_${day}.${ext}`;
}

export function buildResultsJson(snapshot: SessionResultSnapshot): string {
  return JSON.stringify(snapshot, null, 2);
}

export function buildResultsTextSummary(snapshot: SessionResultSnapshot): string {
  const lines: string[] = [];
  lines.push('======================================================');
  lines.push('RESULTADOS Y PUNTUACIONES - AVENTURA DE ROL');
  lines.push('======================================================');
  lines.push(`Fecha: ${new Date(snapshot.playedAt).toLocaleString('es-ES')}`);
  lines.push(`Sala: ${snapshot.roomCode}`);
  lines.push(`Historia: ${snapshot.storyTitle}`);
  if (snapshot.storyAuthor) lines.push(`Autor: ${snapshot.storyAuthor}`);
  if (snapshot.endedReason === 'timer_expired') {
    lines.push('Cierre: Tiempo agotado');
  } else if (snapshot.endedReason === 'teacher_closed') {
    lines.push('Cierre: Finalizada anticipadamente por el profesor');
  }
  lines.push(`Equipos: ${snapshot.teamCount} | Alumnos: ${snapshot.studentCount}`);
  lines.push('');
  lines.push('CLASIFICACIÓN INDIVIDUAL (0 - 100 pts)');
  lines.push('------------------------------------------------------');
  snapshot.students.forEach((s, idx) => {
    lines.push(
      `${idx + 1}. ${s.studentName} — ${s.score} pts | ${s.teamName} (${s.roleLabel}${s.isHiddenRole ? ' · oculto' : ''})`,
    );
    lines.push(
      `   ${s.endingLabel} · Salud: ${s.hp}/${s.maxHp} PV · Salas: ${s.visitedCount} · Trampas: ${s.trapsTriggered} · Pruebas: +${s.challengesPassed ?? 0}/-${s.challengesFailed ?? 0} · Silencio: +${s.silencePassed ?? 0}/-${s.silenceFailed ?? 0} · Poderes: ${s.powersUsedByStudent} · Votos: ${s.votesCastByStudent}`,
    );
  });
  return lines.join('\n');
}

export function loadSavedSessions(): SessionResultSnapshot[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SESSION_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SessionResultSnapshot[]) : [];
  } catch {
    return [];
  }
}

export function saveSessionToHistory(snapshot: SessionResultSnapshot): SessionResultSnapshot[] {
  const existing = loadSavedSessions().filter((s) => s.sessionId !== snapshot.sessionId);
  const next = [snapshot, ...existing].slice(0, 50);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SESSION_HISTORY_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage quota full or disabled
    }
  }
  return next;
}

export function buildCumulativeHistoryCsv(sessions: SessionResultSnapshot[]): string {
  const header = [
    'Fecha',
    'Sala',
    'Historia',
    'Alumno',
    'Equipo',
    'Clase',
    'Rol oculto',
    'Desenlace',
    'Salud final',
    'Salas visitadas',
    'Trampas',
    'Pruebas superadas',
    'Pruebas falladas',
    'Silencio superados',
    'Silencio fallados',
    'Poderes usados',
    'Votos',
    'Puntuacion (0-100)',
  ];
  const lines = [header.join(';')];
  for (const snap of sessions) {
    const dateLabel = new Date(snap.playedAt).toLocaleString('es-ES');
    for (const s of snap.students) {
      lines.push(
        [
          dateLabel,
          snap.roomCode,
          snap.storyTitle,
          s.studentName,
          s.teamName,
          s.roleLabel,
          s.isHiddenRole ? 'Sí' : 'No',
          s.endingLabel,
          `${s.hp}/${s.maxHp}`,
          s.visitedCount,
          s.trapsTriggered,
          s.challengesPassed ?? 0,
          s.challengesFailed ?? 0,
          s.silencePassed ?? 0,
          s.silenceFailed ?? 0,
          s.powersUsedByStudent,
          s.votesCastByStudent,
          s.score,
        ]
          .map(escapeCsvCell)
          .join(';'),
      );
    }
  }
  return `\uFEFF${lines.join('\r\n')}`;
}
