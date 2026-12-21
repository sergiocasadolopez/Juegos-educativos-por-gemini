export const TITULO_APP = 'Simulador Mercado Inmobiliario Avanzado';

export const COLOR_FONDO = '#f4f6f9';
export const COLOR_PANEL_SUPERIOR = '#ecf0f1';
export const COLOR_PANEL_CENTRAL = '#ffffff';
export const COLOR_CONSOLA_BG = '#2d3436';
export const COLOR_CONSOLA_FG = '#dfe6e9';

export const TEMPORIZADOR_SEGUNDOS_INICIALES = 180;

export const COLORES_GRAFICA = [
  '#e74c3c',
  '#2980b9',
  '#27ae60',
  '#8e44ad',
  '#f39c12',
  '#d35400',
  '#16a085',
  '#c0392b',
  '#2c3e50',
  '#1abc9c',
  '#7f8c8d',
  '#e84393',
];

export const PRESUPUESTO_INICIAL = 5000000.0;
export const PODER_ADQUISITIVO_INICIAL = 1.0;
export const PODER_ADQUISITIVO_MIN = 0.6;
export const PODER_ADQUISITIVO_MAX = 1.5;

export const IPC_INICIAL = 100.0;
export const IPC_MINIMO = 30.0;
export const IPC_VARIACION_MIN = -0.04;
export const IPC_VARIACION_MAX = 0.08;

export const ANIO_INICIAL = 2025;
export const PASO_ANIOS = 5;
export const MAX_TURNOS = 20;
export const TURNO_IMPUESTO_LUJO = 9;

export type CalidadVivienda = 'Baja' | 'Media' | 'Alta';

export const COSTES_BASE: Record<CalidadVivienda, number> = {
  Baja: 60000,
  Media: 120000,
  Alta: 250000,
};

export const RECARGOS_IMPUESTO_LUJO: Record<CalidadVivienda, number> = {
  Baja: 1.05,
  Media: 1.07,
  Alta: 1.1,
};

export const TASA_MANTENIMIENTO_STOCK = 0.05;
export const RECARGO_CONSTRUCCION_POR_BLOQUE = 0.015;
export const TAMANO_BLOQUE_CONSTRUCCION = 5;
export const TASA_INTERES_MIN = 0.02;
export const TASA_INTERES_MAX = 0.05;
export const TURNOS_NEGATIVO_QUIEBRA = 2;

export const LIMITE_PRESTAMO_BASE = PRESUPUESTO_INICIAL;
export const FACTOR_LIMITE_CREDITO = 2.0;

export const TASA_NATALIDAD_BASE = 0.5;

export const COHORTES_INICIALES = [
  2500, 2600, 2800, 3000, 3200, 3500,
  3400, 3200, 3000, 2800, 2500, 2200,
  1800, 1400, 1000, 600, 300, 100,
];

export type EventoBase = [string, number, number];
export type EventoAnunciado = [string, number, number, boolean];

export const POOL_EVENTOS_BASE: EventoBase[] = [
  ['Crisis Financiera Global', -0.2, 15.0],
  ['Boom Demográfico Regional', 0.15, 5.0],
  ['Incentivos Fiscales de Vivienda', 0.1, -5.0],
  ['Huelga General de la Construcción', -0.05, 20.0],
  ['Regulación de Alquileres', -0.15, -10.0],
  ['Apertura de Gran Centro Tecnológico', 0.25, 10.0],
  ['Subvenciones a Jóvenes Emprendedores', 0.05, 5.0],
  ['Inversión de Fondos Extranjeros', 0.15, 12.0],
  ['Periodo de Estabilidad de Precios', 0.0, -8.0],
  ['Auge del Turismo e Inversión Vacacional', 0.1, 8.0],
  ['Encarecimiento de Materias Primas', -0.05, 18.0],
  ['Bajada de Tipos Hipotecarios', 0.15, 4.0],
  ['Recorte del Gasto Público en Infraestructuras', -0.1, -6.0],
  ['Expansión del Transporte Metropolitano', 0.12, 6.0],
  ['Crisis Energética Internacional', -0.15, 16.0],
  ['Plan Estatal de Rehabilitación Urbana', 0.08, 3.0],
  ['Fuga de Talento y Desaceleración Laboral', -0.12, -5.0],
  ['Reforma Fiscal Pro-Inversión', 0.1, -4.0],
  ['Saturación Logística en Suministros', -0.05, 12.0],
];

export const EVENTO_IMPUESTO_LUJO: EventoAnunciado = [
  '🔴 PRIMICIA: Proyecto de Impuesto de Lujo (Subirá permanentemente los costes a partir del próximo turno)',
  0.0,
  0.0,
  true,
];

export const EVENTO_ESTABILIDAD: EventoAnunciado = [
  'Estabilidad de Mercado',
  0.0,
  0.0,
  false,
];
