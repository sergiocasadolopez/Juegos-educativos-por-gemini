export type PublicRoleClass = 'caballero' | 'mago' | 'sanador';
export type RoleClass = PublicRoleClass | 'picaro';

export type PowerId =
  | 'escudo'
  | 'vision_runica'
  | 'plegaria'
  | 'sombra_sigilosa'
  | 'ganzua';

export interface PowerDefinition {
  id: PowerId;
  name: string;
  description: string;
  charges: number;
}

export interface ClassDefinition {
  id: RoleClass;
  name: string;
  shortLabel: string;
  accent: string;
  accentSoft: string;
  borderColor: string;
  hpBonus: number;
  advantages: string[];
  disadvantages: string[];
  powers: PowerDefinition[];
}

export const PUBLIC_CLASSES: readonly PublicRoleClass[] = [
  'caballero',
  'mago',
  'sanador',
] as const;

export const CLASS_DEFINITIONS: Record<RoleClass, ClassDefinition> = {
  caballero: {
    id: 'caballero',
    name: 'Caballero',
    shortLabel: 'Escudo',
    accent: '#1E40AF',
    accentSoft: '#EFF6FF',
    borderColor: '#BFDBFE',
    hpBonus: 15,
    advantages: [
      'Aporta +15 PV máximos a su equipo gracias a su resistencia.',
      'Escudo de Hierro: bloquea el daño de la próxima trampa o error.',
    ],
    disadvantages: [
      'Su armadura pesada no le permite detectar rutas engañosas ni curar.',
      'Si el equipo cae en un retroceso sin escudo, sufre el recorrido completo.',
    ],
    powers: [
      {
        id: 'escudo',
        name: 'Escudo de Hierro',
        description: 'Protege al equipo y bloquea el daño de la próxima trampa.',
        charges: 2,
      },
    ],
  },
  mago: {
    id: 'mago',
    name: 'Mago',
    shortLabel: 'Arcano',
    accent: '#6D28D9',
    accentSoft: '#F5F3FF',
    borderColor: '#DDD6FE',
    hpBonus: -10,
    advantages: [
      'Visión Rúnica: analiza la sala actual y detecta si alguna puerta lleva a una trampa o retroceso.',
      'Alerta automáticamente cuando el equipo vuelve a una sala ya visitada.',
    ],
    disadvantages: [
      'Fragilidad física: reduce en 10 los PV máximos del equipo si no se compensa.',
      'No puede bloquear golpes ni restaurar salud.',
    ],
    powers: [
      {
        id: 'vision_runica',
        name: 'Visión Rúnica',
        description: 'Revela una pista arcana sobre los caminos de la sala actual.',
        charges: 2,
      },
    ],
  },
  sanador: {
    id: 'sanador',
    name: 'Sanador',
    shortLabel: 'Vital',
    accent: '#047857',
    accentSoft: '#ECFDF5',
    borderColor: '#A7F3D0',
    hpBonus: 0,
    advantages: [
      'Plegaria Curativa: recupera salud del equipo en cualquier momento de la aventura.',
      'Vínculo Vital: cura +5 PV al descubrir una sala nueva sin activar una trampa.',
    ],
    disadvantages: [
      'No dispone de escudos preventivos ni habilidades de rastreo.',
      'Depende de las decisiones del grupo para evitar retrocesos.',
    ],
    powers: [
      {
        id: 'plegaria',
        name: 'Plegaria Curativa',
        description: 'Restaura inmediatamente hasta +25 PV al equipo.',
        charges: 2,
      },
    ],
  },
  picaro: {
    id: 'picaro',
    name: 'Pícaro',
    shortLabel: 'Oculto',
    accent: '#9A3412',
    accentSoft: '#FFF7ED',
    borderColor: '#FED7AA',
    hpBonus: 0,
    advantages: [
      'Sombra Sigilosa: permite retroceder una sala para escapar de una trampa o un desvío.',
      'Ganzúa Maestra: descarta visualmente una opción errónea o de retroceso en la sala actual.',
    ],
    disadvantages: [
      'Su presencia genera recelo: las curaciones directas del Sanador recuperan algo menos de salud.',
      'Si el equipo cae en una trampa justo después de usar Ganzúa, pierde 5 PV extra.',
    ],
    powers: [
      {
        id: 'sombra_sigilosa',
        name: 'Sombra Sigilosa',
        description: 'Retrocede a la sala anterior conservando el progreso.',
        charges: 1,
      },
      {
        id: 'ganzua',
        name: 'Ganzúa Maestra',
        description: 'Descarta una puerta peligrosa o que lleva a un retroceso.',
        charges: 1,
      },
    ],
  },
};

export function getPublicClassCatalog(): ClassDefinition[] {
  return PUBLIC_CLASSES.map((id) => CLASS_DEFINITIONS[id]);
}

export function isValidPreferenceOrder(
  raw: unknown,
): raw is [PublicRoleClass, PublicRoleClass, PublicRoleClass] {
  if (!Array.isArray(raw) || raw.length !== 3) return false;
  const set = new Set(raw);
  return (
    set.size === 3 &&
    PUBLIC_CLASSES.every((cls) => set.has(cls))
  );
}
