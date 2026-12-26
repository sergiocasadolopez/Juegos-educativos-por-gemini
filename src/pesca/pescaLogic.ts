import * as config from './config';
import { Alumno, SimuladorPesca } from './simulador';
import type {
  PescaLastMonthSummaryDTO,
  PescaMonthHistoryRecord,
  PescaTeamPublicDTO,
  PescaTeamSustainabilityDTO,
} from './protocol';

export const PESCA_DEFAULT_TIMER_SEC = 180;
export const PESCA_SAVE_VERSION = 1;

export const PESCA_TEAM_COLORS = [
  '#0284C7',
  '#059669',
  '#D97706',
  '#7C3AED',
  '#DC2626',
  '#0891B2',
  '#EA580C',
  '#4F46E5',
  '#16A34A',
  '#BE123C',
  '#0D9488',
  '#CA8A04',
  '#2563EB',
  '#9333EA',
  '#C2410C',
  '#475569',
  '#0369A1',
  '#047857',
  '#B45309',
  '#6D28D9',
];

export function fmtEurPesca(val: number, decimals = 2): string {
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function fmtSignedEurPesca(val: number, decimals = 2): string {
  const sign = val >= 0 ? '+' : '';
  return `${sign}${fmtEurPesca(val, decimals)} €`;
}

export function fmtIntPesca(val: number): string {
  return Math.trunc(val).toLocaleString('en-US');
}

export function formatearK(valor: number): string {
  const abs = Math.abs(valor);
  const sign = valor < 0 ? '-' : '';
  if (abs >= 1000) {
    const k = abs / 1000;
    return `${sign}${Number.isInteger(k) ? k : Number(k.toFixed(1))}k`;
  }
  return String(Math.trunc(valor));
}

export function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function getEcosystemStatus(
  poblacion: number,
  umbralPeligro: number,
  umbralSostenible: number,
): 'sostenible' | 'debil' | 'colapsado' {
  if (poblacion < umbralPeligro) return 'colapsado';
  if (poblacion >= umbralSostenible) return 'sostenible';
  return 'debil';
}

export function getEcosystemStatusLabel(
  status: 'sostenible' | 'debil' | 'colapsado',
): string {
  if (status === 'colapsado') return 'COLAPSADO por sobrepesca';
  if (status === 'sostenible') return 'SOSTENIBLE';
  return 'DÉBIL (en riesgo)';
}

export interface BoatValidationResult {
  ok: true;
  alquiler: number;
  sobrecoste: number;
  gastoFijo: number;
  intereses: number;
  esRescate: boolean;
  maxBarcos: number;
}

export interface BoatValidationError {
  ok: false;
  error: string;
}

export function validateBoatDecision(
  sim: SimuladorPesca,
  emp: Alumno,
  barcos: number,
): BoatValidationResult | BoatValidationError {
  if (!Number.isInteger(barcos) || !Number.isFinite(barcos) || barcos < 0) {
    return {
      ok: false,
      error: 'Introduce un número entero válido (0 o mayor) de barcos.',
    };
  }

  const precioBarco = sim.calcularPrecioBarco();
  const [maxBarcos, esRescate] = sim.obtenerMaxBarcos(emp, precioBarco);

  if (barcos > maxBarcos) {
    if (esRescate) {
      return {
        ok: false,
        error: `Has agotado tu crédito y solo puedes elegir 0 o 1 barco artesanal subvencionado (cede el ${(config.COMISION_BARCO_RESCATE * 100).toFixed(0)}% de ingresos).`,
      };
    }
    const [alquiler, sobrecoste] = sim.calcularCosteFlota(barcos, precioBarco);
    const poderAdq = emp.dinero + config.LIMITE_CREDITO;
    return {
      ok: false,
      error: `No puedes financiar ${barcos} barcos. Disponible con crédito: ${fmtEurPesca(poderAdq)} € | Coste flota: ${fmtEurPesca(alquiler + sobrecoste)} € | Máximo permitido este mes: ${maxBarcos} barcos.`,
    };
  }

  const usoRescate = esRescate && barcos === 1;
  const [alquiler, sobrecoste, gastoFijo] = sim.calcularCosteFlota(
    barcos,
    precioBarco,
    usoRescate,
  );
  const saldoTrasAlquiler = emp.dinero - alquiler - sobrecoste - gastoFijo;
  const deudaFinanciada = Math.max(0, -saldoTrasAlquiler);
  const intereses =
    Math.round(
      (deudaFinanciada * config.TASA_INTERES_CREDITO + Number.EPSILON) * 100,
    ) / 100;

  return {
    ok: true,
    alquiler,
    sobrecoste,
    gastoFijo,
    intereses,
    esRescate: usoRescate,
    maxBarcos,
  };
}

export function computeTeamFeedback(
  emp: Alumno,
  alertaEcologica: 'none' | 'aviso' | 'critica',
): string {
  if (emp.uso_rescate_mes) {
    return 'Saliste en modo rescate (1 barco subvencionado, cediendo el 50% de ingresos).';
  }
  if (emp.barcos_alquilados === 0) {
    return 'Dejaste la flota en puerto: solo pagaste el amarre y ayudaste a recuperar el stock.';
  }
  if (alertaEcologica === 'critica' && emp.beneficio_mes < 0) {
    return 'El stock está en colapso crítico (efecto Allee) y tu salida generó pérdidas.';
  }
  if (emp.beneficio_mes < 0 && emp.intereses_mes > 0) {
    return 'El uso del crédito y los costes de flota superaron tus ingresos este mes.';
  }
  if (emp.beneficio_mes < 0) {
    return 'Pérdidas este mes: el precio del pescado no compensó el alquiler de la flota.';
  }
  if (emp.sobrecoste_flota_mes > 0 && emp.beneficio_mes >= 0) {
    return 'Obtuviste beneficio, pero los barcos extra aplicaron recargo de flota.';
  }
  if (emp.beneficio_mes >= 5000) {
    return 'Excelente mes: gran equilibrio entre tamaño de flota y precio del pescado.';
  }
  return 'Buen mes en positivo; vigila la evolución del ecosistema para el próximo turno.';
}

export function computeSustainabilityMetrics(
  teamName: string,
  dineroActual: number,
  monthHistory: PescaMonthHistoryRecord[],
  refBoatsPerTeam = config.BARCOS_REF_POR_EQUIPO,
): PescaTeamSustainabilityDTO {
  const beneficioTotal = Math.round((dineroActual - config.PRESUPUESTO_INICIAL) * 100) / 100;
  const rentabilidadPct = (beneficioTotal / config.PRESUPUESTO_INICIAL) * 100;

  let mesesSobrepesca = 0;
  let mesesConservadores = 0;
  let mesesEnRescate = 0;
  let sumaBarcos = 0;
  let capturaEquipo = 0;
  let capturaClase = 0;
  let mesesJugados = 0;
  let penalizacionAcum = 0;

  for (const month of monthHistory) {
    capturaClase += month.captura_total;
    const rec = month.equipos.find((e) => e.nombre === teamName);
    if (!rec) continue;
    mesesJugados += 1;
    sumaBarcos += rec.barcos;
    capturaEquipo += rec.captura;

    if (rec.uso_rescate) {
      mesesEnRescate += 1;
      penalizacionAcum += 6;
    }

    if (rec.barcos > refBoatsPerTeam) {
      mesesSobrepesca += 1;
      const exceso = rec.barcos - refBoatsPerTeam;
      penalizacionAcum += 8 + Math.min(12, exceso * 3);
    } else {
      mesesConservadores += 1;
    }

    // Extra penalty for fishing hard during biological stress / Allee warning
    if (!month.sostenible_mes && rec.barcos > refBoatsPerTeam) {
      penalizacionAcum += 6;
    }
    if (month.alerta_ecologica === 'critica' && rec.barcos >= 2) {
      penalizacionAcum += 10;
    } else if (month.alerta_ecologica === 'aviso' && rec.barcos > refBoatsPerTeam) {
      penalizacionAcum += 6;
    }
  }

  const mediaBarcos =
    mesesJugados > 0 ? Math.round((sumaBarcos / mesesJugados) * 10) / 10 : 0;
  const cuotaCapturaPct =
    capturaClase > 0
      ? Math.round((capturaEquipo / capturaClase) * 1000) / 10
      : 0;

  const indiceSostenibilidad =
    mesesJugados === 0
      ? 100
      : Math.max(
          0,
          Math.min(
            100,
            Math.round(100 - penalizacionAcum / Math.max(1, mesesJugados / 4)),
          ),
        );

  let perfilEstrategia: 'Conservadora' | 'Equilibrada' | 'Extractiva' =
    'Equilibrada';
  if (indiceSostenibilidad >= 75) {
    perfilEstrategia = 'Conservadora';
  } else if (indiceSostenibilidad < 45) {
    perfilEstrategia = 'Extractiva';
  }

  return {
    beneficio_total: beneficioTotal,
    rentabilidad_pct: Math.round(rentabilidadPct * 10) / 10,
    meses_sobrepesca: mesesSobrepesca,
    meses_conservadores: mesesConservadores,
    meses_en_rescate: mesesEnRescate,
    media_barcos: mediaBarcos,
    cuota_captura_pct: cuotaCapturaPct,
    indice_sostenibilidad: indiceSostenibilidad,
    perfil_estrategia: perfilEstrategia,
  };
}

export function buildDiscussionPrompts(
  status: 'sostenible' | 'debil' | 'colapsado',
  ranking: PescaTeamPublicDTO[],
  monthHistory: PescaMonthHistoryRecord[],
): string[] {
  const overfishedMonths = monthHistory.filter((m) => !m.sostenible_mes).length;
  const leader = ranking[0];
  const mostSustainable = [...ranking].sort(
    (a, b) =>
      b.sostenibilidad.indice_sostenibilidad -
      a.sostenibilidad.indice_sostenibilidad,
  )[0];

  const prompts: string[] = [];

  if (status === 'colapsado') {
    prompts.push(
      `El stock colapsó tras ${overfishedMonths} meses de balance biológico negativo. ¿En qué mes debería haberse pactado una veda o límite de barcos?`,
    );
  } else if (status === 'sostenible') {
    prompts.push(
      'La clase logró mantener un ecosistema sostenible. ¿Qué decisiones colectivas permitieron compatibilizar rentabilidad y regeneración natural?',
    );
  } else {
    prompts.push(
      `El ecosistema terminó en zona de riesgo (${overfishedMonths} meses con balance negativo). ¿Un año más de pesca igual habría provocado el colapso?`,
    );
  }

  if (leader && mostSustainable && leader.nombre !== mostSustainable.nombre) {
    prompts.push(
      `Ganó en capital «${leader.nombre}» (${leader.sostenibilidad.indice_sostenibilidad}/100 sost.), mientras que la más sostenible fue «${mostSustainable.nombre}» (${mostSustainable.sostenibilidad.indice_sostenibilidad}/100). ¿Fue justa la competencia?`,
    );
  } else if (leader) {
    prompts.push(
      `«${leader.nombre}» lideró la clasificación con perfil ${leader.sostenibilidad.perfil_estrategia.toLowerCase()}. ¿Por qué funcionó su estrategia frente al resto de flotas?`,
    );
  }

  prompts.push(
    '¿Qué efecto tuvo la elasticidad del precio del pescado cuando varios equipos sacaron muchos barcos al mismo tiempo?',
  );

  return prompts;
}

function escapeCsvCell(val: string | number | boolean): string {
  const raw = String(val);
  if (/[",\n\r;]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function generatePescaCsv(
  roomCode: string,
  perfil: string,
  monthHistory: PescaMonthHistoryRecord[],
): string {
  const headers = [
    'Sala',
    'Escenario',
    'Mes_Num',
    'Mes',
    'Equipo',
    'Barcos',
    'Captura',
    'Cuota_Captura_Pct',
    'Precio_Barco_EUR',
    'Precio_Pescado_Est_EUR',
    'Precio_Pescado_Real_EUR',
    'Ingresos_EUR',
    'Gastos_EUR',
    'Sobrecoste_Flota_EUR',
    'Intereses_EUR',
    'Beneficio_EUR',
    'Capital_Tras_Mes_EUR',
    'Modo_Rescate',
    'Poblacion_Antes',
    'Poblacion_Despues',
    'Crecimiento_Natural',
    'Balance_Biologico',
    'Alerta_Ecologica',
  ];
  const lines = [headers.join(',')];

  for (const m of monthHistory) {
    for (const eq of m.equipos) {
      const row = [
        roomCode,
        perfil,
        m.mes_idx + 1,
        m.mes_nombre,
        eq.nombre,
        eq.barcos,
        eq.captura,
        eq.share_captura_pct.toFixed(1),
        m.precio_barco.toFixed(2),
        m.precio_pescado_estimado.toFixed(2),
        m.precio_pescado_real.toFixed(2),
        eq.ingresos.toFixed(2),
        eq.gastos.toFixed(2),
        eq.sobrecoste.toFixed(2),
        eq.intereses.toFixed(2),
        eq.beneficio.toFixed(2),
        eq.dinero_tras.toFixed(2),
        eq.uso_rescate ? 'SI' : 'NO',
        Math.round(m.poblacion_antes),
        Math.round(m.poblacion_despues),
        Math.round(m.crecimiento_natural),
        Math.round(m.balance_biologico),
        m.alerta_ecologica,
      ];
      lines.push(row.map(escapeCsvCell).join(','));
    }
  }

  // Add UTF-8 BOM for clean Excel compatibility
  return `\uFEFF${lines.join('\r\n')}`;
}

export function generatePescaReport(
  roomCode: string,
  sim: SimuladorPesca,
  teams: PescaTeamPublicDTO[],
  historyLogs: string[],
  lastMonth: PescaLastMonthSummaryDTO | null,
): string {
  const status = getEcosystemStatus(
    sim.poblacion_peces,
    sim.umbral_peligro,
    sim.umbral_sostenible,
  );
  const ranking = [...teams].sort((a, b) => b.dinero - a.dinero);

  let txt = '';
  txt += '=========================================================\n';
  txt += '       INFORME FINAL · SIMULADOR DE ECOSISTEMA PESQUERO\n';
  txt += '=========================================================\n';
  txt += `Sala: ${roomCode}\n`;
  txt += `Escenario: ${sim.perfil_nombre}\n`;
  txt += `Meses jugados: ${sim.mes_idx}/${sim.meses.length}\n`;
  txt += `Población final: ${fmtIntPesca(sim.poblacion_peces)} peces\n`;
  txt += `Capacidad de carga: ${fmtIntPesca(sim.capacidad_carga)} peces\n`;
  txt += `Estado del ecosistema: ${getEcosystemStatusLabel(status)}\n`;
  if (lastMonth) {
    txt += `Último mes registrado: ${lastMonth.mes_nombre}\n`;
  }
  txt += '\n';
  txt += '--------- RANKING FINAL Y PERFIL DE SOSTENIBILIDAD -------\n';
  ranking.forEach((team, idx) => {
    const s = team.sostenibilidad;
    txt += `${idx + 1}. ${team.nombre} [${s.perfil_estrategia}]\n`;
    txt += `   Capital final: ${fmtEurPesca(team.dinero)} € (beneficio: ${fmtSignedEurPesca(s.beneficio_total)} | ${s.rentabilidad_pct.toFixed(1)}%)\n`;
    txt += `   Capturas totales: ${fmtIntPesca(team.total_captura)} peces (${s.cuota_captura_pct.toFixed(1)}%) | Media barcos/mes: ${s.media_barcos}\n`;
    txt += `   Índice sostenibilidad: ${s.indice_sostenibilidad}/100 (meses sobre referencia: ${s.meses_sobrepesca} | rescate: ${s.meses_en_rescate})\n`;
  });
  txt += '\n';
  if (historyLogs.length > 0) {
    txt += '------------------- REGISTRO DE MESES -------------------\n';
    txt += historyLogs.join('\n');
    txt += '\n';
  }
  return txt;
}

export interface SerializedPescaTeam {
  nombre: string;
  color: string;
  dinero: number;
  barcos_alquilados: number;
  uso_rescate_mes: boolean;
  captura_mes: number;
  ingresos_mes: number;
  gastos_mes: number;
  sobrecoste_flota_mes: number;
  intereses_mes: number;
  beneficio_mes: number;
  totalCaptura: number;
  totalBarcos: number;
  historialDinero: number[];
}

export interface SerializedPescaSave {
  version: number;
  app: 'pesca';
  savedAt: string;
  perfil: string;
  durationSec: number;
  autoAdvance: boolean;
  autoResolveAllSubmitted: boolean;
  pauseAfterMonth: boolean;
  mes_idx: number;
  poblacion_peces: number;
  historial_poblacion: number[];
  historial_meses_nombres: string[];
  barcos_totales_mes_anterior: number;
  captura_total_mes_anterior: number;
  teams: SerializedPescaTeam[];
  monthHistory: PescaMonthHistoryRecord[];
  historyLogs: string[];
  lastMonthSummary: PescaLastMonthSummaryDTO | null;
}

export function serializePescaSave(params: {
  sim: SimuladorPesca;
  durationSec: number;
  autoAdvance: boolean;
  autoResolveAllSubmitted: boolean;
  pauseAfterMonth: boolean;
  teamsMeta: Array<{
    nombre: string;
    color: string;
    totalCaptura: number;
    totalBarcos: number;
    historialDinero: number[];
  }>;
  monthHistory: PescaMonthHistoryRecord[];
  historyLogs: string[];
  lastMonthSummary: PescaLastMonthSummaryDTO | null;
}): SerializedPescaSave {
  const { sim, teamsMeta } = params;
  return {
    version: PESCA_SAVE_VERSION,
    app: 'pesca',
    savedAt: new Date().toISOString(),
    perfil: sim.perfil_nombre,
    durationSec: params.durationSec,
    autoAdvance: params.autoAdvance,
    autoResolveAllSubmitted: params.autoResolveAllSubmitted,
    pauseAfterMonth: params.pauseAfterMonth,
    mes_idx: sim.mes_idx,
    poblacion_peces: sim.poblacion_peces,
    historial_poblacion: [...sim.historial_poblacion],
    historial_meses_nombres: [...sim.historial_meses_nombres],
    barcos_totales_mes_anterior: sim.barcos_totales_mes_anterior,
    captura_total_mes_anterior: sim.captura_total_mes_anterior,
    teams: sim.empresas.map((emp, idx) => {
      const meta = teamsMeta.find((m) => m.nombre === emp.nombre);
      return {
        nombre: emp.nombre,
        color: meta?.color ?? PESCA_TEAM_COLORS[idx % PESCA_TEAM_COLORS.length],
        dinero: emp.dinero,
        barcos_alquilados: emp.barcos_alquilados,
        uso_rescate_mes: emp.uso_rescate_mes,
        captura_mes: emp.captura_mes,
        ingresos_mes: emp.ingresos_mes,
        gastos_mes: emp.gastos_mes,
        sobrecoste_flota_mes: emp.sobrecoste_flota_mes,
        intereses_mes: emp.intereses_mes,
        beneficio_mes: emp.beneficio_mes,
        totalCaptura: meta?.totalCaptura ?? 0,
        totalBarcos: meta?.totalBarcos ?? 0,
        historialDinero: meta?.historialDinero
          ? [...meta.historialDinero]
          : [config.PRESUPUESTO_INICIAL],
      };
    }),
    monthHistory: params.monthHistory,
    historyLogs: params.historyLogs,
    lastMonthSummary: params.lastMonthSummary,
  };
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function parseAndValidatePescaSave(
  rawJson: string,
): { ok: true; save: SerializedPescaSave; simulador: SimuladorPesca } | { ok: false; error: string } {
  if (typeof rawJson !== 'string' || rawJson.length === 0 || rawJson.length > 1024 * 512) {
    return { ok: false, error: 'El archivo de guardado está vacío o supera el tamaño permitido.' };
  }

  let data: unknown;
  try {
    data = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'El archivo no es un JSON válido.' };
  }

  if (!data || typeof data !== 'object') {
    return { ok: false, error: 'Estructura de guardado no válida.' };
  }

  const obj = data as Partial<SerializedPescaSave>;
  if (obj.app !== 'pesca' || obj.version !== PESCA_SAVE_VERSION) {
    return {
      ok: false,
      error: 'Este archivo no corresponde a una partida guardada de Ecosistema Pesquero.',
    };
  }
  if (typeof obj.perfil !== 'string' || !(obj.perfil in config.PERFILES_DIFICULTAD)) {
    return { ok: false, error: 'El escenario guardado no es válido.' };
  }
  if (!Array.isArray(obj.teams) || obj.teams.length === 0 || obj.teams.length > 20) {
    return { ok: false, error: 'La partida debe contener entre 1 y 20 equipos.' };
  }
  if (
    !isFiniteNum(obj.mes_idx) ||
    !Number.isInteger(obj.mes_idx) ||
    obj.mes_idx < 0 ||
    obj.mes_idx > config.MESES.length
  ) {
    return { ok: false, error: 'El índice de mes guardado no es válido.' };
  }
  if (!isFiniteNum(obj.poblacion_peces) || obj.poblacion_peces < 0) {
    return { ok: false, error: 'La población de peces guardada no es válida.' };
  }

  const cleanTeams: SerializedPescaTeam[] = [];
  const seen = new Set<string>();
  for (const t of obj.teams) {
    if (!t || typeof t !== 'object') {
      return { ok: false, error: 'Uno de los equipos guardados no es válido.' };
    }
    const nombre =
      typeof t.nombre === 'string'
        ? t.nombre.trim().replace(/\s+/g, ' ').slice(0, 32)
        : '';
    if (nombre.length < 2 || seen.has(nombre.toLowerCase())) {
      return { ok: false, error: 'Hay nombres de equipo inválidos o duplicados en el archivo.' };
    }
    if (!isFiniteNum(t.dinero)) {
      return { ok: false, error: `Capital inválido en el equipo "${nombre}".` };
    }
    seen.add(nombre.toLowerCase());
    cleanTeams.push({
      nombre,
      color:
        typeof t.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(t.color)
          ? t.color
          : PESCA_TEAM_COLORS[cleanTeams.length % PESCA_TEAM_COLORS.length],
      dinero: t.dinero,
      barcos_alquilados: isFiniteNum(t.barcos_alquilados) ? Math.max(0, Math.trunc(t.barcos_alquilados)) : 0,
      uso_rescate_mes: Boolean(t.uso_rescate_mes),
      captura_mes: isFiniteNum(t.captura_mes) ? Math.max(0, Math.trunc(t.captura_mes)) : 0,
      ingresos_mes: isFiniteNum(t.ingresos_mes) ? t.ingresos_mes : 0,
      gastos_mes: isFiniteNum(t.gastos_mes) ? t.gastos_mes : 0,
      sobrecoste_flota_mes: isFiniteNum(t.sobrecoste_flota_mes) ? t.sobrecoste_flota_mes : 0,
      intereses_mes: isFiniteNum(t.intereses_mes) ? t.intereses_mes : 0,
      beneficio_mes: isFiniteNum(t.beneficio_mes) ? t.beneficio_mes : 0,
      totalCaptura: isFiniteNum(t.totalCaptura) ? Math.max(0, Math.trunc(t.totalCaptura)) : 0,
      totalBarcos: isFiniteNum(t.totalBarcos) ? Math.max(0, Math.trunc(t.totalBarcos)) : 0,
      historialDinero: Array.isArray(t.historialDinero)
        ? t.historialDinero.filter(isFiniteNum)
        : [config.PRESUPUESTO_INICIAL, t.dinero],
    });
  }

  const sim = new SimuladorPesca(
    cleanTeams.map((t) => t.nombre),
    obj.perfil,
  );
  sim.mes_idx = obj.mes_idx;
  sim.poblacion_peces = Math.min(
    sim.capacidad_carga,
    Math.max(sim.poblacion_minima, obj.poblacion_peces),
  );
  sim.barcos_totales_mes_anterior = isFiniteNum(obj.barcos_totales_mes_anterior)
    ? Math.max(0, obj.barcos_totales_mes_anterior)
    : sim.barcos_totales_ref;
  sim.captura_total_mes_anterior = isFiniteNum(obj.captura_total_mes_anterior)
    ? Math.max(0, obj.captura_total_mes_anterior)
    : sim.captura_total_ref;

  if (
    Array.isArray(obj.historial_poblacion) &&
    Array.isArray(obj.historial_meses_nombres) &&
    obj.historial_poblacion.length === obj.historial_meses_nombres.length &&
    obj.historial_poblacion.length > 0
  ) {
    sim.historial_poblacion = obj.historial_poblacion.filter(isFiniteNum);
    sim.historial_meses_nombres = obj.historial_meses_nombres.map((s) =>
      typeof s === 'string' ? s.slice(0, 12) : '',
    );
  }

  sim.empresas = cleanTeams.map((t) => {
    const emp = new Alumno(t.nombre, t.dinero);
    emp.barcos_alquilados = t.barcos_alquilados;
    emp.uso_rescate_mes = t.uso_rescate_mes;
    emp.captura_mes = t.captura_mes;
    emp.ingresos_mes = t.ingresos_mes;
    emp.gastos_mes = t.gastos_mes;
    emp.sobrecoste_flota_mes = t.sobrecoste_flota_mes;
    emp.intereses_mes = t.intereses_mes;
    emp.beneficio_mes = t.beneficio_mes;
    return emp;
  });

  const durationSec =
    isFiniteNum(obj.durationSec) &&
    Number.isInteger(obj.durationSec) &&
    obj.durationSec >= 15 &&
    obj.durationSec <= 7200
      ? obj.durationSec
      : PESCA_DEFAULT_TIMER_SEC;

  const save: SerializedPescaSave = {
    version: PESCA_SAVE_VERSION,
    app: 'pesca',
    savedAt: typeof obj.savedAt === 'string' ? obj.savedAt : new Date().toISOString(),
    perfil: obj.perfil,
    durationSec,
    autoAdvance: typeof obj.autoAdvance === 'boolean' ? obj.autoAdvance : true,
    autoResolveAllSubmitted:
      typeof obj.autoResolveAllSubmitted === 'boolean'
        ? obj.autoResolveAllSubmitted
        : true,
    pauseAfterMonth:
      typeof obj.pauseAfterMonth === 'boolean' ? obj.pauseAfterMonth : true,
    mes_idx: sim.mes_idx,
    poblacion_peces: sim.poblacion_peces,
    historial_poblacion: sim.historial_poblacion,
    historial_meses_nombres: sim.historial_meses_nombres,
    barcos_totales_mes_anterior: sim.barcos_totales_mes_anterior,
    captura_total_mes_anterior: sim.captura_total_mes_anterior,
    teams: cleanTeams,
    monthHistory: Array.isArray(obj.monthHistory) ? obj.monthHistory : [],
    historyLogs: Array.isArray(obj.historyLogs)
      ? obj.historyLogs.filter((s): s is string => typeof s === 'string')
      : [],
    lastMonthSummary:
      obj.lastMonthSummary && typeof obj.lastMonthSummary === 'object'
        ? obj.lastMonthSummary
        : null,
  };

  return { ok: true, save, simulador: sim };
}
