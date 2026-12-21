export const TITULO_APP = 'Simulador de Pesca Escolar';

export const COLOR_FONDO = '#f4f6f9';
export const COLOR_PANEL_SUPERIOR = '#ecf0f1';
export const COLOR_PANEL_CENTRAL = '#ffffff';
export const COLOR_CONSOLA_BG = '#2c3e50';
export const COLOR_CONSOLA_FG = '#ecf0f1';

export const EQUIPOS_BASE = 4;

export const POBLACION_PECES_INICIAL = 100000.0;
export const CAPACIDAD_CARGA = 250000.0;
export const CAPTURABILIDAD = 0.005;
export const POBLACION_MINIMA = 100.0;

export const UMBRAL_PELIGRO_PECES = 20000.0;
export const UMBRAL_SOSTENIBLE_PECES = 80000.0;

export const FACTOR_UMBRAL_ALLEE = 0.4;
export const TASA_DECLIVE_ALLEE_MAX = -0.25;

export const PRESUPUESTO_INICIAL = 20000.0;
export const COSTE_FIJO_OPERATIVO = 400.0;
export const COSTE_FIJO_AMARRE = 150.0;
export const LIMITE_CREDITO = 5000.0;
export const TASA_INTERES_CREDITO = 0.05;

export const PRECIO_BASE_BARCO = 2500.0;
export const PRECIO_MINIMO_BARCO = 1750.0;
export const PRECIO_MAXIMO_BARCO = 4500.0;
export const RECARGO_BARCO_EXTRA = 0.15;

export const PRECIO_BASE_PESCADO = 7.5;
export const PRECIO_MINIMO_PESCADO = 3.5;
export const PRECIO_MAXIMO_PESCADO = 18.0;
export const ELASTICIDAD_PRECIO_OFERTA = 0.4;

export const BARCOS_REF_POR_EQUIPO = 3;
export const CAPTURA_REF_POR_EQUIPO = 1500.0;

export const RATIO_OFERTA_MIN_CAPTURA = 0.25;

export const COMISION_BARCO_RESCATE = 0.5;

export interface PerfilConfig {
  mult_poblacion: number;
  mult_reproduccion: number;
  mult_precio_pescado: number;
  mult_recargo_flota: number;
}

export const PERFIL_POR_DEFECTO = 'Equilibrado (Estándar)';

export const PERFILES_DIFICULTAD: Record<string, PerfilConfig> = {
  'Fácil (Mar Abundante)': {
    mult_poblacion: 1.25,
    mult_reproduccion: 1.2,
    mult_precio_pescado: 1.1,
    mult_recargo_flota: 0.75,
  },
  'Equilibrado (Estándar)': {
    mult_poblacion: 1.0,
    mult_reproduccion: 1.0,
    mult_precio_pescado: 1.0,
    mult_recargo_flota: 1.0,
  },
  'Difícil (Mar Frágil)': {
    mult_poblacion: 0.8,
    mult_reproduccion: 0.85,
    mult_precio_pescado: 0.95,
    mult_recargo_flota: 1.3,
  },
};

export const MESES = [
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
];

export const TASAS_REPRODUCCION = [
  0.1, 0.08, 0.05, 0.05, 0.05, 0.08, 0.2, 0.3, 0.25, 0.15, 0.1, 0.1,
];

export const DEMANDAS_PESCADO = [
  1.0, 0.9, 0.9, 1.5, 0.8, 0.8, 1.0, 1.1, 1.0, 1.2, 1.3, 1.2,
];
