import * as config from './config';

function fmtEur(val: number, decimals = 2): string {
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fmtSigned(val: number, decimals = 2): string {
  const prefix = val >= 0 ? '+' : '';
  return `${prefix}${fmtEur(val, decimals)}`;
}

function fmtInt(val: number): string {
  return Math.trunc(val).toLocaleString('en-US');
}

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export class Alumno {
  nombre: string;
  dinero: number;
  barcos_alquilados = 0;
  uso_rescate_mes = false;
  captura_mes = 0;
  ingresos_mes = 0.0;
  gastos_mes = 0.0;
  sobrecoste_flota_mes = 0.0;
  intereses_mes = 0.0;
  beneficio_mes = 0.0;

  constructor(nombre: string, presupuestoInicial: number) {
    this.nombre = nombre;
    this.dinero = presupuestoInicial;
  }
}

export class SimuladorPesca {
  perfil_nombre: string;
  perfil: config.PerfilConfig;
  num_empresas: number;
  escala: number;

  capacidad_carga: number;
  poblacion_peces: number;
  poblacion_minima: number;
  umbral_peligro: number;
  umbral_colapso_allee: number;
  umbral_sostenible: number;
  capturabilidad_efectiva: number;

  historial_poblacion: number[];
  historial_meses_nombres: string[];

  presupuesto_inicial: number;
  precio_base_barco: number;
  precio_base_pescado: number;
  recargo_barco_extra: number;
  barcos_totales_ref: number;
  captura_total_ref: number;

  barcos_totales_mes_anterior: number;
  captura_total_mes_anterior: number;

  empresas: Alumno[];
  meses: string[];
  tasa_reproduccion: number[];
  demanda_pescado: number[];
  mes_idx = 0;

  constructor(
    nombresEmpresas: string[],
    perfil = config.PERFIL_POR_DEFECTO,
  ) {
    if (!nombresEmpresas.length) {
      throw new Error('Debe haber al menos una empresa participante.');
    }

    const vistos = new Set<string>();
    for (const nombre of nombresEmpresas) {
      const clave = nombre.trim().toLowerCase();
      if (vistos.has(clave)) {
        throw new Error(`Nombre de empresa duplicado: '${nombre}'.`);
      }
      vistos.add(clave);
    }

    if (!(perfil in config.PERFILES_DIFICULTAD)) {
      throw new Error(`Perfil de dificultad no reconocido: '${perfil}'.`);
    }

    this.perfil_nombre = perfil;
    this.perfil = config.PERFILES_DIFICULTAD[perfil];

    this.num_empresas = nombresEmpresas.length;
    this.escala = this.num_empresas / config.EQUIPOS_BASE;

    this.capacidad_carga = config.CAPACIDAD_CARGA * this.escala;
    this.poblacion_peces = Math.min(
      this.capacidad_carga,
      config.POBLACION_PECES_INICIAL * this.escala * this.perfil.mult_poblacion,
    );
    this.poblacion_minima = config.POBLACION_MINIMA * this.escala;
    this.umbral_peligro = config.UMBRAL_PELIGRO_PECES * this.escala;
    this.umbral_colapso_allee = this.umbral_peligro * config.FACTOR_UMBRAL_ALLEE;
    this.umbral_sostenible = config.UMBRAL_SOSTENIBLE_PECES * this.escala;
    this.capturabilidad_efectiva = config.CAPTURABILIDAD / this.escala;

    this.historial_poblacion = [this.poblacion_peces];
    this.historial_meses_nombres = ['Inicio'];

    this.presupuesto_inicial = config.PRESUPUESTO_INICIAL;
    this.precio_base_barco = config.PRECIO_BASE_BARCO;
    this.precio_base_pescado =
      config.PRECIO_BASE_PESCADO * this.perfil.mult_precio_pescado;
    this.recargo_barco_extra =
      config.RECARGO_BARCO_EXTRA * this.perfil.mult_recargo_flota;
    this.barcos_totales_ref = config.BARCOS_REF_POR_EQUIPO * this.num_empresas;
    this.captura_total_ref = config.CAPTURA_REF_POR_EQUIPO * this.num_empresas;

    this.barcos_totales_mes_anterior = this.barcos_totales_ref;
    this.captura_total_mes_anterior = this.captura_total_ref;

    this.empresas = nombresEmpresas.map(
      (n) => new Alumno(n.trim(), this.presupuesto_inicial),
    );

    this.meses = [...config.MESES];
    this.tasa_reproduccion = config.TASAS_REPRODUCCION.map(
      (r) => r * this.perfil.mult_reproduccion,
    );
    this.demanda_pescado = [...config.DEMANDAS_PESCADO];
  }

  calcularPrecioBarco(): number {
    const factorDemanda =
      this.barcos_totales_mes_anterior / this.barcos_totales_ref;
    const precio = this.precio_base_barco * (0.75 + 0.25 * factorDemanda);
    const acotado = Math.min(
      config.PRECIO_MAXIMO_BARCO,
      Math.max(config.PRECIO_MINIMO_BARCO, precio),
    );
    return round2(acotado);
  }

  calcularPrecioPescadoParaCaptura(
    capturaReferencia: number,
    mesIdx = this.mes_idx,
  ): number {
    const capturaEfectiva = Math.max(
      config.RATIO_OFERTA_MIN_CAPTURA * this.captura_total_ref,
      capturaReferencia,
    );
    const ratioOferta = this.captura_total_ref / capturaEfectiva;
    const factorOferta = Math.pow(ratioOferta, config.ELASTICIDAD_PRECIO_OFERTA);
    const precio =
      this.precio_base_pescado *
      this.demanda_pescado[mesIdx] *
      factorOferta;
    const acotado = Math.min(
      config.PRECIO_MAXIMO_PESCADO,
      Math.max(config.PRECIO_MINIMO_PESCADO, precio),
    );
    return round2(acotado);
  }

  calcularPrecioPescado(): number {
    return this.calcularPrecioPescadoParaCaptura(this.captura_total_mes_anterior);
  }

  calcularCosteFlota(
    numBarcos: number,
    precioBarco: number,
    esRescate = false,
  ): [number, number, number] {
    if (numBarcos <= 0) {
      return [0.0, 0.0, config.COSTE_FIJO_AMARRE];
    }
    if (esRescate && numBarcos === 1) {
      return [0.0, 0.0, config.COSTE_FIJO_AMARRE];
    }
    const alquilerBase = numBarcos * precioBarco;
    const barcosExtra = Math.max(0, numBarcos - config.BARCOS_REF_POR_EQUIPO);
    const sobrecosteExtra = round2(
      barcosExtra * precioBarco * this.recargo_barco_extra,
    );
    return [alquilerBase, sobrecosteExtra, config.COSTE_FIJO_OPERATIVO];
  }

  obtenerMaxBarcos(empresa: Alumno, precioBarco: number): [number, boolean] {
    const poderAdquisitivo = empresa.dinero + config.LIMITE_CREDITO;
    let maxB = 0;
    while (true) {
      const siguiente = maxB + 1;
      const [alquiler, sobrecoste] = this.calcularCosteFlota(
        siguiente,
        precioBarco,
        false,
      );
      if (alquiler + sobrecoste <= poderAdquisitivo) {
        maxB = siguiente;
      } else {
        break;
      }
    }
    if (maxB === 0) return [1, true];
    return [maxB, false];
  }

  actualizarEcosistema(capturaTotal: number): [number, number] {
    const r = this.tasa_reproduccion[this.mes_idx];
    const k = this.capacidad_carga;
    const pSuperviviente = Math.max(0.0, this.poblacion_peces - capturaTotal);

    let factorAllee: number;
    if (pSuperviviente >= this.umbral_peligro) {
      factorAllee = 1.0;
    } else {
      const rango = Math.max(1.0, this.umbral_peligro - this.umbral_colapso_allee);
      factorAllee = (pSuperviviente - this.umbral_colapso_allee) / rango;
      factorAllee = Math.max(config.TASA_DECLIVE_ALLEE_MAX, factorAllee);
    }

    const crecimientoBase = r * pSuperviviente * (1.0 - pSuperviviente / k);
    const crecimiento = crecimientoBase * factorAllee;
    const nuevaPoblacion = pSuperviviente + crecimiento;

    this.poblacion_peces = Math.min(k, Math.max(this.poblacion_minima, nuevaPoblacion));

    this.historial_poblacion.push(this.poblacion_peces);
    this.historial_meses_nombres.push(this.meses[this.mes_idx].slice(0, 3));

    return [crecimiento, factorAllee];
  }

  obtenerHistorialVisible(): { meses: string[]; historial: number[] } {
    if (this.mes_idx < this.meses.length) {
      return {
        meses: this.historial_meses_nombres.slice(0, -1),
        historial: this.historial_poblacion.slice(0, -1),
      };
    }
    return {
      meses: [...this.historial_meses_nombres],
      historial: [...this.historial_poblacion],
    };
  }

  resolverMes(decisionesBarcos: Record<string, number>): string {
    const precioBarco = this.calcularPrecioBarco();
    const precioPescadoEstimado = this.calcularPrecioPescado();
    const nombreMes = this.meses[this.mes_idx];
    const poblacionInicialMes = this.poblacion_peces;

    let log = `\n${'='.repeat(15)} RESULTADOS: ${nombreMes.toUpperCase()} ${'='.repeat(15)}\n`;
    log += `Población ANTES de pescar: ${fmtInt(poblacionInicialMes)} peces.\n`;

    const barcosTotales = Object.values(decisionesBarcos).reduce((a, b) => a + b, 0);
    let capturaTotal = 0;

    if (barcosTotales > 0) {
      const fraccionCapturada =
        1.0 - Math.exp(-this.capturabilidad_efectiva * barcosTotales);
      const capturaTeoricaTotal = poblacionInicialMes * fraccionCapturada;

      for (const emp of this.empresas) {
        emp.barcos_alquilados = decisionesBarcos[emp.nombre];
        const proporcion = emp.barcos_alquilados / barcosTotales;
        emp.captura_mes = Math.trunc(capturaTeoricaTotal * proporcion);
        capturaTotal += emp.captura_mes;
      }
    } else {
      for (const emp of this.empresas) {
        emp.barcos_alquilados = 0;
        emp.captura_mes = 0;
      }
    }

    const precioPescadoReal = this.calcularPrecioPescadoParaCaptura(capturaTotal);

    log +=
      `Total Barcos: ${barcosTotales} | Captura Total: ${fmtInt(capturaTotal)} peces\n` +
      `Precio Pescado Real: ${fmtEur(precioPescadoReal)} €/ud (estimado previo: ${fmtEur(precioPescadoEstimado)} €/ud)\n\n`;

    for (const emp of this.empresas) {
      const [, esRescate] = this.obtenerMaxBarcos(emp, precioBarco);
      const usoRescate = esRescate && emp.barcos_alquilados === 1;
      emp.uso_rescate_mes = usoRescate;

      const [alquiler, sobrecoste, gastoFijo] = this.calcularCosteFlota(
        emp.barcos_alquilados,
        precioBarco,
        usoRescate,
      );

      const ingresosBrutos = emp.captura_mes * precioPescadoReal;
      const ingresos = usoRescate
        ? round2(ingresosBrutos * (1.0 - config.COMISION_BARCO_RESCATE))
        : round2(ingresosBrutos);

      const saldoTrasAlquiler = emp.dinero - alquiler - sobrecoste - gastoFijo;
      const deudaFinanciada = Math.max(0.0, -saldoTrasAlquiler);
      const intereses = round2(deudaFinanciada * config.TASA_INTERES_CREDITO);

      const gastosTotales = alquiler + sobrecoste + gastoFijo + intereses;
      const beneficio = ingresos - gastosTotales;

      emp.ingresos_mes = ingresos;
      emp.sobrecoste_flota_mes = sobrecoste;
      emp.gastos_mes = gastosTotales;
      emp.intereses_mes = intereses;
      emp.beneficio_mes = beneficio;
      emp.dinero += beneficio;

      const etiquetas: string[] = [];
      if (usoRescate) etiquetas.push('barco rescate -50% ing.');
      if (sobrecoste > 0) etiquetas.push(`sobrecoste flota: ${fmtEur(sobrecoste)}€`);
      if (intereses > 0) etiquetas.push(`int.: ${fmtEur(intereses)}€`);
      const nota = etiquetas.length ? ` (${etiquetas.join(', ')})` : '';

      log += `${emp.nombre}: ${emp.barcos_alquilados} barcos -> ${fmtInt(emp.captura_mes)} peces.\n`;
      log += `   Gastos: ${fmtEur(gastosTotales)}€${nota} | Ingresos: ${fmtEur(ingresos)}€ | Beneficio: ${fmtSigned(beneficio)}€\n`;
    }

    const [crecimiento, factorAllee] = this.actualizarEcosistema(capturaTotal);
    const balanceBio = crecimiento - capturaTotal;

    log += `\nBalance biológico: Crecimiento natural ${crecimiento >= 0 ? '+' : ''}${Math.round(crecimiento).toLocaleString('en-US')} peces | Variación neta ${balanceBio >= 0 ? '+' : ''}${Math.round(balanceBio).toLocaleString('en-US')} peces.\n`;

    if (factorAllee < 1.0) {
      if (factorAllee < 0) {
        log +=
          'ALERTA ECOLÓGICA (Efecto Allee): Stock en colapso crítico; la población decrece de forma natural.\n';
      } else {
        log += `AVISO ECOLÓGICO (Efecto Allee): Stock en zona de peligro; reproducción reducida al ${(factorAllee * 100).toFixed(0)}%.\n`;
      }
    }

    this.barcos_totales_mes_anterior = barcosTotales;
    this.captura_total_mes_anterior = capturaTotal;
    this.mes_idx += 1;
    return log;
  }

  obtenerRanking(): Alumno[] {
    return [...this.empresas].sort((a, b) => b.dinero - a.dinero);
  }
}
