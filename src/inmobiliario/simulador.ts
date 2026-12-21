import * as config from './config';

export const VERSION_ESQUEMA_GUARDADO = 2;

export function fmtEur(val: number, decimals = 0): string {
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fmtSignedEur(val: number, decimals = 0): string {
  const prefix = val >= 0 ? '+' : '';
  return `${prefix}${fmtEur(val, decimals)}`;
}

function randomUniform(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function formatDateNow(compact = false): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = d.getFullYear();
  const m = pad(d.getMonth() + 1);
  const day = pad(d.getDate());
  const hh = pad(d.getHours());
  const mm = pad(d.getMinutes());
  const ss = pad(d.getSeconds());
  return compact ? `${y}${m}${day}_${hh}${mm}${ss}` : `${y}-${m}-${day} ${hh}:${mm}:${ss}`;
}

export function repartirEnterosHamilton(
  totalARepartir: number,
  pesos: number[],
  topes?: number[],
  desplazamientoEmpate = 0,
): number[] {
  const n = pesos.length;
  if (n === 0 || totalARepartir <= 0) {
    return new Array(n).fill(0);
  }

  const caps = topes
    ? topes.map((t) => Math.max(0, Math.trunc(t)))
    : pesos.map((p) => Math.ceil(Math.max(0.0, p)));

  const asignacion = new Array<number>(n).fill(0);
  const sumTopes = caps.reduce((acc, v) => acc + v, 0);
  let pendiente = Math.min(Math.trunc(totalARepartir), sumTopes);
  if (pendiente <= 0) return asignacion;

  while (pendiente > 0) {
    const activos: number[] = [];
    for (let i = 0; i < n; i++) {
      if (asignacion[i] < caps[i] && pesos[i] > 0) {
        activos.push(i);
      }
    }
    if (activos.length === 0) break;

    const sumaPesos = activos.reduce((acc, i) => acc + pesos[i], 0);
    if (sumaPesos <= 0) break;

    const restos: Array<[number, number, number]> = [];
    let repartidoEnRonda = 0;

    for (const i of activos) {
      const exacta = pendiente * (pesos[i] / sumaPesos);
      const capacidad = caps[i] - asignacion[i];
      const entero = Math.min(capacidad, Math.floor(exacta));
      asignacion[i] += entero;
      repartidoEnRonda += entero;
      if (asignacion[i] < caps[i]) {
        const claveEmpate = ((i - desplazamientoEmpate) % n + n) % n;
        restos.push([exacta - Math.floor(exacta), -claveEmpate, i]);
      }
    }

    pendiente -= repartidoEnRonda;
    if (pendiente <= 0 || restos.length === 0) break;

    restos.sort((a, b) => {
      if (b[0] !== a[0]) return b[0] - a[0];
      return b[1] - a[1];
    });

    let asignadoExtra = false;
    for (const [, , idx] of restos) {
      if (pendiente <= 0) break;
      if (asignacion[idx] < caps[idx]) {
        asignacion[idx] += 1;
        pendiente -= 1;
        asignadoExtra = true;
      }
    }
    if (!asignadoExtra) break;
  }

  return asignacion;
}

export interface ConstructoraJSON {
  nombre: string;
  dinero: number;
  color: string;
  const_b: number;
  const_m: number;
  const_a: number;
  stock_b: number;
  stock_m: number;
  stock_a: number;
  historial_rentabilidad: number[];
  historial_dinero: number[];
  historial_inversion: number[];
  historial_beneficio: number[];
  total_construidas: number;
  total_vendidas: number;
  prestamo_pendiente?: number;
  préstamo_pendiente?: number;
  interes_acumulado?: number;
  interés_acumulado?: number;
  turnos_negativo?: number;
  quebrada?: boolean;
}

export class Constructora {
  nombre: string;
  dinero: number;
  color: string;

  const_b = 0;
  const_m = 0;
  const_a = 0;
  stock_b = 0;
  stock_m = 0;
  stock_a = 0;

  historial_rentabilidad: number[];
  historial_dinero: number[];
  historial_inversion: number[] = [];
  historial_beneficio: number[] = [];

  total_construidas = 0;
  total_vendidas = 0;

  prestamo_pendiente = 0.0;
  interes_acumulado = 0.0;

  turnos_negativo = 0;
  quebrada = false;

  constructor(nombre: string, presupuestoInicial: number, color: string) {
    this.nombre = nombre;
    this.dinero = presupuestoInicial;
    this.color = color;
    this.historial_rentabilidad = [0.0];
    this.historial_dinero = [presupuestoInicial];
  }

  toDict(): ConstructoraJSON {
    return {
      nombre: this.nombre,
      dinero: this.dinero,
      color: this.color,
      const_b: this.const_b,
      const_m: this.const_m,
      const_a: this.const_a,
      stock_b: this.stock_b,
      stock_m: this.stock_m,
      stock_a: this.stock_a,
      historial_rentabilidad: [...this.historial_rentabilidad],
      historial_dinero: [...this.historial_dinero],
      historial_inversion: [...this.historial_inversion],
      historial_beneficio: [...this.historial_beneficio],
      total_construidas: this.total_construidas,
      total_vendidas: this.total_vendidas,
      prestamo_pendiente: this.prestamo_pendiente,
      interes_acumulado: this.interes_acumulado,
      turnos_negativo: this.turnos_negativo,
      quebrada: this.quebrada,
    };
  }

  fromDict(data: ConstructoraJSON): void {
    this.nombre = data.nombre;
    this.dinero = Number(data.dinero);
    this.color = data.color;
    this.const_b = Math.trunc(data.const_b);
    this.const_m = Math.trunc(data.const_m);
    this.const_a = Math.trunc(data.const_a);
    this.stock_b = Math.trunc(data.stock_b);
    this.stock_m = Math.trunc(data.stock_m);
    this.stock_a = Math.trunc(data.stock_a);
    this.historial_rentabilidad = [...data.historial_rentabilidad];
    this.historial_dinero = [...data.historial_dinero];
    this.historial_inversion = [...data.historial_inversion];
    this.historial_beneficio = [...data.historial_beneficio];
    this.total_construidas = Math.trunc(data.total_construidas);
    this.total_vendidas = Math.trunc(data.total_vendidas);
    this.prestamo_pendiente = Number(
      data.prestamo_pendiente ?? data.préstamo_pendiente ?? 0.0,
    );
    this.interes_acumulado = Number(
      data.interes_acumulado ?? data.interés_acumulado ?? 0.0,
    );
    this.turnos_negativo = Math.trunc(data.turnos_negativo ?? 0);
    this.quebrada = Boolean(data.quebrada ?? false);
  }
}

export interface RegistroEmpresaTurno {
  nombre: string;
  estaba_quebrada: boolean;
  quebrada_en_turno: boolean;
  const_b: number;
  const_m: number;
  const_a: number;
  vendidas_b: number;
  vendidas_m: number;
  vendidas_a: number;
  stock_final_b: number;
  stock_final_m: number;
  stock_final_a: number;
  inversion: number;
  ingresos: number;
  mantenimiento_stock: number;
  prestamo_solicitado: number;
  interes_pagado: number;
  beneficio_neto: number;
  capital_final: number;
  rentabilidad_pct: number;
  turnos_negativo: number;
}

export interface RegistroTurno {
  turno: number;
  anio: number;
  evento_nombre: string;
  evento_es_impuesto: boolean;
  evento_delta_pa: number;
  evento_delta_ipc: number;
  impuesto_lujo_activo: boolean;
  poblacion_inicio: number;
  poblacion_fin: number;
  nacimientos: number;
  muertes_totales: number;
  casas_liberadas: number;
  demanda_insatisfecha_previa: number;
  demanda_insatisfecha_final: number;
  demanda_neta: number;
  ratio_cobertura_demografica: number;
  cuota_demanda_b: number;
  cuota_demanda_m: number;
  cuota_demanda_a: number;
  poder_adquisitivo_inicio: number;
  poder_adquisitivo_post_evento: number;
  poder_adquisitivo_fin: number;
  ipc_inicio: number;
  ipc_post_evento: number;
  ipc_fin: number;
  ipc_variacion_pct: number;
  coste_b: number;
  coste_m: number;
  coste_a: number;
  precio_venta_b: number;
  precio_venta_m: number;
  precio_venta_a: number;
  oferta_b: number;
  oferta_m: number;
  oferta_a: number;
  oferta_total: number;
  construidas_total: number;
  ventas_b: number;
  ventas_m: number;
  ventas_a: number;
  ventas_total: number;
  stock_final_total: number;
  empresas: RegistroEmpresaTurno[];
}

export interface PartidaGuardadaJSON {
  version_esquema?: number;
  fecha_guardado?: string;
  presupuesto_inicial?: number;
  ano_actual?: number;
  turno_actual: number;
  poder_adquisitivo: number;
  ipc_actual: number;
  historial_ipc: number[];
  historial_anios: number[];
  historial_log?: string[];
  historial_turnos?: RegistroTurno[];
  cohortes?: number[];
  costes_base?: Record<config.CalidadVivienda, number>;
  costes_actuales?: Record<config.CalidadVivienda, number>;
  demanda_insatisfecha_acumulada: number;
  impuesto_ricos: boolean;
  pool_eventos: config.EventoBase[];
  eventos_usados: config.EventoBase[];
  evento_anunciado?: config.EventoAnunciado | null;
  empresas: ConstructoraJSON[];
}

export class SimuladorInmobiliario {
  presupuesto_inicial = config.PRESUPUESTO_INICIAL;
  poder_adquisitivo = config.PODER_ADQUISITIVO_INICIAL;
  ipc_actual = config.IPC_INICIAL;
  historial_ipc: number[];
  historial_anios: number[];
  historial_log: string[] = [];
  historial_turnos: RegistroTurno[] = [];

  costes_base: Record<config.CalidadVivienda, number>;
  costes_actuales: Record<config.CalidadVivienda, number>;
  cohortes: number[];
  empresas: Constructora[];

  ano_actual = config.ANIO_INICIAL;
  turno_actual = 0;
  demanda_insatisfecha_acumulada = 0;
  impuesto_ricos = false;

  pool_eventos: config.EventoBase[];
  eventos_usados: config.EventoBase[] = [];
  evento_anunciado: config.EventoAnunciado = config.EVENTO_ESTABILIDAD;

  constructor(nombresEmpresas: string[]) {
    this.historial_ipc = [this.ipc_actual];
    this.historial_anios = [config.ANIO_INICIAL];
    this.costes_base = { ...config.COSTES_BASE };
    this.costes_actuales = { ...this.costes_base };
    this.cohortes = [...config.COHORTES_INICIALES];

    this.empresas = nombresEmpresas.map(
      (nombre, i) =>
        new Constructora(
          nombre,
          this.presupuesto_inicial,
          config.COLORES_GRAFICA[i % config.COLORES_GRAFICA.length],
        ),
    );

    this.pool_eventos = shuffle([...config.POOL_EVENTOS_BASE]);
    this.prepararSiguienteEvento();
    this.estimarDemandaYCostes();
  }

  static etiquetasCohortes(): string[] {
    return Array.from({ length: 18 }, (_, i) =>
      i < 17 ? `${i * 5}-${i * 5 + 4}` : '85+',
    );
  }

  prepararSiguienteEvento(): void {
    if (this.turno_actual === config.TURNO_IMPUESTO_LUJO) {
      this.evento_anunciado = [...config.EVENTO_IMPUESTO_LUJO];
    } else if (this.pool_eventos.length > 0) {
      const [nombreEv, dPa, dIpc] = this.pool_eventos[0];
      this.evento_anunciado = [nombreEv, dPa, dIpc, false];
    } else {
      this.evento_anunciado = [...config.EVENTO_ESTABILIDAD];
    }
  }

  avanzarIpc(
    demandaNeta = 0,
    ofertaTotal = 0,
    construidasTurno = 0,
    stockFinalTotal = 0,
  ): void {
    const variacionBase = randomUniform(
      config.IPC_VARIACION_MIN,
      config.IPC_VARIACION_MAX,
    );
    const refMercado = Math.max(100, demandaNeta);
    // Presión de materiales y mano de obra si se construye por encima de la demanda
    const presionConstruccion =
      construidasTurno > refMercado
        ? Math.min(0.05, ((construidasTurno - refMercado) / refMercado) * 0.04)
        : 0;
    // Presión de alquileres y coste de vida cuando la oferta no cubre la demanda
    const presionEscasez =
      demandaNeta > ofertaTotal
        ? Math.min(0.04, ((demandaNeta - ofertaTotal) / refMercado) * 0.04)
        : 0;
    // Enfriamiento suave cuando se acumula demasiado stock sin vender
    const enfriamientoStock =
      stockFinalTotal > refMercado * 0.5
        ? -Math.min(0.035, ((stockFinalTotal - refMercado * 0.5) / refMercado) * 0.025)
        : 0;

    const variacion = Math.max(
      -0.08,
      Math.min(0.18, variacionBase + presionConstruccion + presionEscasez + enfriamientoStock),
    );
    this.ipc_actual = Math.max(
      config.IPC_MINIMO,
      this.ipc_actual * (1 + variacion),
    );
    this.historial_anios.push(this.ano_actual);
    this.historial_ipc.push(this.ipc_actual);
  }

  private calcularCuotasDemanda(): [number, number, number] {
    const pa = this.poder_adquisitivo;
    const pesoB = Math.max(0.2, 1.3 - pa * 0.45);
    const pesoM = Math.max(0.3, 0.8 + pa * 0.25);
    const pesoA = Math.max(0.08, Math.pow(pa, 2.0) * 0.45);
    const suma = pesoB + pesoM + pesoA;
    return [pesoB / suma, pesoM / suma, pesoA / suma];
  }

  estimarDemandaYCostes(): [number, number] {
    const jovenesEmancipables = (this.cohortes[5] * 0.8) / 2;
    const muertesEstimadas =
      this.cohortes[14] * 0.1 +
      this.cohortes[15] * 0.3 +
      this.cohortes[16] * 0.6 +
      this.cohortes[17] * 1.0;
    const casasLiberadas = (muertesEstimadas * 0.8) / 2;
    const demandaEstimada =
      jovenesEmancipables + this.demanda_insatisfecha_acumulada - casasLiberadas;

    const factorInflacion = this.ipc_actual / 100.0;
    (Object.keys(this.costes_actuales) as config.CalidadVivienda[]).forEach((cal) => {
      const margenImpuesto = this.impuesto_ricos
        ? (config.RECARGOS_IMPUESTO_LUJO[cal] ?? 1.0)
        : 1.0;
      this.costes_actuales[cal] =
        this.costes_base[cal] * factorInflacion * margenImpuesto;
    });

    return [Math.max(0, Math.trunc(demandaEstimada)), Math.trunc(casasLiberadas)];
  }

  calcularCosteConstruccion(
    cantB: number,
    cantM: number,
    cantA: number,
    costesRef?: Record<config.CalidadVivienda, number>,
  ): number {
    const cantidades = [cantB, cantM, cantA];
    if (cantidades.some((c) => !Number.isInteger(c) || c < 0)) {
      throw new Error('Las cantidades de viviendas deben ser enteros no negativos.');
    }
    const ref = costesRef ?? this.costes_actuales;
    const totalUnidades = cantB + cantM + cantA;
    const factorCosteVariable =
      1.0 +
      Math.floor(totalUnidades / config.TAMANO_BLOQUE_CONSTRUCCION) *
        config.RECARGO_CONSTRUCCION_POR_BLOQUE;
    const costeBase = cantB * ref.Baja + cantM * ref.Media + cantA * ref.Alta;
    return costeBase * factorCosteVariable;
  }

  calcularLimitePrestamo(empresa: Constructora): number {
    const disponible = Math.max(0.0, empresa.dinero);
    const baseIndexada =
      config.LIMITE_PRESTAMO_BASE * Math.max(1.0, this.ipc_actual / 100.0);
    return Math.max(baseIndexada, disponible * config.FACTOR_LIMITE_CREDITO);
  }

  validarDecisionConstruccion(
    empresa: Constructora,
    b: number,
    m: number,
    a: number,
  ): [number, number] {
    const coste = this.calcularCosteConstruccion(b, m, a);
    const disponible = Math.max(0.0, empresa.dinero);
    const faltante = Math.max(0.0, coste - disponible);
    const limitePrestamo = this.calcularLimitePrestamo(empresa);
    if (faltante > limitePrestamo) {
      throw new Error(
        `${empresa.nombre} supera el límite de crédito bancario (necesita ${fmtEur(faltante)}€ de préstamo y el máximo permitido es ${fmtEur(limitePrestamo)}€).`,
      );
    }
    return [coste, faltante];
  }

  aplicarDecisionConstruccion(
    empresa: Constructora,
    b: number,
    m: number,
    a: number,
  ): number {
    const [coste, faltante] = this.validarDecisionConstruccion(empresa, b, m, a);
    empresa.const_b = b;
    empresa.const_m = m;
    empresa.const_a = a;

    const disponible = Math.max(0.0, empresa.dinero);
    if (faltante > 0) {
      empresa.dinero -= disponible;
      empresa.prestamo_pendiente += faltante;
      let tasaInteres = (3 * (this.ipc_actual / 100.0)) / 100.0;
      tasaInteres = Math.max(
        config.TASA_INTERES_MIN,
        Math.min(config.TASA_INTERES_MAX, tasaInteres),
      );
      empresa.interes_acumulado += faltante * tasaInteres;
    } else {
      empresa.dinero -= coste;
    }
    return coste;
  }

  resolverMercado(): string {
    const [demandaNeta, casasLiberadasTurno] = this.estimarDemandaYCostes();
    const costesTurno = { ...this.costes_actuales };
    const demandaInsatisfechaPrevia = this.demanda_insatisfecha_acumulada;
    const poderAdquisitivoInicio = this.poder_adquisitivo;
    const ipcInicio = this.ipc_actual;
    const impuestoActivoInicio = this.impuesto_ricos;

    const empresasActivas = this.empresas.filter((emp) => !emp.quebrada);
    const ofertaBaja = empresasActivas.reduce(
      (acc, e) => acc + e.const_b + e.stock_b,
      0,
    );
    const ofertaMedia = empresasActivas.reduce(
      (acc, e) => acc + e.const_m + e.stock_m,
      0,
    );
    const ofertaAlta = empresasActivas.reduce(
      (acc, e) => acc + e.const_a + e.stock_a,
      0,
    );
    const ofertaTotal = ofertaBaja + ofertaMedia + ofertaAlta;

    const [nombreEv, dPa, dIpc, esImpuesto] = this.evento_anunciado;
    let logEvento: string;
    if (esImpuesto) {
      this.impuesto_ricos = true;
      logEvento =
        '🔴 IMPACTO: Impuesto de lujo aprobado. A partir del próximo turno los costes subirán permanentemente: +5% Baja, +7% Media, +10% Alta\n';
    } else {
      if (this.pool_eventos.length > 0) {
        this.pool_eventos.shift();
      }
      this.poder_adquisitivo = Math.max(
        config.PODER_ADQUISITIVO_MIN,
        Math.min(config.PODER_ADQUISITIVO_MAX, this.poder_adquisitivo + dPa),
      );
      this.ipc_actual = Math.max(config.IPC_MINIMO, this.ipc_actual + dIpc);
      const paStr = `${dPa >= 0 ? '+' : ''}${dPa.toFixed(2)}`;
      const ipcStr = `${dIpc >= 0 ? '+' : ''}${dIpc.toFixed(1)}`;
      logEvento = `📢 RESOLUCIÓN EVENTO: ${nombreEv} (Poder Adq: ${paStr} | IPC: ${ipcStr} pts)\n`;
      this.eventos_usados.push([nombreEv, dPa, dIpc]);
    }
    const poderAdquisitivoPostEvento = this.poder_adquisitivo;
    const ipcPostEvento = this.ipc_actual;

    const [cuotaB, cuotaM, cuotaA] = this.calcularCuotasDemanda();
    const demandaB = demandaNeta * cuotaB;
    const demandaM = demandaNeta * cuotaM;
    const demandaA = demandaNeta * cuotaA;

    const ratioGlobal = demandaNeta / Math.max(1.0, ofertaTotal);
    const escasezGlobal =
      ofertaTotal > 0
        ? Math.max(0.5, Math.min(1.45, Math.pow(ratioGlobal, 0.38)))
        : 1.0;
    const factorEscasezSegmento = (demSeg: number, ofertaSeg: number): number => {
      if (ofertaSeg <= 0) return 1.0;
      const ratioSeg = demSeg / Math.max(1.0, ofertaSeg);
      return Math.max(0.65, Math.min(1.3, Math.pow(ratioSeg, 0.3)));
    };

    const multB = Math.min(1.75, escasezGlobal * factorEscasezSegmento(demandaB, ofertaBaja));
    const multM = Math.min(1.75, escasezGlobal * factorEscasezSegmento(demandaM, ofertaMedia));
    const multA = Math.min(1.75, escasezGlobal * factorEscasezSegmento(demandaA, ofertaAlta));

    const atractivoBaja = 1.25 - this.poder_adquisitivo * 0.25;
    const atractivoMedia = 0.65 + this.poder_adquisitivo * 0.35;
    const atractivoAlta = 0.35 + Math.pow(this.poder_adquisitivo, 1.6) * 0.65;

    const precioVentaB = Math.max(
      costesTurno.Baja * 0.4,
      costesTurno.Baja * 1.3 * multB * atractivoBaja,
    );
    const precioVentaM = Math.max(
      costesTurno.Media * 0.4,
      costesTurno.Media * 1.4 * multM * atractivoMedia,
    );
    const precioVentaA = Math.max(
      costesTurno.Alta * 0.4,
      costesTurno.Alta * 1.5 * multA * atractivoAlta,
    );

    // Demanda directa por segmento + sustitución imperfecta hacia gamas adyacentes
    const dirB = Math.min(ofertaBaja, demandaB);
    const dirM = Math.min(ofertaMedia, demandaM);
    const dirA = Math.min(ofertaAlta, demandaA);

    const excB = Math.max(0, demandaB - ofertaBaja);
    const excM = Math.max(0, demandaM - ofertaMedia);
    const excA = Math.max(0, demandaA - ofertaAlta);

    let capRestB = ofertaBaja - dirB;
    let capRestM = ofertaMedia - dirM;
    let capRestA = ofertaAlta - dirA;

    const spillBtoM = Math.min(capRestM, excB * 0.7);
    capRestM -= spillBtoM;
    const spillAtoM = Math.min(capRestM, excA * 0.7);
    capRestM -= spillAtoM;
    const spillMtoB = Math.min(capRestB, excM * 0.45);
    capRestB -= spillMtoB;
    const spillMtoA = Math.min(
      capRestA,
      excM * 0.45 * Math.min(1.0, this.poder_adquisitivo),
    );
    capRestA -= spillMtoA;

    const deseadasB = dirB + spillMtoB;
    const deseadasM = dirM + spillBtoM + spillAtoM;
    const deseadasA = dirA + spillMtoA;

    const totalDeseadas = deseadasB + deseadasM + deseadasA;
    let ventasSegB = 0;
    let ventasSegM = 0;
    let ventasSegA = 0;

    if (totalDeseadas > 0) {
      const ventasObjetivoTotal = Math.min(
        demandaNeta,
        ofertaTotal,
        Math.round(totalDeseadas),
      );
      [ventasSegB, ventasSegM, ventasSegA] = repartirEnterosHamilton(
        ventasObjetivoTotal,
        [deseadasB, deseadasM, deseadasA],
        [ofertaBaja, ofertaMedia, ofertaAlta],
        this.turno_actual,
      );
    }

    const ofertasEmpB = empresasActivas.map((e) => e.const_b + e.stock_b);
    const ofertasEmpM = empresasActivas.map((e) => e.const_m + e.stock_m);
    const ofertasEmpA = empresasActivas.map((e) => e.const_a + e.stock_a);

    // La obra nueva tiene ligera prioridad comercial frente al stock antiguo sin vender
    const pesosEmpB = empresasActivas.map((e) => e.const_b + e.stock_b * 0.8);
    const pesosEmpM = empresasActivas.map((e) => e.const_m + e.stock_m * 0.8);
    const pesosEmpA = empresasActivas.map((e) => e.const_a + e.stock_a * 0.8);

    const repartoB = repartirEnterosHamilton(
      ventasSegB,
      pesosEmpB,
      ofertasEmpB,
      this.turno_actual,
    );
    const repartoM = repartirEnterosHamilton(
      ventasSegM,
      pesosEmpM,
      ofertasEmpM,
      this.turno_actual,
    );
    const repartoA = repartirEnterosHamilton(
      ventasSegA,
      pesosEmpA,
      ofertasEmpA,
      this.turno_actual,
    );

    const ventasTotalesMercado =
      repartoB.reduce((a, b) => a + b, 0) +
      repartoM.reduce((a, b) => a + b, 0) +
      repartoA.reduce((a, b) => a + b, 0);

    const construidasTurnoTotal = empresasActivas.reduce(
      (acc, e) => acc + e.const_b + e.const_m + e.const_a,
      0,
    );

    let log = `--- RESULTADOS AÑO ${this.ano_actual} ---\n${logEvento}`;
    log += `Precios de venta: Baja ${fmtEur(precioVentaB)}€ | Media ${fmtEur(precioVentaM)}€ | Alta ${fmtEur(precioVentaA)}€\n`;
    log += `Mercado: Demanda ${fmtEur(demandaNeta)} | Oferta ${fmtEur(ofertaTotal)} | Ventas totales ${fmtEur(ventasTotalesMercado)}\n`;

    const registrosEmpresas = new Map<string, RegistroEmpresaTurno>();

    empresasActivas.forEach((emp, idx) => {
      const valorStockPrevio =
        emp.stock_b * costesTurno.Baja +
        emp.stock_m * costesTurno.Media +
        emp.stock_a * costesTurno.Alta;

      const ofertaEmpB = ofertasEmpB[idx];
      const ofertaEmpM = ofertasEmpM[idx];
      const ofertaEmpA = ofertasEmpA[idx];

      const constB = emp.const_b;
      const constM = emp.const_m;
      const constA = emp.const_a;

      const vendidasB = repartoB[idx];
      const vendidasM = repartoM[idx];
      const vendidasA = repartoA[idx];
      const totalVendidas = vendidasB + vendidasM + vendidasA;

      emp.stock_b = ofertaEmpB - vendidasB;
      emp.stock_m = ofertaEmpM - vendidasM;
      emp.stock_a = ofertaEmpA - vendidasA;

      const costeMantenimientoStock =
        (emp.stock_b * costesTurno.Baja +
          emp.stock_m * costesTurno.Media +
          emp.stock_a * costesTurno.Alta) *
        config.TASA_MANTENIMIENTO_STOCK;

      const ingresos =
        vendidasB * precioVentaB +
        vendidasM * precioVentaM +
        vendidasA * precioVentaA;
      const totalConstruidasTurno = constB + constM + constA;
      const gastos = this.calcularCosteConstruccion(
        constB,
        constM,
        constA,
        costesTurno,
      );

      const devolucionPrincipal = emp.prestamo_pendiente;
      const interesPagado = emp.interes_acumulado;
      if (devolucionPrincipal > 0 || interesPagado > 0) {
        emp.dinero -= devolucionPrincipal + interesPagado;
        emp.prestamo_pendiente = 0.0;
        emp.interes_acumulado = 0.0;
      }

      const beneficio = ingresos - gastos - interesPagado - costeMantenimientoStock;
      emp.dinero += ingresos - costeMantenimientoStock;
      emp.const_b = 0;
      emp.const_m = 0;
      emp.const_a = 0;

      const baseInversion = gastos > 0 ? gastos : valorStockPrevio;
      const rentabilidad =
        baseInversion > 0 ? (beneficio / baseInversion) * 100 : 0.0;

      emp.historial_rentabilidad.push(rentabilidad);
      emp.historial_dinero.push(emp.dinero);
      emp.historial_inversion.push(gastos);
      emp.historial_beneficio.push(beneficio);
      emp.total_construidas += totalConstruidasTurno;
      emp.total_vendidas += totalVendidas;

      let quebradaEnTurno = false;
      if (emp.dinero < 0) {
        emp.turnos_negativo += 1;
        if (emp.turnos_negativo >= config.TURNOS_NEGATIVO_QUIEBRA) {
          emp.quebrada = true;
          quebradaEnTurno = true;
          log += `💥 ¡LA EMPRESA ${emp.nombre} HA QUEBRADO! Capital negativo continuado durante ${config.TURNOS_NEGATIVO_QUIEBRA} turnos.\n`;
        } else {
          log += `⚠️ ${emp.nombre} tiene capital negativo (${fmtEur(emp.dinero)}€). ¡Peligro de quiebra si continúa el próximo turno!\n`;
        }
      } else {
        emp.turnos_negativo = 0;
      }

      registrosEmpresas.set(emp.nombre, {
        nombre: emp.nombre,
        estaba_quebrada: false,
        quebrada_en_turno: quebradaEnTurno,
        const_b: constB,
        const_m: constM,
        const_a: constA,
        vendidas_b: vendidasB,
        vendidas_m: vendidasM,
        vendidas_a: vendidasA,
        stock_final_b: emp.stock_b,
        stock_final_m: emp.stock_m,
        stock_final_a: emp.stock_a,
        inversion: gastos,
        ingresos,
        mantenimiento_stock: costeMantenimientoStock,
        prestamo_solicitado: devolucionPrincipal,
        interes_pagado: interesPagado,
        beneficio_neto: beneficio,
        capital_final: emp.dinero,
        rentabilidad_pct: rentabilidad,
        turnos_negativo: emp.turnos_negativo,
      });

      const logDeuda =
        devolucionPrincipal > 0
          ? ` | Préstamo devuelto: ${fmtEur(devolucionPrincipal)}€ (Int: ${fmtEur(interesPagado)}€)`
          : '';
      const logMant =
        costeMantenimientoStock > 0
          ? ` | IBI y Mant. Stock: ${fmtEur(costeMantenimientoStock)}€`
          : '';
      if (!emp.quebrada) {
        log += `${emp.nombre}: Vendidas ${totalVendidas} (${vendidasB}B/${vendidasM}M/${vendidasA}A) | Inversión: ${fmtEur(gastos)}€ | Beneficio: ${fmtEur(beneficio)}€${logDeuda}${logMant} | Rentabilidad: ${rentabilidad.toFixed(1)}%\n`;
      }
    });

    const empresasTurnoSnapshot: RegistroEmpresaTurno[] = this.empresas.map(
      (emp) =>
        registrosEmpresas.get(emp.nombre) ?? {
          nombre: emp.nombre,
          estaba_quebrada: true,
          quebrada_en_turno: false,
          const_b: 0,
          const_m: 0,
          const_a: 0,
          vendidas_b: 0,
          vendidas_m: 0,
          vendidas_a: 0,
          stock_final_b: emp.stock_b,
          stock_final_m: emp.stock_m,
          stock_final_a: emp.stock_a,
          inversion: 0,
          ingresos: 0,
          mantenimiento_stock: 0,
          prestamo_solicitado: 0,
          interes_pagado: 0,
          beneficio_neto: 0,
          capital_final: emp.dinero,
          rentabilidad_pct: 0,
          turnos_negativo: emp.turnos_negativo,
        },
    );

    const stockFinalTotal = empresasActivas.reduce(
      (acc, e) => acc + e.stock_b + e.stock_m + e.stock_a,
      0,
    );

    const anioTurno = this.ano_actual;
    const numTurno = this.turno_actual + 1;
    const ventasSegBTotal = repartoB.reduce((a, b) => a + b, 0);
    const ventasSegMTotal = repartoM.reduce((a, b) => a + b, 0);
    const ventasSegATotal = repartoA.reduce((a, b) => a + b, 0);

    const demoMetrics = this.avanzarDemografia(
      ofertaTotal,
      demandaNeta,
      ventasTotalesMercado,
    );
    this.ano_actual += config.PASO_ANIOS;
    this.turno_actual += 1;
    this.avanzarIpc(
      demandaNeta,
      ofertaTotal,
      construidasTurnoTotal,
      stockFinalTotal,
    );

    this.historial_turnos.push({
      turno: numTurno,
      anio: anioTurno,
      evento_nombre: nombreEv,
      evento_es_impuesto: esImpuesto,
      evento_delta_pa: dPa,
      evento_delta_ipc: dIpc,
      impuesto_lujo_activo: impuestoActivoInicio,
      poblacion_inicio: demoMetrics.poblacionInicio,
      poblacion_fin: demoMetrics.poblacionFin,
      nacimientos: demoMetrics.nacimientos,
      muertes_totales: demoMetrics.muertesTotales,
      casas_liberadas: casasLiberadasTurno,
      demanda_insatisfecha_previa: demandaInsatisfechaPrevia,
      demanda_insatisfecha_final: this.demanda_insatisfecha_acumulada,
      demanda_neta: demandaNeta,
      ratio_cobertura_demografica: demoMetrics.ratioCobertura,
      cuota_demanda_b: cuotaB,
      cuota_demanda_m: cuotaM,
      cuota_demanda_a: cuotaA,
      poder_adquisitivo_inicio: poderAdquisitivoInicio,
      poder_adquisitivo_post_evento: poderAdquisitivoPostEvento,
      poder_adquisitivo_fin: this.poder_adquisitivo,
      ipc_inicio: ipcInicio,
      ipc_post_evento: ipcPostEvento,
      ipc_fin: this.ipc_actual,
      ipc_variacion_pct:
        ipcInicio > 0 ? ((this.ipc_actual - ipcInicio) / ipcInicio) * 100 : 0,
      coste_b: costesTurno.Baja,
      coste_m: costesTurno.Media,
      coste_a: costesTurno.Alta,
      precio_venta_b: precioVentaB,
      precio_venta_m: precioVentaM,
      precio_venta_a: precioVentaA,
      oferta_b: ofertaBaja,
      oferta_m: ofertaMedia,
      oferta_a: ofertaAlta,
      oferta_total: ofertaTotal,
      construidas_total: construidasTurnoTotal,
      ventas_b: ventasSegBTotal,
      ventas_m: ventasSegMTotal,
      ventas_a: ventasSegATotal,
      ventas_total: ventasTotalesMercado,
      stock_final_total: stockFinalTotal,
      empresas: empresasTurnoSnapshot,
    });

    this.prepararSiguienteEvento();
    this.historial_log.push(log);
    return log;
  }

  avanzarDemografia(
    ofertaVivienda: number,
    demandaVivienda: number,
    ventasTotales?: number,
  ): {
    poblacionInicio: number;
    poblacionFin: number;
    muertesTotales: number;
    nacimientos: number;
    ratioCobertura: number;
  } {
    const poblacionInicio = Math.trunc(this.cohortes.reduce((a, b) => a + b, 0));
    const m14 = Math.trunc(this.cohortes[14] * 0.1);
    const m15 = Math.trunc(this.cohortes[15] * 0.3);
    const m16 = Math.trunc(this.cohortes[16] * 0.6);
    const m17 = Math.trunc(this.cohortes[17] * 1.0);
    const muertesTotales = m14 + m15 + m16 + m17;

    this.cohortes[14] -= m14;
    this.cohortes[15] -= m15;
    this.cohortes[16] -= m16;
    this.cohortes[17] -= m17;
    for (let i = 17; i > 0; i--) {
      this.cohortes[i] = this.cohortes[i - 1];
    }

    const casasCubiertas =
      ventasTotales === undefined ? ofertaVivienda : ventasTotales;
    const ratioCobertura =
      demandaVivienda <= 0
        ? 1.0
        : Math.max(0.5, Math.min(1.5, casasCubiertas / demandaVivienda));
    this.demanda_insatisfecha_acumulada = Math.max(
      0,
      demandaVivienda - casasCubiertas,
    );

    const mujeresFertiles =
      (this.cohortes[4] +
        this.cohortes[5] +
        this.cohortes[6] +
        this.cohortes[7]) /
      2;
    const nacimientos = Math.trunc(
      mujeresFertiles *
        config.TASA_NATALIDAD_BASE *
        this.poder_adquisitivo *
        ratioCobertura,
    );
    this.cohortes[0] = nacimientos;
    this.poder_adquisitivo = Math.max(
      config.PODER_ADQUISITIVO_MIN,
      Math.min(
        config.PODER_ADQUISITIVO_MAX,
        this.poder_adquisitivo +
          randomUniform(-0.15, 0.15) +
          (ratioCobertura - 1) * 0.1,
      ),
    );
    const poblacionFin = Math.trunc(this.cohortes.reduce((a, b) => a + b, 0));
    return {
      poblacionInicio,
      poblacionFin,
      muertesTotales,
      nacimientos,
      ratioCobertura,
    };
  }

  obtenerRanking(): Constructora[] {
    return [...this.empresas].sort((a, b) => {
      if (a.quebrada !== b.quebrada) return a.quebrada ? 1 : -1;
      return b.dinero - a.dinero;
    });
  }

  generarInformeTexto(): string {
    const media = (vals: number[]): number =>
      vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    const desvTipica = (vals: number[]): number => {
      if (vals.length <= 1) return 0;
      const m = media(vals);
      return Math.sqrt(
        vals.reduce((acc, v) => acc + Math.pow(v - m, 2), 0) / vals.length,
      );
    };
    const csvCell = (val: string | number): string => {
      const s = String(val);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const resumenPiramide = (cohortes: number[]) => {
      const total = Math.max(1, cohortes.reduce((a, b) => a + b, 0));
      const c0_14 = cohortes.slice(0, 3).reduce((a, b) => a + b, 0);
      const c0_19 = cohortes.slice(0, 4).reduce((a, b) => a + b, 0);
      const c20_39 = cohortes.slice(4, 8).reduce((a, b) => a + b, 0);
      const c20_64 = cohortes.slice(4, 13).reduce((a, b) => a + b, 0);
      const c65p = cohortes.slice(13).reduce((a, b) => a + b, 0);
      return {
        total: Math.trunc(cohortes.reduce((a, b) => a + b, 0)),
        pct0_19: (c0_19 / total) * 100,
        pct20_39: (c20_39 / total) * 100,
        pct20_64: (c20_64 / total) * 100,
        pct65p: (c65p / total) * 100,
        indiceEnvejecimiento: c0_14 > 0 ? (c65p / c0_14) * 100 : 0,
      };
    };
    const pct = (num: number, den: number): string =>
      den > 0 ? `${((num / den) * 100).toFixed(1)}%` : '0.0%';

    const sepMayor = '='.repeat(78);
    const sepMenor = '-'.repeat(78);
    const ranking = this.obtenerRanking();
    const turnos = this.historial_turnos;
    const activasCount = this.empresas.filter((e) => !e.quebrada).length;
    const quebradasCount = this.empresas.length - activasCount;
    const turnoImpuesto = turnos.find((t) => t.evento_es_impuesto);
    const pobInicial = resumenPiramide(config.COHORTES_INICIALES);
    const pobFinal = resumenPiramide(this.cohortes);
    const etiquetas = SimuladorInmobiliario.etiquetasCohortes();
    const totalVentasEmpresas = this.empresas.reduce(
      (acc, e) => acc + e.total_vendidas,
      0,
    );
    const totalConstruidasEmpresas = this.empresas.reduce(
      (acc, e) => acc + e.total_construidas,
      0,
    );

    const hhi = this.empresas.reduce((acc, e) => {
      const cuota =
        totalVentasEmpresas > 0 ? (e.total_vendidas / totalVentasEmpresas) * 100 : 0;
      return acc + cuota * cuota;
    }, 0);

    const lineas: string[] = [
      sepMayor,
      ' INFORME COMPLETO DE PARTIDA — SIMULADOR DE MERCADO INMOBILIARIO (4º ESO)',
      sepMayor,
      '',
      '1. METADATOS Y REGLAS DEL SIMULADOR',
      sepMenor,
      `Fecha de exportación:       ${formatDateNow(false)}`,
      `Periodo simulado:           ${config.ANIO_INICIAL} – ${this.ano_actual} (${this.turno_actual} de ${config.MAX_TURNOS} turnos quinquenales)`,
      `Tipo de cierre:             ${activasCount === 0 ? 'Fin anticipado (todas las empresas quebraron)' : this.turno_actual >= config.MAX_TURNOS ? 'Finalización completa' : 'Informe parcial en curso'}`,
      `Empresas participantes:     ${this.empresas.length} (${activasCount} activas, ${quebradasCount} quebradas)`,
      `Capital inicial/empresa:    ${fmtEur(this.presupuesto_inicial, 2)} €`,
      `Impuesto de lujo:           ${this.impuesto_ricos ? `SÍ (aprobado en turno ${turnoImpuesto?.turno ?? config.TURNO_IMPUESTO_LUJO + 1}, año ${turnoImpuesto?.anio ?? config.ANIO_INICIAL + config.TURNO_IMPUESTO_LUJO * config.PASO_ANIOS}; recargos permanentes +5% B / +7% M / +10% A)` : 'No aplicado'}`,
      '',
      'Contexto de reglas (para interpretación del análisis):',
      '- Cada turno equivale a 5 años. Las empresas solo deciden cuántas viviendas nuevas construir (Baja, Media, Alta).',
      `- Costes base iniciales (IPC 100): Baja ${fmtEur(config.COSTES_BASE.Baja)}€, Media ${fmtEur(config.COSTES_BASE.Media)}€, Alta ${fmtEur(config.COSTES_BASE.Alta)}€.`,
      `- Recargo por escala: +${(config.RECARGO_CONSTRUCCION_POR_BLOQUE * 100).toFixed(1)}% por cada bloque de ${config.TAMANO_BLOQUE_CONSTRUCCION} viviendas construidas en el turno.`,
      `- IBI y mantenimiento del stock no vendido: ${(config.TASA_MANTENIMIENTO_STOCK * 100).toFixed(1)}% del valor de coste por turno.`,
      `- Financiación bancaria: interés vinculado al IPC entre ${(config.TASA_INTERES_MIN * 100).toFixed(1)}% y ${(config.TASA_INTERES_MAX * 100).toFixed(1)}% con devolución en el mismo turno; quiebra tras ${config.TURNOS_NEGATIVO_QUIEBRA} turnos seguidos en negativo.`,
      '- Precios y ventas responden a la oferta/demanda global y por gama (Baja/Media/Alta), al poder adquisitivo, con sustitución parcial entre gamas adyacentes y techo de precios.',
      '- La obra nueva tiene ligera prioridad comercial (peso 1.0) frente al stock antiguo sin vender (peso 0.8).',
      '- El IPC reacciona a sobrecalentamiento de la construcción, escasez de vivienda y enfriamiento por exceso de stock.',
      '- Demografía: población en 18 cohortes quinquenales; emancipación en 25–29 años y liberación de viviendas en 70–85+ (factor simétrico 0.8).',
      '',
      '2. CLASIFICACIÓN FINAL DE EMPRESAS',
      sepMenor,
    ];

    ranking.forEach((emp, i) => {
      const histRent = emp.historial_rentabilidad.slice(1);
      const rentMedia = media(histRent);
      const benTotal = emp.historial_beneficio.reduce((a, b) => a + b, 0);
      const roiAcum =
        this.presupuesto_inicial > 0
          ? ((emp.dinero - this.presupuesto_inicial) / this.presupuesto_inicial) * 100
          : 0;
      const cuotaVentas =
        totalVentasEmpresas > 0
          ? (emp.total_vendidas / totalVentasEmpresas) * 100
          : 0;
      const estadoStr = emp.quebrada ? 'QUEBRADA' : 'ACTIVA';
      lineas.push(
        `${i + 1}. ${emp.nombre} [${estadoStr}] | Capital: ${fmtEur(emp.dinero, 2)}€ | ROI acum.: ${fmtSignedEur(roiAcum, 1)}% | Ben. Neto total: ${fmtSignedEur(benTotal, 0)}€ | Rent. media: ${rentMedia.toFixed(1)}% | Cuota ventas: ${cuotaVentas.toFixed(1)}% | Constr./Vend.: ${emp.total_construidas}/${emp.total_vendidas}`,
      );
    });

    lineas.push(
      '',
      '3. RESUMEN MACROECONÓMICO Y ESTADÍSTICAS GLOBALES',
      sepMenor,
      `Población:                  ${fmtEur(pobInicial.total)} -> ${fmtEur(pobFinal.total)} hab. (${fmtSignedEur(((pobFinal.total - pobInicial.total) / Math.max(1, pobInicial.total)) * 100, 1)}%)`,
      `IPC (base 100):             ${config.IPC_INICIAL.toFixed(1)} -> ${this.ipc_actual.toFixed(1)} (${fmtSignedEur(((this.ipc_actual - config.IPC_INICIAL) / config.IPC_INICIAL) * 100, 1)}%)`,
      `Poder Adquisitivo:          ${config.PODER_ADQUISITIVO_INICIAL.toFixed(2)} -> ${this.poder_adquisitivo.toFixed(2)} (rango permitido ${config.PODER_ADQUISITIVO_MIN.toFixed(2)}–${config.PODER_ADQUISITIVO_MAX.toFixed(2)})`,
      `Demanda insatisfecha final: ${fmtEur(this.demanda_insatisfecha_acumulada)} viviendas`,
      `Producción/Ventas globales: ${fmtEur(totalConstruidasEmpresas)} construidas | ${fmtEur(totalVentasEmpresas)} vendidas (${pct(totalVentasEmpresas, totalConstruidasEmpresas)} absorción sobre lo construido)`,
      `Concentración mercado (HHI): ${hhi.toFixed(0)} puntos (${hhi >= 2500 ? 'Alta concentración / oligopolio fuerte' : hhi >= 1500 ? 'Concentración moderada' : 'Mercado competitivo'})`,
    );

    if (ranking.length >= 2) {
      const lider = ranking[0];
      const ultimo = ranking[ranking.length - 1];
      lineas.push(
        `Brecha capital líder–último: ${fmtEur(lider.dinero - ultimo.dinero, 2)} €`,
      );
    }

    if (turnos.length > 0) {
      const demTotal = turnos.reduce((a, t) => a + t.demanda_neta, 0);
      const nacTotal = turnos.reduce((a, t) => a + t.nacimientos, 0);
      const muerTotal = turnos.reduce((a, t) => a + t.muertes_totales, 0);
      const libTotal = turnos.reduce((a, t) => a + t.casas_liberadas, 0);
      const invTotal = turnos.reduce(
        (a, t) => a + t.empresas.reduce((s, e) => s + e.inversion, 0),
        0,
      );
      const ingTotal = turnos.reduce(
        (a, t) => a + t.empresas.reduce((s, e) => s + e.ingresos, 0),
        0,
      );
      const benSectorTotal = turnos.reduce(
        (a, t) => a + t.empresas.reduce((s, e) => s + e.beneficio_neto, 0),
        0,
      );
      const intTotal = turnos.reduce(
        (a, t) => a + t.empresas.reduce((s, e) => s + e.interes_pagado, 0),
        0,
      );
      const prestTotal = turnos.reduce(
        (a, t) => a + t.empresas.reduce((s, e) => s + e.prestamo_solicitado, 0),
        0,
      );
      const mantTotal = turnos.reduce(
        (a, t) => a + t.empresas.reduce((s, e) => s + e.mantenimiento_stock, 0),
        0,
      );
      const stockFinalSector = turnos[turnos.length - 1].stock_final_total;

      const pobSerie = turnos.map((t) => t.poblacion_fin);
      const paSerie = turnos.map((t) => t.poder_adquisitivo_fin);
      const ipcVarSerie = turnos.map((t) => t.ipc_variacion_pct);
      const cobSerie = turnos.map((t) => t.ratio_cobertura_demografica * 100);

      const pobMaxT = turnos.reduce((a, b) => (b.poblacion_fin > a.poblacion_fin ? b : a));
      const pobMinT = turnos.reduce((a, b) => (b.poblacion_fin < a.poblacion_fin ? b : a));
      const paMaxT = turnos.reduce((a, b) => (b.poder_adquisitivo_fin > a.poder_adquisitivo_fin ? b : a));
      const paMinT = turnos.reduce((a, b) => (b.poder_adquisitivo_fin < a.poder_adquisitivo_fin ? b : a));
      const ipcMaxVarT = turnos.reduce((a, b) => (b.ipc_variacion_pct > a.ipc_variacion_pct ? b : a));
      const ipcMinVarT = turnos.reduce((a, b) => (b.ipc_variacion_pct < a.ipc_variacion_pct ? b : a));

      const demPosTurnos = turnos.filter((t) => t.demanda_neta > 0);
      const turnosDemCero = turnos.length - demPosTurnos.length;
      const mayorEscasez = turnos.reduce((a, b) =>
        b.demanda_neta - b.oferta_total > a.demanda_neta - a.oferta_total ? b : a,
      );
      const mayorSobreoferta = turnos.reduce((a, b) =>
        b.oferta_total - b.demanda_neta > a.oferta_total - a.demanda_neta ? b : a,
      );

      lineas.push(
        `Demanda neta acumulada:     ${fmtEur(demTotal)} viviendas (${turnosDemCero} turnos con demanda neta = 0)`,
        `Stock atrapado final:       ${fmtEur(stockFinalSector)} viviendas`,
        `Nacimientos / Muertes tot.: ${fmtEur(nacTotal)} nacimientos | ${fmtEur(muerTotal)} defunciones | ${fmtEur(libTotal)} casas liberadas`,
        `Población pico / valle:     Máx ${fmtEur(pobMaxT.poblacion_fin)} (año ${pobMaxT.anio}) | Mín ${fmtEur(pobMinT.poblacion_fin)} (año ${pobMinT.anio}) | Media ${fmtEur(media(pobSerie))}`,
        `Poder Adquisitivo estad.:   Media ${media(paSerie).toFixed(2)} | Máx ${paMaxT.poder_adquisitivo_fin.toFixed(2)} (año ${paMaxT.anio}) | Mín ${paMinT.poder_adquisitivo_fin.toFixed(2)} (año ${paMinT.anio})`,
        `Variación IPC/quinquenio:   Media ${fmtSignedEur(media(ipcVarSerie), 2)}% | Máx ${fmtSignedEur(ipcMaxVarT.ipc_variacion_pct, 1)}% (año ${ipcMaxVarT.anio}) | Mín ${fmtSignedEur(ipcMinVarT.ipc_variacion_pct, 1)}% (año ${ipcMinVarT.anio})`,
        `Cobertura demográfica med.: ${media(cobSerie).toFixed(1)}%`,
        `Economía total del sector:  Inversión ${fmtEur(invTotal)}€ | Ingresos ${fmtEur(ingTotal)}€ | Beneficio neto ${fmtSignedEur(benSectorTotal)}€`,
        `Costes financieros y stock: Préstamos totales ${fmtEur(prestTotal)}€ | Intereses ${fmtEur(intTotal)}€ | IBI/Mant. ${fmtEur(mantTotal)}€`,
        '',
        '4. ESTADÍSTICAS POR GAMA DE VIVIENDA (ACUMULADO)',
        sepMenor,
      );

      const gamas: Array<{
        nombre: string;
        constr: number;
        vend: number;
        stockFin: number;
        costes: number[];
        precios: number[];
      }> = [
        {
          nombre: 'Baja ',
          constr: turnos.reduce((a, t) => a + t.empresas.reduce((s, e) => s + e.const_b, 0), 0),
          vend: turnos.reduce((a, t) => a + t.ventas_b, 0),
          stockFin: this.empresas.reduce((a, e) => a + e.stock_b, 0),
          costes: turnos.map((t) => t.coste_b),
          precios: turnos.map((t) => t.precio_venta_b),
        },
        {
          nombre: 'Media',
          constr: turnos.reduce((a, t) => a + t.empresas.reduce((s, e) => s + e.const_m, 0), 0),
          vend: turnos.reduce((a, t) => a + t.ventas_m, 0),
          stockFin: this.empresas.reduce((a, e) => a + e.stock_m, 0),
          costes: turnos.map((t) => t.coste_m),
          precios: turnos.map((t) => t.precio_venta_m),
        },
        {
          nombre: 'Alta ',
          constr: turnos.reduce((a, t) => a + t.empresas.reduce((s, e) => s + e.const_a, 0), 0),
          vend: turnos.reduce((a, t) => a + t.ventas_a, 0),
          stockFin: this.empresas.reduce((a, e) => a + e.stock_a, 0),
          costes: turnos.map((t) => t.coste_a),
          precios: turnos.map((t) => t.precio_venta_a),
        },
      ];

      for (const g of gamas) {
        const margenes = g.precios.map((p, idx) =>
          g.costes[idx] > 0 ? ((p - g.costes[idx]) / g.costes[idx]) * 100 : 0,
        );
        const maxMargen = Math.max(...margenes);
        const minMargen = Math.min(...margenes);
        lineas.push(
          `${g.nombre} | Constr.: ${String(g.constr).padStart(5)} (${pct(g.constr, totalConstruidasEmpresas)}) | Vend.: ${String(g.vend).padStart(5)} (abs. ${pct(g.vend, g.constr)}) | Stock fin: ${g.stockFin} | Coste med.: ${fmtEur(media(g.costes))}€ | Precio med.: ${fmtEur(media(g.precios))}€ | Margen med.: ${fmtSignedEur(media(margenes), 1)}% (mín ${fmtSignedEur(minMargen, 1)}%, máx ${fmtSignedEur(maxMargen, 1)}%)`,
        );
      }

      lineas.push(
        '',
        '5. HITOS Y DATOS DESTACABLES',
        sepMenor,
        `Mayor escasez del mercado:  Año ${mayorEscasez.anio} (T${mayorEscasez.turno}) — Demanda ${fmtEur(mayorEscasez.demanda_neta)} vs Oferta ${fmtEur(mayorEscasez.oferta_total)} (déficit ${fmtEur(Math.max(0, mayorEscasez.demanda_neta - mayorEscasez.oferta_total))})`,
        `Mayor sobreoferta/burbuja:  Año ${mayorSobreoferta.anio} (T${mayorSobreoferta.turno}) — Oferta ${fmtEur(mayorSobreoferta.oferta_total)} vs Demanda ${fmtEur(mayorSobreoferta.demanda_neta)} (exceso ${fmtEur(Math.max(0, mayorSobreoferta.oferta_total - mayorSobreoferta.demanda_neta))})`,
      );

      let mejorBenEmp: { nombre: string; anio: number; ben: number } | null = null;
      let peorBenEmp: { nombre: string; anio: number; ben: number } | null = null;
      for (const t of turnos) {
        for (const e of t.empresas) {
          if (e.estaba_quebrada) continue;
          if (!mejorBenEmp || e.beneficio_neto > mejorBenEmp.ben) {
            mejorBenEmp = { nombre: e.nombre, anio: t.anio, ben: e.beneficio_neto };
          }
          if (!peorBenEmp || e.beneficio_neto < peorBenEmp.ben) {
            peorBenEmp = { nombre: e.nombre, anio: t.anio, ben: e.beneficio_neto };
          }
        }
      }
      if (mejorBenEmp && peorBenEmp) {
        lineas.push(
          `Mejor resultado individual: ${mejorBenEmp.nombre} en ${mejorBenEmp.anio} (${fmtSignedEur(mejorBenEmp.ben)}€)`,
          `Peor resultado individual:  ${peorBenEmp.nombre} en ${peorBenEmp.anio} (${fmtSignedEur(peorBenEmp.ben)}€)`,
        );
      }

      const mejorSectorT = turnos.reduce((a, b) =>
        b.empresas.reduce((s, e) => s + e.beneficio_neto, 0) >
        a.empresas.reduce((s, e) => s + e.beneficio_neto, 0)
          ? b
          : a,
      );
      const peorSectorT = turnos.reduce((a, b) =>
        b.empresas.reduce((s, e) => s + e.beneficio_neto, 0) <
        a.empresas.reduce((s, e) => s + e.beneficio_neto, 0)
          ? b
          : a,
      );
      lineas.push(
        `Mejor turno sectorial:      Año ${mejorSectorT.anio} (${fmtSignedEur(mejorSectorT.empresas.reduce((s, e) => s + e.beneficio_neto, 0))}€ | Evento: ${mejorSectorT.evento_nombre})`,
        `Peor turno sectorial:       Año ${peorSectorT.anio} (${fmtSignedEur(peorSectorT.empresas.reduce((s, e) => s + e.beneficio_neto, 0))}€ | Evento: ${peorSectorT.evento_nombre})`,
      );
    }

    lineas.push(
      '',
      '6. EVOLUCIÓN DEMOGRÁFICA COMPARADA (INICIO vs. FINAL)',
      sepMenor,
      `Grupo 0-19 años (jóvenes):        ${pobInicial.pct0_19.toFixed(1)}% -> ${pobFinal.pct0_19.toFixed(1)}%`,
      `Grupo 20-39 años (edad fértil):   ${pobInicial.pct20_39.toFixed(1)}% -> ${pobFinal.pct20_39.toFixed(1)}%`,
      `Grupo 20-64 años (edad laboral):  ${pobInicial.pct20_64.toFixed(1)}% -> ${pobFinal.pct20_64.toFixed(1)}%`,
      `Grupo 65+ años (mayores):         ${pobInicial.pct65p.toFixed(1)}% -> ${pobFinal.pct65p.toFixed(1)}%`,
      `Índice envejecimiento (65+/0-14): ${pobInicial.indiceEnvejecimiento.toFixed(1)} -> ${pobFinal.indiceEnvejecimiento.toFixed(1)}`,
      '',
      'Cohortes (edad | inicial -> final | variación %):',
    );

    etiquetas.forEach((et, idx) => {
      const ini = config.COHORTES_INICIALES[idx];
      const fin = Math.trunc(this.cohortes[idx]);
      const varPct = ini > 0 ? ((fin - ini) / ini) * 100 : 0;
      lineas.push(
        `  ${et.padEnd(6)} | ${String(ini).padStart(5)} -> ${String(fin).padStart(5)} (${fmtSignedEur(varPct, 1)}%)`,
      );
    });

    lineas.push(
      '',
      sepMayor,
      ' 7. DESGLOSE DETALLADO POR EMPRESA',
      sepMayor,
    );

    for (const emp of ranking) {
      const histRent = emp.historial_rentabilidad.slice(1);
      const rentMedia = media(histRent);
      const rentDesv = desvTipica(histRent);
      const stock = emp.stock_b + emp.stock_m + emp.stock_a;
      const empTurnos = turnos
        .map((t) => ({
          t,
          r: t.empresas.find((e) => e.nombre === emp.nombre),
        }))
        .filter((x): x is { t: RegistroTurno; r: RegistroEmpresaTurno } => Boolean(x.r));

      const constBT = empTurnos.reduce((a, x) => a + x.r.const_b, 0);
      const constMT = empTurnos.reduce((a, x) => a + x.r.const_m, 0);
      const constAT = empTurnos.reduce((a, x) => a + x.r.const_a, 0);
      const vendBT = empTurnos.reduce((a, x) => a + x.r.vendidas_b, 0);
      const vendMT = empTurnos.reduce((a, x) => a + x.r.vendidas_m, 0);
      const vendAT = empTurnos.reduce((a, x) => a + x.r.vendidas_a, 0);
      const invTot = emp.historial_inversion.reduce((a, b) => a + b, 0);
      const benTot = emp.historial_beneficio.reduce((a, b) => a + b, 0);
      const ingTot = empTurnos.reduce((a, x) => a + x.r.ingresos, 0);
      const prestTot = empTurnos.reduce((a, x) => a + x.r.prestamo_solicitado, 0);
      const prestVeces = empTurnos.filter((x) => x.r.prestamo_solicitado > 0).length;
      const intTot = empTurnos.reduce((a, x) => a + x.r.interes_pagado, 0);
      const mantTot = empTurnos.reduce((a, x) => a + x.r.mantenimiento_stock, 0);
      const turnoQuiebra = empTurnos.find((x) => x.r.quebrada_en_turno);

      lineas.push(
        `\nEMPRESA: ${emp.nombre}${emp.quebrada ? ` (QUEBRADA${turnoQuiebra ? ` en año ${turnoQuiebra.t.anio}, T${turnoQuiebra.t.turno}` : ''})` : ' (ACTIVA)'}`,
        sepMenor,
        `Capital Inicial / Final:    ${fmtEur(this.presupuesto_inicial, 2)}€ -> ${fmtEur(emp.dinero, 2)}€ (ROI acum.: ${fmtSignedEur(((emp.dinero - this.presupuesto_inicial) / Math.max(1, this.presupuesto_inicial)) * 100, 1)}%)`,
        `Rentabilidad (media / DE):  ${rentMedia.toFixed(2)}% / ±${rentDesv.toFixed(2)}%`,
        `Totales financieros:        Inversión ${fmtEur(invTot)}€ | Ingresos ${fmtEur(ingTot)}€ | Beneficio neto ${fmtSignedEur(benTot)}€`,
        `Deuda y costes de stock:    Préstamos en ${prestVeces} turnos (${fmtEur(prestTot)}€) | Intereses ${fmtEur(intTot)}€ | IBI/Mant. ${fmtEur(mantTot)}€`,
        `Producción total:           ${emp.total_construidas} viv. | Vendidas: ${emp.total_vendidas} viv. (${pct(emp.total_vendidas, emp.total_construidas)} rotación) | Stock final: ${stock} (${emp.stock_b}B/${emp.stock_m}M/${emp.stock_a}A)`,
      );

      if (empTurnos.length > 0) {
        const totCT = constBT + constMT + constAT;
        lineas.push(
          `Mix construcción (B/M/A):   ${constBT} (${pct(constBT, totCT)}) / ${constMT} (${pct(constMT, totCT)}) / ${constAT} (${pct(constAT, totCT)})`,
          `Mix ventas (B/M/A):         ${vendBT} / ${vendMT} / ${vendAT}`,
          '  HISTÓRICO POR QUINQUENIO:',
        );
        for (const { t, r } of empTurnos) {
          if (r.estaba_quebrada) {
            lineas.push(`  T${String(t.turno).padStart(2, '0')} ${t.anio} | QUEBRADA (sin actividad)`);
            continue;
          }
          const flag = r.quebrada_en_turno ? ' [QUIEBRA]' : '';
          lineas.push(
            `  T${String(t.turno).padStart(2, '0')} ${t.anio} | Constr: ${r.const_b}B/${r.const_m}M/${r.const_a}A | Vend: ${r.vendidas_b}B/${r.vendidas_m}M/${r.vendidas_a}A | Stock: ${r.stock_final_b}B/${r.stock_final_m}M/${r.stock_final_a}A | Inv: ${fmtEur(r.inversion)}€ | Ing: ${fmtEur(r.ingresos)}€ | Prést: ${fmtEur(r.prestamo_solicitado)}€ (Int: ${fmtEur(r.interes_pagado)}€) | IBI: ${fmtEur(r.mantenimiento_stock)}€ | Ben: ${fmtSignedEur(r.beneficio_neto)}€ | Cap: ${fmtEur(r.capital_final)}€ | Rent: ${r.rentabilidad_pct.toFixed(1)}%${flag}`,
          );
        }
      } else {
        lineas.push('  HISTÓRICO POR QUINQUENIO (partida antigua sin detalle completo):');
        for (let t = 0; t < emp.historial_inversion.length; t++) {
          const anio = config.ANIO_INICIAL + t * config.PASO_ANIOS;
          const inv = emp.historial_inversion[t];
          const ben = emp.historial_beneficio[t];
          const rent = emp.historial_rentabilidad[t + 1];
          lineas.push(
            `  Año ${anio} | Inversión: ${fmtEur(inv)}€ | Beneficio Neto: ${fmtEur(ben)}€ | Rentabilidad: ${rent.toFixed(1)}%`,
          );
        }
      }
    }

    if (turnos.length > 0) {
      lineas.push(
        '',
        sepMayor,
        ' 8. CRONOLOGÍA COMPLETA DEL MERCADO TURNO A TURNO',
        sepMayor,
      );
      for (const t of turnos) {
        const mB = t.coste_b > 0 ? ((t.precio_venta_b - t.coste_b) / t.coste_b) * 100 : 0;
        const mM = t.coste_m > 0 ? ((t.precio_venta_m - t.coste_m) / t.coste_m) * 100 : 0;
        const mA = t.coste_a > 0 ? ((t.precio_venta_a - t.coste_a) / t.coste_a) * 100 : 0;
        lineas.push(
          `\n[T${String(t.turno).padStart(2, '0')} — AÑO ${t.anio}] Evento: ${t.evento_nombre} (${t.evento_es_impuesto ? 'Impuesto de lujo aprobado' : `ΔPA: ${fmtSignedEur(t.evento_delta_pa, 2)} | ΔIPC: ${fmtSignedEur(t.evento_delta_ipc, 1)} pts`})`,
          `  Macro: PA ${t.poder_adquisitivo_inicio.toFixed(2)} -> ${t.poder_adquisitivo_post_evento.toFixed(2)} (post-ev.) -> ${t.poder_adquisitivo_fin.toFixed(2)} (cierre) | IPC ${t.ipc_inicio.toFixed(1)} -> ${t.ipc_fin.toFixed(1)} (${fmtSignedEur(t.ipc_variacion_pct, 1)}%)`,
          `  Demog: Pob ${fmtEur(t.poblacion_inicio)} -> ${fmtEur(t.poblacion_fin)} (Nac: ${fmtEur(t.nacimientos)}, Muer: ${fmtEur(t.muertes_totales)}, Liberadas: ${fmtEur(t.casas_liberadas)}, Cobertura: ${(t.ratio_cobertura_demografica * 100).toFixed(0)}%)`,
          `  Demanda: Neta ${fmtEur(t.demanda_neta)} (arrastre previo: ${fmtEur(t.demanda_insatisfecha_previa)}, arrastre final: ${fmtEur(t.demanda_insatisfecha_final)}) | Cuotas ideales: ${(t.cuota_demanda_b * 100).toFixed(0)}%B / ${(t.cuota_demanda_m * 100).toFixed(0)}%M / ${(t.cuota_demanda_a * 100).toFixed(0)}%A`,
          `  Precios/Costes: B ${fmtEur(t.precio_venta_b)}€/${fmtEur(t.coste_b)}€ (${fmtSignedEur(mB, 1)}%) | M ${fmtEur(t.precio_venta_m)}€/${fmtEur(t.coste_m)}€ (${fmtSignedEur(mM, 1)}%) | A ${fmtEur(t.precio_venta_a)}€/${fmtEur(t.coste_a)}€ (${fmtSignedEur(mA, 1)}%)`,
          `  Mercado: Constr ${t.construidas_total} | Oferta ${t.oferta_total} (${t.oferta_b}B/${t.oferta_m}M/${t.oferta_a}A) | Ventas ${t.ventas_total} (${t.ventas_b}B/${t.ventas_m}M/${t.ventas_a}A) | Stock fin ${t.stock_final_total}`,
        );
      }

      lineas.push(
        '',
        sepMayor,
        ' 9. DATOS ESTRUCTURADOS (CSV PARA ANÁLISIS ESTADÍSTICO)',
        sepMayor,
        '',
        '--- CSV_MERCADO_TURNOS ---',
        'turno,anio,evento,impuesto_lujo,pob_inicio,pob_fin,nacimientos,muertes,casas_liberadas,demanda_neta,demanda_insatisfecha_fin,cobertura_pct,pa_inicio,pa_post_evento,pa_fin,ipc_inicio,ipc_fin,ipc_var_pct,coste_b,coste_m,coste_a,precio_b,precio_m,precio_a,oferta_b,oferta_m,oferta_a,construidas_total,ventas_b,ventas_m,ventas_a,ventas_total,stock_final_total',
      );
      for (const t of turnos) {
        lineas.push(
          [
            t.turno,
            t.anio,
            csvCell(t.evento_nombre),
            t.impuesto_lujo_activo ? 1 : 0,
            t.poblacion_inicio,
            t.poblacion_fin,
            t.nacimientos,
            t.muertes_totales,
            t.casas_liberadas,
            t.demanda_neta,
            t.demanda_insatisfecha_final,
            (t.ratio_cobertura_demografica * 100).toFixed(1),
            t.poder_adquisitivo_inicio.toFixed(3),
            t.poder_adquisitivo_post_evento.toFixed(3),
            t.poder_adquisitivo_fin.toFixed(3),
            t.ipc_inicio.toFixed(2),
            t.ipc_fin.toFixed(2),
            t.ipc_variacion_pct.toFixed(2),
            t.coste_b.toFixed(0),
            t.coste_m.toFixed(0),
            t.coste_a.toFixed(0),
            t.precio_venta_b.toFixed(0),
            t.precio_venta_m.toFixed(0),
            t.precio_venta_a.toFixed(0),
            t.oferta_b,
            t.oferta_m,
            t.oferta_a,
            t.construidas_total,
            t.ventas_b,
            t.ventas_m,
            t.ventas_a,
            t.ventas_total,
            t.stock_final_total,
          ].join(','),
        );
      }

      lineas.push(
        '',
        '--- CSV_EMPRESAS_TURNOS ---',
        'turno,anio,empresa,estaba_quebrada,quebrada_en_turno,const_b,const_m,const_a,vend_b,vend_m,vend_a,stock_fin_b,stock_fin_m,stock_fin_a,inversion,ingresos,mantenimiento_stock,prestamo,interes,beneficio_neto,capital_final,rentabilidad_pct',
      );
      for (const t of turnos) {
        for (const e of t.empresas) {
          lineas.push(
            [
              t.turno,
              t.anio,
              csvCell(e.nombre),
              e.estaba_quebrada ? 1 : 0,
              e.quebrada_en_turno ? 1 : 0,
              e.const_b,
              e.const_m,
              e.const_a,
              e.vendidas_b,
              e.vendidas_m,
              e.vendidas_a,
              e.stock_final_b,
              e.stock_final_m,
              e.stock_final_a,
              e.inversion.toFixed(2),
              e.ingresos.toFixed(2),
              e.mantenimiento_stock.toFixed(2),
              e.prestamo_solicitado.toFixed(2),
              e.interes_pagado.toFixed(2),
              e.beneficio_neto.toFixed(2),
              e.capital_final.toFixed(2),
              e.rentabilidad_pct.toFixed(2),
            ].join(','),
          );
        }
      }
    } else {
      lineas.push(
        '',
        'NOTA: Esta partida fue cargada desde un guardado anterior sin registro detallado turno a turno.',
        `Eventos registrados (${this.eventos_usados.length}): ${this.eventos_usados.map((e) => `${e[0]} (ΔPA ${e[1]}, ΔIPC ${e[2]})`).join(' | ')}`,
      );
    }

    return `${lineas.join('\n')}\n`;
  }

  toJSON(): PartidaGuardadaJSON {
    return {
      version_esquema: VERSION_ESQUEMA_GUARDADO,
      fecha_guardado: formatDateNow(false),
      presupuesto_inicial: this.presupuesto_inicial,
      ano_actual: this.ano_actual,
      turno_actual: this.turno_actual,
      poder_adquisitivo: this.poder_adquisitivo,
      ipc_actual: this.ipc_actual,
      historial_ipc: [...this.historial_ipc],
      historial_anios: [...this.historial_anios],
      historial_log: [...this.historial_log],
      historial_turnos: this.historial_turnos.map((t) => ({
        ...t,
        empresas: t.empresas.map((e) => ({ ...e })),
      })),
      cohortes: [...this.cohortes],
      costes_base: { ...this.costes_base },
      costes_actuales: { ...this.costes_actuales },
      demanda_insatisfecha_acumulada: this.demanda_insatisfecha_acumulada,
      impuesto_ricos: this.impuesto_ricos,
      pool_eventos: this.pool_eventos.map((e) => [...e] as config.EventoBase),
      eventos_usados: this.eventos_usados.map((e) => [...e] as config.EventoBase),
      evento_anunciado: this.evento_anunciado
        ? ([...this.evento_anunciado] as config.EventoAnunciado)
        : null,
      empresas: this.empresas.map((e) => e.toDict()),
    };
  }

  static fromJSON(raw: unknown): {
    simulador: SimuladorInmobiliario;
    fechaGuardado: string;
  } {
    const requeridas: Array<keyof PartidaGuardadaJSON> = [
      'turno_actual',
      'poder_adquisitivo',
      'ipc_actual',
      'historial_ipc',
      'historial_anios',
      'demanda_insatisfecha_acumulada',
      'impuesto_ricos',
      'pool_eventos',
      'eventos_usados',
      'empresas',
    ];

    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('El archivo de partida no tiene un formato JSON válido.');
    }

    const estado = raw as Record<string, unknown>;
    const faltantes = requeridas.filter((k) => !(k in estado));
    if (faltantes.length > 0) {
      throw new Error(
        `El archivo de partida está incompleto. Faltan campos: ${faltantes.join(', ')}`,
      );
    }

    const data = raw as PartidaGuardadaJSON;
    if (!Array.isArray(data.empresas) || data.empresas.length === 0) {
      throw new Error('El archivo de partida no contiene empresas.');
    }

    const nombres = data.empresas.map((e) => e.nombre);
    const simulador = new SimuladorInmobiliario(nombres);

    simulador.presupuesto_inicial =
      data.presupuesto_inicial ?? simulador.presupuesto_inicial;
    simulador.ano_actual = data.ano_actual ?? config.ANIO_INICIAL;
    simulador.turno_actual = Math.trunc(data.turno_actual);
    simulador.poder_adquisitivo = Number(data.poder_adquisitivo);
    simulador.ipc_actual = Number(data.ipc_actual);
    simulador.historial_ipc = [...data.historial_ipc];
    simulador.historial_anios = [...data.historial_anios];
    simulador.historial_log = [...(data.historial_log ?? [])];
    simulador.historial_turnos = Array.isArray(data.historial_turnos)
      ? data.historial_turnos.map((t) => ({
          ...t,
          empresas: Array.isArray(t.empresas)
            ? t.empresas.map((e) => ({ ...e }))
            : [],
        }))
      : [];
    simulador.cohortes = [...(data.cohortes ?? simulador.cohortes)];
    simulador.costes_base = { ...(data.costes_base ?? simulador.costes_base) };
    simulador.costes_actuales = {
      ...(data.costes_actuales ?? simulador.costes_actuales),
    };
    simulador.demanda_insatisfecha_acumulada = Math.trunc(
      data.demanda_insatisfecha_acumulada,
    );
    simulador.impuesto_ricos = Boolean(data.impuesto_ricos);
    simulador.pool_eventos = data.pool_eventos.map(
      (ev) => [ev[0], Number(ev[1]), Number(ev[2])] as config.EventoBase,
    );
    simulador.eventos_usados = data.eventos_usados.map(
      (ev) => [ev[0], Number(ev[1]), Number(ev[2])] as config.EventoBase,
    );

    simulador.empresas = data.empresas.map((empData) => {
      const emp = new Constructora(empData.nombre, 0, empData.color);
      emp.fromDict(empData);
      return emp;
    });

    if (data.evento_anunciado) {
      const ev = data.evento_anunciado;
      simulador.evento_anunciado = [
        ev[0],
        Number(ev[1]),
        Number(ev[2]),
        Boolean(ev[3]),
      ];
    } else {
      simulador.prepararSiguienteEvento();
    }

    simulador.estimarDemandaYCostes();
    return {
      simulador,
      fechaGuardado: data.fecha_guardado ?? 'Desconocida',
    };
  }

  nombreArchivoGuardado(): string {
    return `partida_guardada_${formatDateNow(true)}.json`;
  }

  static exportNombreInforme(): string {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `Informe_Inmobiliario_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.txt`;
  }

  // Re-export helper for external consumers if needed
  static fmtSigned = fmtSignedEur;
}
