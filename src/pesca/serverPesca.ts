import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import * as config from './config.ts';
import {
  computeSustainabilityMetrics,
  computeTeamFeedback,
  fmtEurPesca,
  generatePescaCsv,
  generatePescaReport,
  getEcosystemStatus,
  parseAndValidatePescaSave,
  PESCA_DEFAULT_TIMER_SEC,
  PESCA_TEAM_COLORS,
  serializePescaSave,
  validateBoatDecision,
} from './pescaLogic.ts';
import type {
  PescaClientToServerMessage,
  PescaEcosystemDTO,
  PescaLastMonthSummaryDTO,
  PescaLastMonthTeamDTO,
  PescaMonthHistoryRecord,
  PescaMonthTeamRecord,
  PescaResolvingReason,
  PescaRoomPhase,
  PescaRoomStateDTO,
  PescaServerToClientMessage,
  PescaTeamPublicDTO,
  PescaTimerDTO,
} from './protocol.ts';
import { SimuladorPesca } from './simulador.ts';

const MAX_PESCA_ROOMS = 25;
const MAX_TEAMS_PER_ROOM = 20;
const RESOLVING_TIMEOUT_DELAY_MS = 2800;
const RESOLVING_ALL_SUBMITTED_DELAY_MS = 1800;
const ROOM_IDLE_TTL_MS = 1000 * 60 * 60 * 4;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const COOKIE_PESCA_HOST = 'je_pesca_host_session';
const COOKIE_PESCA_CLIENT = 'je_pesca_client_session';

interface LobbyTeam {
  id: string;
  nombre: string;
  color: string;
  token: string;
  socket: WebSocket | null;
  draftBoats: number;
  submitted: boolean;
  restoredUnclaimed: boolean;
  totalCaptura: number;
  totalBarcos: number;
  historialDinero: number[];
  lastMonth: PescaLastMonthTeamDTO | null;
}

interface PescaRoom {
  code: string;
  hostToken: string;
  hostSocket: WebSocket | null;
  phase: PescaRoomPhase;
  resolvingReason: PescaResolvingReason;
  perfil: string;
  teams: LobbyTeam[];
  simulador: SimuladorPesca | null;
  durationSec: number;
  remainingSec: number;
  paused: boolean;
  locked: boolean;
  autoAdvance: boolean;
  autoResolveAllSubmitted: boolean;
  pauseAfterMonth: boolean;
  resolvingTimeout: NodeJS.Timeout | null;
  lastActivity: number;
  lastMonthSummary: PescaLastMonthSummaryDTO | null;
  monthHistory: PescaMonthHistoryRecord[];
  historyLogs: string[];
}

interface SocketMeta {
  role: 'host' | 'client' | null;
  roomCode: string | null;
  teamId?: string;
  cookies: Record<string, string>;
}

const rooms = new Map<string, PescaRoom>();
const socketMeta = new WeakMap<WebSocket, SocketMeta>();

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(4);
    for (let i = 0; i < 4; i++) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function generateToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function sanitizeTeamName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, 32);
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function parseSessionCookie(
  raw: string | undefined,
): { roomCode: string; token: string } | null {
  if (!raw) return null;
  const dot = raw.indexOf('.');
  if (dot <= 0) return null;
  const roomCode = normalizeRoomCode(raw.slice(0, dot));
  const token = raw.slice(dot + 1);
  if (!roomCode || token.length < 16 || token.length > 128) return null;
  return { roomCode, token };
}

function isSecureRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] ?? '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return req.secure || proto === 'https';
}

function setSessionCookie(
  req: Request,
  res: Response,
  name: string,
  value: string,
): void {
  const secure = isSecureRequest(req);
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${60 * 60 * 6}`,
  ];
  if (secure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response, name: string): void {
  const secure = isSecureRequest(req);
  const parts = [`${name}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (secure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function sendJson(ws: WebSocket | null, payload: PescaServerToClientMessage): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function broadcast(room: PescaRoom, payload: PescaServerToClientMessage): void {
  sendJson(room.hostSocket, payload);
  for (const t of room.teams) {
    sendJson(t.socket, payload);
  }
}

function buildTimerDTO(room: PescaRoom): PescaTimerDTO {
  return {
    durationSec: room.durationSec,
    remainingSec: room.remainingSec,
    paused: room.paused,
    locked: room.locked,
    autoAdvance: room.autoAdvance,
    autoResolveAllSubmitted: room.autoResolveAllSubmitted,
    pauseAfterMonth: room.pauseAfterMonth,
  };
}

function buildEcosystemDTO(room: PescaRoom): PescaEcosystemDTO | null {
  const sim = room.simulador;
  if (!sim) return null;
  const finished = sim.mes_idx >= sim.meses.length;
  const visible = sim.obtenerHistorialVisible();
  const statusFinal = finished
    ? getEcosystemStatus(
        sim.poblacion_peces,
        sim.umbral_peligro,
        sim.umbral_sostenible,
      )
    : null;

  return {
    perfil_nombre: sim.perfil_nombre,
    mes_idx: sim.mes_idx,
    total_meses: sim.meses.length,
    mes_actual: finished ? '' : sim.meses[sim.mes_idx],
    precio_barco: finished ? 0 : sim.calcularPrecioBarco(),
    precio_pescado_est: finished ? 0 : sim.calcularPrecioPescado(),
    demanda_idx: finished ? 1 : sim.demanda_pescado[sim.mes_idx],
    recargo_barco_extra: sim.recargo_barco_extra,
    capacidad_carga: sim.capacidad_carga,
    umbral_sostenible: sim.umbral_sostenible,
    umbral_peligro: sim.umbral_peligro,
    umbral_colapso_allee: sim.umbral_colapso_allee,
    historial_meses: visible.meses,
    historial_poblacion: visible.historial.map((v) => Math.round(v)),
    poblacion_final: finished ? sim.poblacion_peces : null,
    estado_ecosistema_final: statusFinal,
  };
}

function buildTeamPublicDTOs(room: PescaRoom): PescaTeamPublicDTO[] {
  const sim = room.simulador;
  const finished = sim ? sim.mes_idx >= sim.meses.length : false;
  const precioBarco = sim && !finished ? sim.calcularPrecioBarco() : 0;

  return room.teams.map((t) => {
    const emp = sim?.empresas.find((e) => e.nombre === t.nombre);
    let maxBarcos = 0;
    let esRescate = false;
    if (sim && emp && !finished) {
      [maxBarcos, esRescate] = sim.obtenerMaxBarcos(emp, precioBarco);
    }
    const dinero = emp?.dinero ?? config.PRESUPUESTO_INICIAL;

    return {
      id: t.id,
      nombre: t.nombre,
      color: t.color,
      connected: Boolean(t.socket && t.socket.readyState === WebSocket.OPEN),
      submitted: t.submitted,
      restored_unclaimed: t.restoredUnclaimed,
      dinero,
      max_barcos: maxBarcos,
      es_rescate: esRescate,
      total_captura: t.totalCaptura,
      total_barcos: t.totalBarcos,
      historial_dinero: [...t.historialDinero],
      last_month: t.lastMonth ?? undefined,
      sostenibilidad: computeSustainabilityMetrics(
        t.nombre,
        dinero,
        room.monthHistory,
      ),
    };
  });
}

function buildRoomStateDTO(room: PescaRoom): PescaRoomStateDTO {
  const teams = buildTeamPublicDTOs(room);
  const ranking = [...teams].sort((a, b) => b.dinero - a.dinero);

  return {
    roomCode: room.code,
    phase: room.phase,
    resolvingReason: room.resolvingReason,
    perfil: room.perfil,
    timer: buildTimerDTO(room),
    ecosystem: buildEcosystemDTO(room),
    teams,
    lastMonth: room.lastMonthSummary,
    monthHistory: room.monthHistory,
    ranking,
  };
}

function broadcastState(room: PescaRoom): void {
  room.lastActivity = Date.now();
  broadcast(room, {
    type: 'room:state',
    state: buildRoomStateDTO(room),
  });
}

function resolveMonth(room: PescaRoom): void {
  if (room.resolvingTimeout) {
    clearTimeout(room.resolvingTimeout);
    room.resolvingTimeout = null;
  }
  const sim = room.simulador;
  if (
    !sim ||
    room.phase === 'lobby' ||
    room.phase === 'debrief' ||
    room.phase === 'finished'
  ) {
    return;
  }
  if (sim.mes_idx >= sim.meses.length) return;

  const prevMesIdx = sim.mes_idx;
  const mesNombre = sim.meses[prevMesIdx];
  const precioBarco = sim.calcularPrecioBarco();
  const precioPescadoEstimado = sim.calcularPrecioPescado();
  const poblacionAntes = sim.poblacion_peces;

  const decisiones: Record<string, number> = {};
  for (const t of room.teams) {
    const emp = sim.empresas.find((e) => e.nombre === t.nombre);
    if (!emp) continue;
    const validation = validateBoatDecision(sim, emp, t.draftBoats);
    decisiones[t.nombre] = validation.ok ? t.draftBoats : 0;
  }

  const logBase = sim.resolverMes(decisiones);
  const barcosTotales = sim.barcos_totales_mes_anterior;
  const capturaTotal = sim.captura_total_mes_anterior;
  const precioPescadoReal = sim.calcularPrecioPescadoParaCaptura(
    capturaTotal,
    prevMesIdx,
  );
  const poblacionDespues = sim.poblacion_peces;
  const pSuperviviente = Math.max(0, poblacionAntes - capturaTotal);
  const crecimientoNatural = poblacionDespues - pSuperviviente;
  const balanceBiologico = crecimientoNatural - capturaTotal;

  let factorAllee = 1.0;
  if (pSuperviviente < sim.umbral_peligro) {
    const rango = Math.max(1.0, sim.umbral_peligro - sim.umbral_colapso_allee);
    factorAllee = Math.max(
      config.TASA_DECLIVE_ALLEE_MAX,
      (pSuperviviente - sim.umbral_colapso_allee) / rango,
    );
  }
  const alertaEcologica: 'none' | 'aviso' | 'critica' =
    factorAllee < 0 ? 'critica' : factorAllee < 1 ? 'aviso' : 'none';

  const ranking = sim.obtenerRanking();
  let logRanking = 'RANKING ACTUAL\n';
  ranking.forEach((emp, i) => {
    logRanking += `${i + 1}. ${emp.nombre}: ${fmtEurPesca(emp.dinero)} €\n`;
  });
  const fullLog = `${logBase}\n${logRanking}`;
  room.historyLogs.push(fullLog);

  const equiposHistory: PescaMonthTeamRecord[] = [];

  for (const t of room.teams) {
    const emp = sim.empresas.find((e) => e.nombre === t.nombre);
    if (!emp) continue;
    t.totalCaptura += emp.captura_mes;
    t.totalBarcos += emp.barcos_alquilados;
    t.historialDinero.push(emp.dinero);
    t.lastMonth = {
      barcos_alquilados: emp.barcos_alquilados,
      captura_mes: emp.captura_mes,
      ingresos_mes: emp.ingresos_mes,
      gastos_mes: emp.gastos_mes,
      sobrecoste_flota_mes: emp.sobrecoste_flota_mes,
      intereses_mes: emp.intereses_mes,
      beneficio_mes: emp.beneficio_mes,
      uso_rescate_mes: emp.uso_rescate_mes,
      feedback_line: computeTeamFeedback(emp, alertaEcologica),
    };
    equiposHistory.push({
      teamId: t.id,
      nombre: t.nombre,
      color: t.color,
      barcos: emp.barcos_alquilados,
      captura: emp.captura_mes,
      ingresos: emp.ingresos_mes,
      gastos: emp.gastos_mes,
      sobrecoste: emp.sobrecoste_flota_mes,
      intereses: emp.intereses_mes,
      beneficio: emp.beneficio_mes,
      dinero_tras: emp.dinero,
      uso_rescate: emp.uso_rescate_mes,
      share_captura_pct:
        capturaTotal > 0
          ? Math.round((emp.captura_mes / capturaTotal) * 1000) / 10
          : 0,
      presion_flota_ratio:
        Math.round((emp.barcos_alquilados / config.BARCOS_REF_POR_EQUIPO) * 100) /
        100,
    });
    t.draftBoats = 0;
    t.submitted = false;
  }

  const historyRecord: PescaMonthHistoryRecord = {
    mes_idx: prevMesIdx,
    mes_nombre: mesNombre,
    barcos_totales: barcosTotales,
    captura_total: capturaTotal,
    precio_barco: precioBarco,
    precio_pescado_estimado: precioPescadoEstimado,
    precio_pescado_real: precioPescadoReal,
    poblacion_antes: poblacionAntes,
    poblacion_despues: poblacionDespues,
    crecimiento_natural: crecimientoNatural,
    balance_biologico: balanceBiologico,
    factor_allee: factorAllee,
    alerta_ecologica: alertaEcologica,
    sostenible_mes: balanceBiologico >= 0,
    equipos: equiposHistory,
  };
  room.monthHistory.push(historyRecord);

  room.lastMonthSummary = {
    mes_idx: prevMesIdx,
    mes_nombre: mesNombre,
    barcos_totales: barcosTotales,
    captura_total: capturaTotal,
    precio_barco: precioBarco,
    precio_pescado_estimado: precioPescadoEstimado,
    precio_pescado_real: precioPescadoReal,
    poblacion_antes: poblacionAntes,
    crecimiento_natural: crecimientoNatural,
    balance_biologico: balanceBiologico,
    factor_allee: factorAllee,
    alerta_ecologica: alertaEcologica,
    log_text: fullLog,
  };

  room.resolvingReason = null;
  if (sim.mes_idx >= sim.meses.length) {
    room.phase = 'finished';
    room.paused = true;
    room.locked = true;
    room.remainingSec = 0;
  } else if (room.pauseAfterMonth) {
    room.phase = 'debrief';
    room.paused = true;
    room.locked = true;
    room.remainingSec = room.durationSec;
  } else {
    room.phase = 'playing';
    room.remainingSec = room.durationSec;
    room.paused = false;
    room.locked = false;
  }

  broadcastState(room);
}

function triggerTurnLockAndMaybeAdvance(
  room: PescaRoom,
  reason: 'timeout' | 'all_submitted',
): void {
  if (room.phase !== 'playing') return;
  room.locked = true;
  room.paused = true;
  room.resolvingReason = reason;
  if (reason === 'timeout') {
    room.remainingSec = 0;
  }

  if (reason === 'all_submitted' || room.autoAdvance) {
    room.phase = 'resolving';
    broadcastState(room);
    if (room.resolvingTimeout) clearTimeout(room.resolvingTimeout);
    const delay =
      reason === 'all_submitted'
        ? RESOLVING_ALL_SUBMITTED_DELAY_MS
        : RESOLVING_TIMEOUT_DELAY_MS;
    room.resolvingTimeout = setTimeout(() => {
      resolveMonth(room);
    }, delay);
  } else {
    broadcastState(room);
  }
}

function maybeAutoResolveAllSubmitted(room: PescaRoom): void {
  if (
    !room.autoResolveAllSubmitted ||
    room.phase !== 'playing' ||
    room.locked ||
    !room.simulador ||
    room.teams.length === 0
  ) {
    return;
  }
  const allSubmitted = room.teams.every((t) => t.submitted);
  if (allSubmitted) {
    triggerTurnLockAndMaybeAdvance(room, 'all_submitted');
  }
}

function updateSocketMeta(ws: WebSocket, update: Partial<SocketMeta>): void {
  const prev = socketMeta.get(ws) ?? { role: null, roomCode: null, cookies: {} };
  socketMeta.set(ws, { ...prev, ...update });
}

function verifyHost(
  ws: WebSocket,
  roomCode: unknown,
  hostToken: unknown,
): PescaRoom | null {
  const code = normalizeRoomCode(roomCode);
  const room = rooms.get(code);
  if (!room) {
    sendJson(ws, {
      type: 'error',
      message: 'La sala no existe o ha expirado.',
    });
    return null;
  }
  if (typeof hostToken !== 'string' || !safeEqual(room.hostToken, hostToken)) {
    sendJson(ws, {
      type: 'error',
      message: 'No tienes permisos de profesor para esta sala.',
    });
    return null;
  }
  room.hostSocket = ws;
  updateSocketMeta(ws, { role: 'host', roomCode: room.code });
  return room;
}

function handleMessage(ws: WebSocket, rawData: WebSocket.RawData): void {
  let msg: PescaClientToServerMessage;
  try {
    const text =
      typeof rawData === 'string'
        ? rawData
        : Buffer.from(rawData as Buffer).toString('utf8');
    msg = JSON.parse(text) as PescaClientToServerMessage;
  } catch {
    sendJson(ws, { type: 'error', message: 'Mensaje no válido.' });
    return;
  }

  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
    sendJson(ws, { type: 'error', message: 'Formato de mensaje inválido.' });
    return;
  }

  switch (msg.type) {
    case 'host:auto_resume': {
      const meta = socketMeta.get(ws);
      const parsed = parseSessionCookie(meta?.cookies[COOKIE_PESCA_HOST]);
      if (!parsed) {
        sendJson(ws, { type: 'host:no_session' });
        return;
      }
      const room = rooms.get(parsed.roomCode);
      if (!room || !safeEqual(room.hostToken, parsed.token)) {
        sendJson(ws, { type: 'host:no_session' });
        return;
      }
      room.hostSocket = ws;
      updateSocketMeta(ws, { role: 'host', roomCode: room.code });
      sendJson(ws, {
        type: 'host:created',
        roomCode: room.code,
        hostToken: room.hostToken,
        state: buildRoomStateDTO(room),
        resumed: true,
      });
      return;
    }

    case 'host:create': {
      if (rooms.size >= MAX_PESCA_ROOMS) {
        sendJson(ws, {
          type: 'error',
          message: 'Se ha alcanzado el límite de salas activas.',
        });
        return;
      }
      const perfil =
        typeof msg.perfil === 'string' && msg.perfil in config.PERFILES_DIFICULTAD
          ? msg.perfil
          : config.PERFIL_POR_DEFECTO;
      const durationSec =
        typeof msg.durationSec === 'number' &&
        Number.isInteger(msg.durationSec) &&
        msg.durationSec >= 15 &&
        msg.durationSec <= 7200
          ? msg.durationSec
          : PESCA_DEFAULT_TIMER_SEC;
      const autoAdvance =
        typeof msg.autoAdvance === 'boolean' ? msg.autoAdvance : true;
      const autoResolveAllSubmitted =
        typeof msg.autoResolveAllSubmitted === 'boolean'
          ? msg.autoResolveAllSubmitted
          : true;
      const pauseAfterMonth =
        typeof msg.pauseAfterMonth === 'boolean' ? msg.pauseAfterMonth : true;

      const code = generateRoomCode();
      const hostToken = generateToken();
      const room: PescaRoom = {
        code,
        hostToken,
        hostSocket: ws,
        phase: 'lobby',
        resolvingReason: null,
        perfil,
        teams: [],
        simulador: null,
        durationSec,
        remainingSec: durationSec,
        paused: true,
        locked: false,
        autoAdvance,
        autoResolveAllSubmitted,
        pauseAfterMonth,
        resolvingTimeout: null,
        lastActivity: Date.now(),
        lastMonthSummary: null,
        monthHistory: [],
        historyLogs: [],
      };
      rooms.set(code, room);
      updateSocketMeta(ws, { role: 'host', roomCode: code });
      sendJson(ws, {
        type: 'host:created',
        roomCode: code,
        hostToken,
        state: buildRoomStateDTO(room),
        resumed: false,
      });
      return;
    }

    case 'host:set_config': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      if (
        typeof msg.perfil === 'string' &&
        msg.perfil in config.PERFILES_DIFICULTAD &&
        room.phase === 'lobby'
      ) {
        room.perfil = msg.perfil;
      }
      if (typeof msg.durationSec === 'number') {
        if (
          !Number.isInteger(msg.durationSec) ||
          msg.durationSec < 15 ||
          msg.durationSec > 7200
        ) {
          sendJson(ws, {
            type: 'error',
            message: 'La duración del turno debe estar entre 15 y 7200 segundos.',
          });
          return;
        }
        room.durationSec = msg.durationSec;
        if (room.phase === 'lobby' || room.phase === 'debrief') {
          room.remainingSec = room.durationSec;
        }
      }
      if (typeof msg.autoAdvance === 'boolean') {
        room.autoAdvance = msg.autoAdvance;
      }
      if (typeof msg.autoResolveAllSubmitted === 'boolean') {
        room.autoResolveAllSubmitted = msg.autoResolveAllSubmitted;
      }
      if (typeof msg.pauseAfterMonth === 'boolean') {
        room.pauseAfterMonth = msg.pauseAfterMonth;
      }
      broadcastState(room);
      return;
    }

    case 'host:kick': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      if (room.phase !== 'lobby') {
        sendJson(ws, {
          type: 'error',
          message: 'Solo se pueden retirar equipos antes de iniciar la partida.',
        });
        return;
      }
      const idx = room.teams.findIndex((t) => t.id === msg.teamId);
      if (idx === -1) return;
      const [removed] = room.teams.splice(idx, 1);
      sendJson(removed.socket, {
        type: 'kicked',
        reason: 'El profesor ha retirado tu equipo de la sala de espera.',
      });
      broadcastState(room);
      return;
    }

    case 'host:start': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      if (room.phase !== 'lobby') return;
      if (room.teams.length === 0) {
        sendJson(ws, {
          type: 'error',
          message: 'Debes esperar a que se conecte al menos un equipo.',
        });
        return;
      }
      room.simulador = new SimuladorPesca(
        room.teams.map((t) => t.nombre),
        room.perfil,
      );
      room.teams.forEach((t) => {
        t.draftBoats = 0;
        t.submitted = false;
        t.restoredUnclaimed = false;
        t.totalCaptura = 0;
        t.totalBarcos = 0;
        t.historialDinero = [config.PRESUPUESTO_INICIAL];
        t.lastMonth = null;
      });
      room.historyLogs = [];
      room.monthHistory = [];
      room.lastMonthSummary = null;
      room.phase = 'playing';
      room.resolvingReason = null;
      room.remainingSec = room.durationSec;
      room.paused = false;
      room.locked = false;
      broadcastState(room);
      return;
    }

    case 'host:adjust_timer': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || room.phase !== 'playing') return;
      if (
        typeof msg.deltaSec !== 'number' ||
        !Number.isInteger(msg.deltaSec) ||
        Math.abs(msg.deltaSec) > 600
      ) {
        return;
      }
      room.remainingSec = Math.max(
        0,
        Math.min(7200, room.remainingSec + msg.deltaSec),
      );
      if (room.remainingSec > 0 && room.locked) {
        room.locked = false;
        room.resolvingReason = null;
      }
      if (room.remainingSec === 0) {
        triggerTurnLockAndMaybeAdvance(room, 'timeout');
        return;
      }
      broadcast(room, { type: 'timer:tick', timer: buildTimerDTO(room) });
      return;
    }

    case 'host:toggle_pause': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || room.phase !== 'playing') return;
      room.paused = !room.paused;
      broadcast(room, { type: 'timer:tick', timer: buildTimerDTO(room) });
      return;
    }

    case 'host:advance_now': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || (room.phase !== 'playing' && room.phase !== 'resolving')) return;
      resolveMonth(room);
      return;
    }

    case 'host:next_month': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || !room.simulador || room.phase !== 'debrief') return;
      if (room.simulador.mes_idx >= room.simulador.meses.length) {
        room.phase = 'finished';
        room.paused = true;
        room.locked = true;
        room.remainingSec = 0;
      } else {
        room.phase = 'playing';
        room.paused = false;
        room.locked = false;
        room.resolvingReason = null;
        room.remainingSec = room.durationSec;
      }
      broadcastState(room);
      return;
    }

    case 'host:request_report': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || !room.simulador) return;
      const report = generatePescaReport(
        room.code,
        room.simulador,
        buildTeamPublicDTOs(room),
        room.historyLogs,
        room.lastMonthSummary,
      );
      sendJson(ws, {
        type: 'host:report',
        filename: `informe_pesca_${room.code}.txt`,
        content: report,
      });
      return;
    }

    case 'host:request_csv': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || !room.simulador) return;
      const csv = generatePescaCsv(
        room.code,
        room.simulador.perfil_nombre,
        room.monthHistory,
      );
      sendJson(ws, {
        type: 'host:csv',
        filename: `resultados_pesca_${room.code}.csv`,
        content: csv,
      });
      return;
    }

    case 'host:request_save': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || !room.simulador) return;
      const save = serializePescaSave({
        sim: room.simulador,
        durationSec: room.durationSec,
        autoAdvance: room.autoAdvance,
        autoResolveAllSubmitted: room.autoResolveAllSubmitted,
        pauseAfterMonth: room.pauseAfterMonth,
        teamsMeta: room.teams.map((t) => ({
          nombre: t.nombre,
          color: t.color,
          totalCaptura: t.totalCaptura,
          totalBarcos: t.totalBarcos,
          historialDinero: t.historialDinero,
        })),
        monthHistory: room.monthHistory,
        historyLogs: room.historyLogs,
        lastMonthSummary: room.lastMonthSummary,
      });
      sendJson(ws, {
        type: 'host:save',
        filename: `partida_pesca_${room.code}_m${room.simulador.mes_idx}.json`,
        content: JSON.stringify(save, null, 2),
      });
      return;
    }

    case 'host:load_save': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      const parsed = parseAndValidatePescaSave(msg.rawJson);
      if (!parsed.ok) {
        sendJson(ws, { type: 'error', message: parsed.error });
        return;
      }
      if (room.resolvingTimeout) {
        clearTimeout(room.resolvingTimeout);
        room.resolvingTimeout = null;
      }
      const { save, simulador } = parsed;
      // Disconnect any previously attached lobby clients cleanly
      for (const oldTeam of room.teams) {
        if (oldTeam.socket) {
          sendJson(oldTeam.socket, {
            type: 'kicked',
            reason: 'El profesor ha cargado una partida guardada. Vuelve a unirte con el nombre de tu equipo.',
          });
        }
      }
      room.perfil = save.perfil;
      room.durationSec = save.durationSec;
      room.remainingSec = save.durationSec;
      room.autoAdvance = save.autoAdvance;
      room.autoResolveAllSubmitted = save.autoResolveAllSubmitted;
      room.pauseAfterMonth = save.pauseAfterMonth;
      room.simulador = simulador;
      room.monthHistory = save.monthHistory;
      room.historyLogs = save.historyLogs;
      room.lastMonthSummary = save.lastMonthSummary;
      room.resolvingReason = null;
      room.teams = save.teams.map((st) => {
        const lastHistMonth = save.monthHistory[save.monthHistory.length - 1];
        const eqLast = lastHistMonth?.equipos.find((e) => e.nombre === st.nombre);
        const emp = simulador.empresas.find((e) => e.nombre === st.nombre);
        return {
          id: crypto.randomUUID(),
          nombre: st.nombre,
          color: st.color,
          token: generateToken(),
          socket: null,
          draftBoats: 0,
          submitted: false,
          restoredUnclaimed: true,
          totalCaptura: st.totalCaptura,
          totalBarcos: st.totalBarcos,
          historialDinero: st.historialDinero,
          lastMonth:
            eqLast && emp
              ? {
                  barcos_alquilados: eqLast.barcos,
                  captura_mes: eqLast.captura,
                  ingresos_mes: eqLast.ingresos,
                  gastos_mes: eqLast.gastos,
                  sobrecoste_flota_mes: eqLast.sobrecoste,
                  intereses_mes: eqLast.intereses,
                  beneficio_mes: eqLast.beneficio,
                  uso_rescate_mes: eqLast.uso_rescate,
                  feedback_line: computeTeamFeedback(
                    emp,
                    lastHistMonth.alerta_ecologica,
                  ),
                }
              : null,
        };
      });
      if (simulador.mes_idx >= simulador.meses.length) {
        room.phase = 'finished';
        room.paused = true;
        room.locked = true;
        room.remainingSec = 0;
      } else {
        room.phase = 'debrief';
        room.paused = true;
        room.locked = true;
        room.remainingSec = room.durationSec;
      }
      broadcastState(room);
      return;
    }

    case 'client:auto_resume': {
      const meta = socketMeta.get(ws);
      const parsed = parseSessionCookie(meta?.cookies[COOKIE_PESCA_CLIENT]);
      if (!parsed) {
        sendJson(ws, { type: 'client:no_session' });
        return;
      }
      const room = rooms.get(parsed.roomCode);
      if (!room) {
        sendJson(ws, { type: 'client:no_session' });
        return;
      }
      const team = room.teams.find((t) => safeEqual(t.token, parsed.token));
      if (!team) {
        sendJson(ws, { type: 'client:no_session' });
        return;
      }
      team.socket = ws;
      team.restoredUnclaimed = false;
      updateSocketMeta(ws, {
        role: 'client',
        roomCode: room.code,
        teamId: team.id,
      });
      sendJson(ws, {
        type: 'client:joined',
        roomCode: room.code,
        clientToken: team.token,
        teamId: team.id,
        teamName: team.nombre,
        draftBoats: team.draftBoats,
        state: buildRoomStateDTO(room),
        resumed: true,
      });
      broadcastState(room);
      return;
    }

    case 'client:join': {
      const code = normalizeRoomCode(msg.roomCode);
      const room = rooms.get(code);
      if (!room) {
        sendJson(ws, {
          type: 'error',
          message: 'No se encontró ninguna sala con ese código.',
        });
        return;
      }
      const teamName = sanitizeTeamName(msg.teamName);
      if (teamName.length < 2) {
        sendJson(ws, {
          type: 'error',
          message: 'El nombre del equipo debe tener al menos 2 caracteres.',
        });
        return;
      }

      // Allow claiming an unclaimed seat from a restored JSON save even after lobby
      const unclaimedMatch = room.teams.find(
        (t) =>
          t.restoredUnclaimed &&
          t.nombre.toLowerCase() === teamName.toLowerCase(),
      );
      if (unclaimedMatch) {
        unclaimedMatch.socket = ws;
        unclaimedMatch.restoredUnclaimed = false;
        updateSocketMeta(ws, {
          role: 'client',
          roomCode: code,
          teamId: unclaimedMatch.id,
        });
        sendJson(ws, {
          type: 'client:joined',
          roomCode: code,
          clientToken: unclaimedMatch.token,
          teamId: unclaimedMatch.id,
          teamName: unclaimedMatch.nombre,
          draftBoats: unclaimedMatch.draftBoats,
          state: buildRoomStateDTO(room),
          resumed: true,
        });
        broadcastState(room);
        return;
      }

      if (room.phase !== 'lobby') {
        const hasAnyUnclaimed = room.teams.some((t) => t.restoredUnclaimed);
        sendJson(ws, {
          type: 'error',
          message: hasAnyUnclaimed
            ? 'Para reconectar a una partida guardada, escribe el nombre exacto de uno de los equipos pendientes.'
            : 'La partida ya ha comenzado. El profesor ha bloqueado la entrada de nuevos equipos.',
        });
        return;
      }
      if (room.teams.length >= MAX_TEAMS_PER_ROOM) {
        sendJson(ws, {
          type: 'error',
          message: 'La sala está llena.',
        });
        return;
      }
      const exists = room.teams.some(
        (t) => t.nombre.toLowerCase() === teamName.toLowerCase(),
      );
      if (exists) {
        sendJson(ws, {
          type: 'error',
          message: `Ya existe un equipo llamado "${teamName}" en esta sala.`,
        });
        return;
      }

      const id = crypto.randomUUID();
      const token = generateToken();
      const color = PESCA_TEAM_COLORS[room.teams.length % PESCA_TEAM_COLORS.length];
      const team: LobbyTeam = {
        id,
        nombre: teamName,
        color,
        token,
        socket: ws,
        draftBoats: 0,
        submitted: false,
        restoredUnclaimed: false,
        totalCaptura: 0,
        totalBarcos: 0,
        historialDinero: [config.PRESUPUESTO_INICIAL],
        lastMonth: null,
      };
      room.teams.push(team);
      updateSocketMeta(ws, { role: 'client', roomCode: code, teamId: id });
      sendJson(ws, {
        type: 'client:joined',
        roomCode: code,
        clientToken: token,
        teamId: id,
        teamName,
        draftBoats: 0,
        state: buildRoomStateDTO(room),
        resumed: false,
      });
      broadcastState(room);
      return;
    }

    case 'client:resume': {
      const code = normalizeRoomCode(msg.roomCode);
      const room = rooms.get(code);
      if (!room || typeof msg.clientToken !== 'string') {
        sendJson(ws, { type: 'error', message: 'Sesión no encontrada.' });
        return;
      }
      const team = room.teams.find((t) => safeEqual(t.token, msg.clientToken));
      if (!team) {
        sendJson(ws, { type: 'error', message: 'Sesión de equipo no válida.' });
        return;
      }
      team.socket = ws;
      team.restoredUnclaimed = false;
      updateSocketMeta(ws, {
        role: 'client',
        roomCode: code,
        teamId: team.id,
      });
      sendJson(ws, {
        type: 'client:joined',
        roomCode: code,
        clientToken: team.token,
        teamId: team.id,
        teamName: team.nombre,
        draftBoats: team.draftBoats,
        state: buildRoomStateDTO(room),
        resumed: true,
      });
      broadcastState(room);
      return;
    }

    case 'client:submit': {
      const code = normalizeRoomCode(msg.roomCode);
      const room = rooms.get(code);
      if (!room || !room.simulador) {
        sendJson(ws, { type: 'error', message: 'La partida no está activa.' });
        return;
      }
      if (typeof msg.clientToken !== 'string') {
        sendJson(ws, { type: 'error', message: 'Sesión no válida.' });
        return;
      }
      const team = room.teams.find((t) => safeEqual(t.token, msg.clientToken));
      if (!team) {
        sendJson(ws, { type: 'error', message: 'Equipo no autorizado.' });
        return;
      }
      if (room.phase !== 'playing' || room.locked || room.remainingSec <= 0) {
        sendJson(ws, {
          type: 'error',
          message:
            'El tiempo reglamentario ha terminado. La introducción de barcos está bloqueada.',
        });
        return;
      }
      const emp = room.simulador.empresas.find((e) => e.nombre === team.nombre);
      if (!emp) {
        sendJson(ws, { type: 'error', message: 'Equipo no encontrado en la partida.' });
        return;
      }
      const validation = validateBoatDecision(room.simulador, emp, msg.barcos);
      if (!validation.ok) {
        sendJson(ws, { type: 'error', message: validation.error });
        return;
      }

      team.draftBoats = msg.barcos;
      team.submitted = true;
      sendJson(ws, {
        type: 'client:submit_ack',
        barcos: msg.barcos,
        estimatedCost: validation.alquiler,
        estimatedSurcharge: validation.sobrecoste,
        estimatedFixedCost: validation.gastoFijo,
        estimatedInterest: validation.intereses,
        esRescate: validation.esRescate,
      });
      broadcastState(room);
      maybeAutoResolveAllSubmitted(room);
      return;
    }
  }
}

export function attachPescaRoutes(
  app: Express,
  isOriginAllowed: (req: Request) => boolean,
): WebSocketServer {
  app.post('/api/pesca/session/bind-host', (req, res) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origen no permitido.' });
      return;
    }
    const code = normalizeRoomCode(req.body?.roomCode);
    const token = typeof req.body?.hostToken === 'string' ? req.body.hostToken : '';
    const room = rooms.get(code);
    if (!room || !safeEqual(room.hostToken, token)) {
      res.status(401).json({ error: 'Sesión de profesor no válida.' });
      return;
    }
    setSessionCookie(req, res, COOKIE_PESCA_HOST, `${room.code}.${room.hostToken}`);
    res.json({ ok: true });
  });

  app.post('/api/pesca/session/bind-client', (req, res) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origen no permitido.' });
      return;
    }
    const code = normalizeRoomCode(req.body?.roomCode);
    const token =
      typeof req.body?.clientToken === 'string' ? req.body.clientToken : '';
    const room = rooms.get(code);
    const team = room?.teams.find((t) => safeEqual(t.token, token));
    if (!room || !team) {
      res.status(401).json({ error: 'Sesión de equipo no válida.' });
      return;
    }
    setSessionCookie(req, res, COOKIE_PESCA_CLIENT, `${room.code}.${team.token}`);
    res.json({ ok: true });
  });

  app.post('/api/pesca/session/clear', (req, res) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origen no permitido.' });
      return;
    }
    const role = req.body?.role;
    if (role === 'host') {
      clearSessionCookie(req, res, COOKIE_PESCA_HOST);
    } else if (role === 'client') {
      clearSessionCookie(req, res, COOKIE_PESCA_CLIENT);
    } else {
      clearSessionCookie(req, res, COOKIE_PESCA_HOST);
      clearSessionCookie(req, res, COOKIE_PESCA_CLIENT);
    }
    res.json({ ok: true });
  });

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 512 * 1024,
  });

  wss.on('connection', (ws, req) => {
    socketMeta.set(ws, {
      role: null,
      roomCode: null,
      cookies: parseCookies(req.headers.cookie),
    });

    ws.on('message', (data) => handleMessage(ws, data));
    ws.on('error', () => {
      // Handled in close
    });
    ws.on('close', () => {
      const meta = socketMeta.get(ws);
      if (!meta || !meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      if (meta.role === 'host') {
        if (room.hostSocket === ws) room.hostSocket = null;
      } else if (meta.teamId) {
        const team = room.teams.find((t) => t.id === meta.teamId);
        if (team && team.socket === ws) {
          team.socket = null;
          broadcastState(room);
        }
      }
    });
  });

  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
      if (now - room.lastActivity > ROOM_IDLE_TTL_MS) {
        if (room.resolvingTimeout) clearTimeout(room.resolvingTimeout);
        rooms.delete(code);
        continue;
      }
      if (room.phase === 'playing' && !room.paused && !room.locked) {
        room.remainingSec = Math.max(0, room.remainingSec - 1);
        if (room.remainingSec === 0) {
          triggerTurnLockAndMaybeAdvance(room, 'timeout');
        } else {
          broadcast(room, { type: 'timer:tick', timer: buildTimerDTO(room) });
        }
      }
    }
  }, 1000).unref();

  return wss;
}
