import {
  PUBLIC_CLASSES,
  type PublicRoleClass,
  type RoleClass,
} from './classes';

export interface LobbyStudentInput {
  id: string;
  name: string;
  preferences: [PublicRoleClass, PublicRoleClass, PublicRoleClass];
}

export interface AssignedMember {
  id: string;
  name: string;
  roleClass: RoleClass;
  isHiddenRole: boolean;
  preferenceRank: number | null; // 1, 2, 3 for public classes; null for hidden rogue
}

export interface BuiltTeam {
  id: string;
  name: string;
  color: string;
  members: AssignedMember[];
}

export interface TeamBuildResult {
  teams: BuiltTeam[];
  totalStudents: number;
  baseTeamCount: number;
  rogueCount: number;
  firstChoiceMatches: number;
}

const TEAM_COLORS = [
  '#B45309',
  '#1D4ED8',
  '#047857',
  '#7C3AED',
  '#BE123C',
  '#0E7490',
  '#4D7C0F',
  '#9333EA',
  '#C2410C',
  '#334155',
];

const TEAM_NAMES = [
  'Orden del Sol',
  'Guardia de Obsidiana',
  'Compañía del Fénix',
  'Linaje del Norte',
  'Senda de Bronce',
  'Vanguardia Arcana',
  'Custodios del Alba',
  'Círculo de Hierro',
  'Hermanos de la Brújula',
  'Exploradores del Eco',
  'Legión de Ceniza',
  'Pacto de Esmeralda',
];

function shuffleInPlace<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function preferenceScore(
  prefs: readonly PublicRoleClass[],
  role: PublicRoleClass,
): number {
  const idx = prefs.indexOf(role);
  if (idx === 0) return 3;
  if (idx === 1) return 2;
  if (idx === 2) return 1;
  return 0;
}

function preferenceRank(
  prefs: readonly PublicRoleClass[],
  role: PublicRoleClass,
): number {
  const idx = prefs.indexOf(role);
  return idx >= 0 ? idx + 1 : 3;
}

/**
 * Assigns connected students into random teams of 3 with strictly one
 * caballero, one mago, and one sanador per team, maximizing preference
 * satisfaction across shuffled ties.
 *
 * Leftover students (N % 3 === 1 or 2) are added to randomly selected teams
 * with the hidden role 'picaro'.
 */
export function buildTeams(
  students: LobbyStudentInput[],
  rng: () => number = Math.random,
): TeamBuildResult {
  const total = students.length;
  if (total === 0) {
    return {
      teams: [],
      totalStudents: 0,
      baseTeamCount: 0,
      rogueCount: 0,
      firstChoiceMatches: 0,
    };
  }

  const shuffled = shuffleInPlace([...students], rng);
  const baseTeamCount = Math.floor(total / 3);

  // Small-group fallback (1 or 2 students total)
  if (baseTeamCount === 0) {
    const usedRoles = new Set<PublicRoleClass>();
    const members: AssignedMember[] = [];
    for (const s of shuffled) {
      const chosen =
        s.preferences.find((r) => !usedRoles.has(r)) ?? PUBLIC_CLASSES[0];
      usedRoles.add(chosen);
      members.push({
        id: s.id,
        name: s.name,
        roleClass: chosen,
        isHiddenRole: false,
        preferenceRank: preferenceRank(s.preferences, chosen),
      });
    }
    return {
      teams: [
        {
          id: 'team-1',
          name: TEAM_NAMES[0],
          color: TEAM_COLORS[0],
          members,
        },
      ],
      totalStudents: total,
      baseTeamCount: 1,
      rogueCount: 0,
      firstChoiceMatches: members.filter((m) => m.preferenceRank === 1).length,
    };
  }

  // Reserve 3 * baseTeamCount students for the balanced trios, leftovers become hidden rogues
  const coreStudents = shuffled.slice(0, baseTeamCount * 3);
  const leftoverStudents = shuffled.slice(baseTeamCount * 3);

  // Initial greedy assignment per role slot in randomized order
  const slotCapacity = baseTeamCount;
  const buckets: Record<PublicRoleClass, LobbyStudentInput[]> = {
    caballero: [],
    mago: [],
    sanador: [],
  };

  for (const s of coreStudents) {
    let placed = false;
    for (const pref of s.preferences) {
      if (buckets[pref].length < slotCapacity) {
        buckets[pref].push(s);
        placed = true;
        break;
      }
    }
    if (!placed) {
      const fallback = PUBLIC_CLASSES.find((r) => buckets[r].length < slotCapacity)!;
      buckets[fallback].push(s);
    }
  }

  // 2-opt swap optimization between buckets to maximize preference satisfaction
  let improved = true;
  let guard = 0;
  while (improved && guard < 120) {
    improved = false;
    guard++;
    for (const roleA of PUBLIC_CLASSES) {
      for (const roleB of PUBLIC_CLASSES) {
        if (roleA >= roleB) continue;
        for (let i = 0; i < buckets[roleA].length; i++) {
          for (let j = 0; j < buckets[roleB].length; j++) {
            const stA = buckets[roleA][i];
            const stB = buckets[roleB][j];
            const currentScore =
              preferenceScore(stA.preferences, roleA) +
              preferenceScore(stB.preferences, roleB);
            const swappedScore =
              preferenceScore(stA.preferences, roleB) +
              preferenceScore(stB.preferences, roleA);
            if (swappedScore > currentScore) {
              buckets[roleA][i] = stB;
              buckets[roleB][j] = stA;
              improved = true;
            }
          }
        }
      }
    }
  }

  // Shuffle each role bucket independently so teammates are randomly combined
  shuffleInPlace(buckets.caballero, rng);
  shuffleInPlace(buckets.mago, rng);
  shuffleInPlace(buckets.sanador, rng);

  const teams: BuiltTeam[] = [];
  let firstChoiceMatches = 0;

  for (let i = 0; i < baseTeamCount; i++) {
    const members: AssignedMember[] = PUBLIC_CLASSES.map((role) => {
      const st = buckets[role][i];
      const rank = preferenceRank(st.preferences, role);
      if (rank === 1) firstChoiceMatches++;
      return {
        id: st.id,
        name: st.name,
        roleClass: role,
        isHiddenRole: false,
        preferenceRank: rank,
      };
    });

    teams.push({
      id: `team-${i + 1}`,
      name:
        i < TEAM_NAMES.length ? TEAM_NAMES[i] : `Equipo ${i + 1}`,
      color: TEAM_COLORS[i % TEAM_COLORS.length],
      members,
    });
  }

  // Assign leftover students to random distinct teams as hidden 'picaro'
  const teamIndices = shuffleInPlace(
    Array.from({ length: baseTeamCount }, (_, i) => i),
    rng,
  );
  leftoverStudents.forEach((st, idx) => {
    const targetIdx = teamIndices[idx % teamIndices.length];
    teams[targetIdx].members.push({
      id: st.id,
      name: st.name,
      roleClass: 'picaro',
      isHiddenRole: true,
      preferenceRank: null,
    });
  });

  return {
    teams,
    totalStudents: total,
    baseTeamCount,
    rogueCount: leftoverStudents.length,
    firstChoiceMatches,
  };
}
