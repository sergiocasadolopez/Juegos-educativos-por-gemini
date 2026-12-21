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

  avanzarIpc(): void {
    const variacion = randomUniform(
      config.IPC_VARIACION_MIN,
      config.IPC_VARIACION_MAX,
    );
    this.ipc_actual = Math.max(config.IPC_MINIMO, this.ipc_actual * (1 + variacion));
    this.historial_anios.push(this.ano_actual);
    this.historial_ipc.push(this.ipc_actual);
  }

  estimarDemandaYCostes(): [number, number] {
    const jovenesEmancipables = (this.cohortes[5] * 0.8) / 2;
    const muertesEstimadas =
      this.cohortes[14] * 0.1 +
      this.cohortes[15] * 0.3 +
      this.cohortes[16] * 0.6 +
      this.cohortes[17] * 1.0;
    const casasLiberadas = muertesEstimadas / 2;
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
    const [demandaNeta] = this.estimarDemandaYCostes();
    const costesTurno = { ...this.costes_actuales };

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

    const ratioMercado = demandaNeta / Math.max(1.0, ofertaTotal);
    const factorEscasez = ofertaTotal > 0 ? Math.pow(ratioMercado, 0.4) : 1.0;
    const atractivoBaja = 1.3 - this.poder_adquisitivo * 0.3;
    const atractivoMedia = 0.5 + this.poder_adquisitivo * 0.5;
    const atractivoAlta = Math.pow(this.poder_adquisitivo, 2);

    const precioVentaB = Math.max(
      costesTurno.Baja * 0.4,
      costesTurno.Baja * 1.3 * factorEscasez * atractivoBaja,
    );
    const precioVentaM = Math.max(
      costesTurno.Media * 0.4,
      costesTurno.Media * 1.4 * factorEscasez * atractivoMedia,
    );
    const precioVentaA = Math.max(
      costesTurno.Alta * 0.4,
      costesTurno.Alta * 1.5 * factorEscasez * atractivoAlta,
    );

    const ratioVentasBase = Math.min(1.0, demandaNeta / Math.max(1.0, ofertaTotal));
    const modBaja = Math.min(1.3, 1.0 / Math.max(0.4, this.poder_adquisitivo));
    const modMedia = Math.min(1.0, this.poder_adquisitivo * 1.1);
    const modAlta = Math.max(0.05, Math.min(1.0, Math.pow(this.poder_adquisitivo, 2.5)));

    const deseadasB = ofertaBaja * Math.min(1.0, ratioVentasBase * modBaja);
    const deseadasM = ofertaMedia * Math.min(1.0, ratioVentasBase * modMedia);
    const deseadasA = ofertaAlta * Math.min(1.0, ratioVentasBase * modAlta);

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

    const repartoB = repartirEnterosHamilton(
      ventasSegB,
      ofertasEmpB,
      ofertasEmpB,
      this.turno_actual,
    );
    const repartoM = repartirEnterosHamilton(
      ventasSegM,
      ofertasEmpM,
      ofertasEmpM,
      this.turno_actual,
    );
    const repartoA = repartirEnterosHamilton(
      ventasSegA,
      ofertasEmpA,
      ofertasEmpA,
      this.turno_actual,
    );

    const ventasTotalesMercado =
      repartoB.reduce((a, b) => a + b, 0) +
      repartoM.reduce((a, b) => a + b, 0) +
      repartoA.reduce((a, b) => a + b, 0);

    let log = `--- RESULTADOS AÑO ${this.ano_actual} ---\n${logEvento}`;
    log += `Precios de venta: Baja ${fmtEur(precioVentaB)}€ | Media ${fmtEur(precioVentaM)}€ | Alta ${fmtEur(precioVentaA)}€\n`;
    log += `Mercado: Demanda ${fmtEur(demandaNeta)} | Oferta ${fmtEur(ofertaTotal)} | Ventas totales ${fmtEur(ventasTotalesMercado)}\n`;

    empresasActivas.forEach((emp, idx) => {
      const valorStockPrevio =
        emp.stock_b * costesTurno.Baja +
        emp.stock_m * costesTurno.Media +
        emp.stock_a * costesTurno.Alta;

      const ofertaEmpB = ofertasEmpB[idx];
      const ofertaEmpM = ofertasEmpM[idx];
      const ofertaEmpA = ofertasEmpA[idx];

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
      const totalConstruidasTurno = emp.const_b + emp.const_m + emp.const_a;
      const gastos = this.calcularCosteConstruccion(
        emp.const_b,
        emp.const_m,
        emp.const_a,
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

      if (emp.dinero < 0) {
        emp.turnos_negativo += 1;
        if (emp.turnos_negativo >= config.TURNOS_NEGATIVO_QUIEBRA) {
          emp.quebrada = true;
          log += `💥 ¡LA EMPRESA ${emp.nombre} HA QUEBRADO! Capital negativo continuado durante ${config.TURNOS_NEGATIVO_QUIEBRA} turnos.\n`;
        } else {
          log += `⚠️ ${emp.nombre} tiene capital negativo (${fmtEur(emp.dinero)}€). ¡Peligro de quiebra si continúa el próximo turno!\n`;
        }
      } else {
        emp.turnos_negativo = 0;
      }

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

    this.avanzarDemografia(ofertaTotal, demandaNeta, ventasTotalesMercado);
    this.ano_actual += config.PASO_ANIOS;
    this.turno_actual += 1;
    this.avanzarIpc();
    this.prepararSiguienteEvento();
    this.historial_log.push(log);
    return log;
  }

  avanzarDemografia(
    ofertaVivienda: number,
    demandaVivienda: number,
    ventasTotales?: number,
  ): void {
    this.cohortes[14] -= Math.trunc(this.cohortes[14] * 0.1);
    this.cohortes[15] -= Math.trunc(this.cohortes[15] * 0.3);
    this.cohortes[16] -= Math.trunc(this.cohortes[16] * 0.6);
    this.cohortes[17] -= Math.trunc(this.cohortes[17] * 1.0);
    for (let i = 17; i > 0; i--) {
      this.cohortes[i] = this.cohortes[i - 1];
    }

    const casasCubiertas =
      ventasTotales === undefined ? ofertaVivienda : ventasTotales;
    const ratioCobertura = Math.max(
      0.5,
      Math.min(1.5, casasCubiertas / Math.max(1.0, demandaVivienda)),
    );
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
    this.cohortes[0] = Math.trunc(
      mujeresFertiles *
        config.TASA_NATALIDAD_BASE *
        this.poder_adquisitivo *
        ratioCobertura,
    );
    this.poder_adquisitivo = Math.max(
      config.PODER_ADQUISITIVO_MIN,
      Math.min(
        config.PODER_ADQUISITIVO_MAX,
        this.poder_adquisitivo +
          randomUniform(-0.15, 0.15) +
          (ratioCobertura - 1) * 0.1,
      ),
    );
  }

  obtenerRanking(): Constructora[] {
    return [...this.empresas].sort((a, b) => {
      if (a.quebrada !== b.quebrada) return a.quebrada ? 1 : -1;
      return b.dinero - a.dinero;
    });
  }

  generarInformeTexto(): string {
    const lineas: string[] = [
      '='.repeat(60),
      ' INFORME ACADÉMICO: SIMULADOR MACROECONÓMICO INMOBILIARIO',
      '='.repeat(60),
      '',
      '--- RANKING FINAL DE EMPRESAS ---',
    ];

    const ranking = this.obtenerRanking();
    ranking.forEach((emp, i) => {
      const estadoStr = emp.quebrada ? ' (QUEBRADA)' : '';
      lineas.push(
        `${i + 1}. ${emp.nombre}${estadoStr} -> Capital Final: ${fmtEur(emp.dinero, 2)} €`,
      );
    });

    lineas.push(
      '',
      '='.repeat(60),
      ' DESGLOSE DETALLADO POR EMPRESA',
      '='.repeat(60),
    );

    for (const emp of ranking) {
      const histRent = emp.historial_rentabilidad.slice(1);
      const rentMedia =
        histRent.reduce((a, b) => a + b, 0) / Math.max(1, histRent.length);
      const stock = emp.stock_b + emp.stock_m + emp.stock_a;

      lineas.push(
        `\nEMPRESA: ${emp.nombre}${emp.quebrada ? ' (QUEBRADA)' : ''}`,
        '-'.repeat(40),
        `Capital Inicial:      ${fmtEur(this.presupuesto_inicial, 2)} €`,
        `Capital Final:        ${fmtEur(emp.dinero, 2)} €`,
        `Rentabilidad Promedio: ${rentMedia.toFixed(2)} %`,
        `Viviendas Construidas: ${emp.total_construidas}`,
        `Viviendas Vendidas:    ${emp.total_vendidas}`,
        `Stock Atrapado (Pérdidas de IBI y Mantenimiento): ${stock} viviendas`,
        '',
        '  HISTÓRICO POR QUINQUENIO:',
      );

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
