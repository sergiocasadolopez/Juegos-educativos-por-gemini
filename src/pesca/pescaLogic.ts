import * as config from './config';
import type { Alumno, SimuladorPesca } from './simulador';
import type {
  PescaLastMonthSummaryDTO,
  PescaTeamPublicDTO,
} from './protocol';

export const PESCA_DEFAULT_TIMER_SEC = 180;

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

export function fmtIntPesca(val: number): string {
  return Math.trunc(val).toLocaleString('en-US');
}

export function formatearK(valor: number): string {
  if (valor >= 1000) {
    const k = valor / 1000;
    return `${Number.isInteger(k) ? k : Number(k.toFixed(1))}k`;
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
  const intereses = Math.round((deudaFinanciada * config.TASA_INTERES_CREDITO + Number.EPSILON) * 100) / 100;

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
  txt += '--------------------- RANKING FINAL ---------------------\n';
  ranking.forEach((team, idx) => {
    txt += `${idx + 1}. ${team.nombre}\n`;
    txt += `   Capital final: ${fmtEurPesca(team.dinero)} €\n`;
    txt += `   Capturas totales: ${fmtIntPesca(team.total_captura)} peces | Barcos acumulados: ${team.total_barcos}\n`;
  });
  txt += '\n';
  if (historyLogs.length > 0) {
    txt += '------------------- REGISTRO DE MESES -------------------\n';
    txt += historyLogs.join('\n');
    txt += '\n';
  }
  return txt;
}
