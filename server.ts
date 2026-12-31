import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import * as config from './src/inmobiliario/config.ts';
import type {
  ClientToServerMessage,
  CompanyPublicDTO,
  DecisionPayload,
  LastTurnSummaryDTO,
  MarketSummaryDTO,
  ResolvingReason,
  RoomPhase,
  RoomStateDTO,
  ServerToClientMessage,
  TimerDTO,
} from './src/inmobiliario/protocol.ts';
import {
  fmtEur,
  type RegistroEmpresaTurno,
  type RegistroTurno,
  SimuladorInmobiliario,
} from './src/inmobiliario/simulador.ts';
import { attachEscapeRoutes } from './src/escape/serverEscape.ts';
import { attachOrdenRoutes } from './src/orden/serverOrden.ts';
import { attachPescaRoutes } from './src/pesca/serverPesca.ts';
import { attachRpgRoutes } from './src/rol/serverRpg.ts';
import { attachSubastaRoutes } from './src/subasta/serverSubasta.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const HOST = '0.0.0.0';
const MAX_ROOMS = 25;
const MAX_COMPANIES_PER_ROOM = 20;
const DEFAULT_TIMER_SEC = config.TEMPORIZADOR_SEGUNDOS_INICIALES;
const RESOLVING_TIMEOUT_DELAY_MS = 2800;
const RESOLVING_ALL_SUBMITTED_DELAY_MS = 1800;
const ROOM_IDLE_TTL_MS = 1000 * 60 * 60 * 4;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const COOKIE_HOST = 'je_host_session';
const COOKIE_CLIENT = 'je_client_session';

interface LobbyCompany {
  id: string;
  nombre: string;
  color: string;
  token: string;
  socket: WebSocket | null;
  draft: DecisionPayload;
  submitted: boolean;
}

interface Room {
  code: string;
  hostToken: string;
  hostSocket: WebSocket | null;
  phase: RoomPhase;
  resolvingReason: ResolvingReason;
  companies: LobbyCompany[];
  simulador: SimuladorInmobiliario | null;
  durationSec: number;
  remainingSec: number;
  paused: boolean;
  locked: boolean;
  autoAdvance: boolean;
  autoResolveAllSubmitted: boolean;
  resolvingTimeout: NodeJS.Timeout | null;
  lastActivity: number;
  lastTurnSummary: LastTurnSummaryDTO | null;
}

interface SocketMeta {
  role: 'host' | 'client' | null;
  roomCode: string | null;
  companyId?: string;
  cookies: Record<string, string>;
}

const rooms = new Map<string, Room>();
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

function isSecureRequest(req: express.Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] ?? '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return req.secure || proto === 'https';
}

function setSessionCookie(
  req: express.Request,
  res: express.Response,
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

function clearSessionCookie(
  req: express.Request,
  res: express.Response,
  name: string,
): void {
  const secure = isSecureRequest(req);
  const parts = [`${name}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (secure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function isPrivateLanIpv4(ip: string): boolean {
  if (ip.startsWith('192.168.') || ip.startsWith('10.')) return true;
  if (ip.startsWith('172.')) {
    const second = Number.parseInt(ip.split('.')[1] ?? '', 10);
    return second >= 16 && second <= 31;
  }
  return false;
}

function getLanIps(): string[] {
  const nets = os.networkInterfaces();
  const privateIps: string[] = [];
  const otherIps: string[] = [];
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal) {
        if (isPrivateLanIpv4(info.address)) {
          privateIps.push(info.address);
        } else if (!info.address.startsWith('169.254.')) {
          otherIps.push(info.address);
        }
      }
    }
  }
  return [...privateIps, ...otherIps];
}

function sendJson(ws: WebSocket | null, payload: ServerToClientMessage): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function broadcast(room: Room, payload: ServerToClientMessage): void {
  sendJson(room.hostSocket, payload);
  for (const c of room.companies) {
    sendJson(c.socket, payload);
  }
}

function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function sanitizeCompanyName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, 32);
}

function isValidUnitCount(raw: unknown): raw is number {
  return (
    typeof raw === 'number' &&
    Number.isInteger(raw) &&
    Number.isFinite(raw) &&
    raw >= 0 &&
    raw <= 10000
  );
}

function buildTimerDTO(room: Room): TimerDTO {
  return {
    durationSec: room.durationSec,
    remainingSec: room.remainingSec,
    paused: room.paused,
    locked: room.locked,
    autoAdvance: room.autoAdvance,
    autoResolveAllSubmitted: room.autoResolveAllSubmitted,
  };
}

function computeTurnFeedback(
  empLast: RegistroEmpresaTurno,
  turn: RegistroTurno,
): string {
  if (empLast.quebrada_en_turno) {
    return 'Tu empresa ha entrado en quiebra tras dos turnos consecutivos en negativo.';
  }
  const totalConstr = empLast.const_b + empLast.const_m + empLast.const_a;
  const totalVend = empLast.vendidas_b + empLast.vendidas_m + empLast.vendidas_a;
  const totalStock =
    empLast.stock_final_b + empLast.stock_final_m + empLast.stock_final_a;

  if (totalConstr === 0 && totalVend === 0 && totalStock === 0) {
    return 'No construiste ni tenías stock este turno; espera al próximo escenario.';
  }
  if (totalStock > 0 && totalVend === 0 && turn.demanda_neta === 0) {
    return 'Sin demanda nueva este turno: el stock acumulado generó gastos de mantenimiento.';
  }
  if (empLast.beneficio_neto < 0 && totalStock > totalVend) {
    return 'Se te quedó demasiado stock sin vender; ajusta la cantidad o cambia de gama.';
  }
  if (empLast.beneficio_neto < 0 && empLast.interes_pagado > 0) {
    return 'Los costes financieros y precios del mercado provocaron pérdidas este turno.';
  }
  if (empLast.beneficio_neto < 0) {
    return 'Pérdidas este turno: el precio de venta no cubrió todos tus costes.';
  }
  if (totalStock === 0 && empLast.rentabilidad_pct >= 50) {
    return 'Excelente lectura del mercado: vendiste todo con un margen muy alto.';
  }
  if (totalStock === 0 && totalVend > 0) {
    return 'Buen turno: vendiste toda tu oferta sin acumular gastos de stock.';
  }
  if (totalStock > 0 && empLast.beneficio_neto >= 0) {
    return 'Obtuviste beneficio, pero parte de la oferta quedó en stock para el próximo turno.';
  }
  return 'Turno cerrado sin grandes cambios en tu posición.';
}

function buildMarketDTO(sim: SimuladorInmobiliario): MarketSummaryDTO {
  const [demandaNeta, casasLiberadas] = sim.estimarDemandaYCostes();
  const poblacion = Math.trunc(sim.cohortes.reduce((a, b) => a + b, 0));
  return {
    ano_actual: sim.ano_actual,
    turno_actual: sim.turno_actual,
    max_turnos: config.MAX_TURNOS,
    poblacion,
    poder_adquisitivo: sim.poder_adquisitivo,
    ipc_actual: sim.ipc_actual,
    demanda_neta: demandaNeta,
    casas_liberadas: casasLiberadas,
    costes_actuales: { ...sim.costes_actuales },
    evento_anunciado: [...sim.evento_anunciado],
    impuesto_ricos: sim.impuesto_ricos,
    historial_anios: [...sim.historial_anios],
    historial_ipc: [...sim.historial_ipc],
    cohortes: [...sim.cohortes],
  };
}

function buildCompanyPublicDTOs(room: Room): CompanyPublicDTO[] {
  const sim = room.simulador;
  const lastTurn =
    sim && sim.historial_turnos.length > 0
      ? sim.historial_turnos[sim.historial_turnos.length - 1]
      : null;

  return room.companies.map((c) => {
    const emp = sim?.empresas.find((e) => e.nombre === c.nombre);
    const histRent = emp ? emp.historial_rentabilidad.slice(1) : [];
    const rentMedia =
      histRent.length > 0
        ? histRent.reduce((a, b) => a + b, 0) / histRent.length
        : 0;
    const empLast = lastTurn?.empresas.find((e) => e.nombre === c.nombre);

    return {
      id: c.id,
      nombre: c.nombre,
      color: emp?.color ?? c.color,
      connected: Boolean(c.socket && c.socket.readyState === WebSocket.OPEN),
      submitted: c.submitted,
      dinero: emp?.dinero ?? config.PRESUPUESTO_INICIAL,
      stock_b: emp?.stock_b ?? 0,
      stock_m: emp?.stock_m ?? 0,
      stock_a: emp?.stock_a ?? 0,
      prestamo_pendiente: emp?.prestamo_pendiente ?? 0,
      turnos_negativo: emp?.turnos_negativo ?? 0,
      quebrada: emp?.quebrada ?? false,
      total_construidas: emp?.total_construidas ?? 0,
      total_vendidas: emp?.total_vendidas ?? 0,
      rentabilidad_media: rentMedia,
      historial_rentabilidad: emp ? [...emp.historial_rentabilidad] : [0],
      historial_dinero: emp
        ? [...emp.historial_dinero]
        : [config.PRESUPUESTO_INICIAL],
      last_turn:
        empLast && lastTurn && !empLast.estaba_quebrada
          ? {
              const_b: empLast.const_b,
              const_m: empLast.const_m,
              const_a: empLast.const_a,
              vendidas_b: empLast.vendidas_b,
              vendidas_m: empLast.vendidas_m,
              vendidas_a: empLast.vendidas_a,
              inversion: empLast.inversion,
              ingresos: empLast.ingresos,
              mantenimiento_stock: empLast.mantenimiento_stock,
              interes_pagado: empLast.interes_pagado,
              beneficio_neto: empLast.beneficio_neto,
              rentabilidad_pct: empLast.rentabilidad_pct,
              quebrada_en_turno: empLast.quebrada_en_turno,
              feedback_line: computeTurnFeedback(empLast, lastTurn),
            }
          : undefined,
    };
  });
}

function buildRoomStateDTO(room: Room): RoomStateDTO {
  const companies = buildCompanyPublicDTOs(room);
  const ranking = [...companies].sort((a, b) => {
    if (a.quebrada !== b.quebrada) return a.quebrada ? 1 : -1;
    return b.dinero - a.dinero;
  });

  return {
    roomCode: room.code,
    phase: room.phase,
    resolvingReason: room.resolvingReason,
    timer: buildTimerDTO(room),
    market: room.simulador ? buildMarketDTO(room.simulador) : null,
    companies,
    lastTurn: room.lastTurnSummary,
    ranking,
  };
}

function broadcastState(room: Room): void {
  room.lastActivity = Date.now();
  broadcast(room, {
    type: 'room:state',
    state: buildRoomStateDTO(room),
  });
}

function resolveTurn(room: Room): void {
  if (room.resolvingTimeout) {
    clearTimeout(room.resolvingTimeout);
    room.resolvingTimeout = null;
  }
  const sim = room.simulador;
  if (!sim || room.phase === 'lobby' || room.phase === 'finished') return;

  for (const c of room.companies) {
    const emp = sim.empresas.find((e) => e.nombre === c.nombre);
    if (!emp || emp.quebrada) continue;
    let { b, m, a } = c.draft;
    try {
      sim.validarDecisionConstruccion(emp, b, m, a);
    } catch {
      b = 0;
      m = 0;
      a = 0;
    }
    sim.aplicarDecisionConstruccion(emp, b, m, a);
    c.draft = { b: 0, m: 0, a: 0 };
    c.submitted = false;
  }

  const logText = sim.resolverMercado();
  const last = sim.historial_turnos[sim.historial_turnos.length - 1];
  if (last) {
    room.lastTurnSummary = {
      turno: last.turno,
      anio: last.anio,
      evento_nombre: last.evento_nombre,
      evento_es_impuesto: last.evento_es_impuesto,
      evento_delta_pa: last.evento_delta_pa,
      evento_delta_ipc: last.evento_delta_ipc,
      demanda_neta: last.demanda_neta,
      oferta_total: last.oferta_total,
      ventas_total: last.ventas_total,
      ventas_b: last.ventas_b,
      ventas_m: last.ventas_m,
      ventas_a: last.ventas_a,
      precio_venta_b: last.precio_venta_b,
      precio_venta_m: last.precio_venta_m,
      precio_venta_a: last.precio_venta_a,
      stock_final_total: last.stock_final_total,
      log_text: logText,
    };
  }

  room.resolvingReason = null;
  const allBankrupt = sim.empresas.every((e) => e.quebrada);
  if (sim.turno_actual >= config.MAX_TURNOS || allBankrupt) {
    room.phase = 'finished';
    room.paused = true;
    room.locked = true;
    room.remainingSec = 0;
  } else {
    room.phase = 'playing';
    room.remainingSec = room.durationSec;
    room.paused = false;
    room.locked = false;
  }

  broadcastState(room);
}

function triggerTurnLockAndMaybeAdvance(
  room: Room,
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
      resolveTurn(room);
    }, delay);
  } else {
    broadcastState(room);
  }
}

function maybeAutoResolveAllSubmitted(room: Room): void {
  if (
    !room.autoResolveAllSubmitted ||
    room.phase !== 'playing' ||
    room.locked ||
    !room.simulador
  ) {
    return;
  }
  const activeCompanies = room.companies.filter((c) => {
    const emp = room.simulador!.empresas.find((e) => e.nombre === c.nombre);
    return Boolean(emp && !emp.quebrada);
  });
  if (activeCompanies.length === 0) return;
  const allSubmitted = activeCompanies.every((c) => c.submitted);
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
): Room | null {
  const code = normalizeRoomCode(roomCode);
  const room = rooms.get(code);
  if (!room) {
    sendJson(ws, { type: 'error', message: 'La sala no existe o ha expirado.' });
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
  let msg: ClientToServerMessage;
  try {
    const text =
      typeof rawData === 'string'
        ? rawData
        : Buffer.from(rawData as Buffer).toString('utf8');
    msg = JSON.parse(text) as ClientToServerMessage;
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
      const parsed = parseSessionCookie(meta?.cookies[COOKIE_HOST]);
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
      if (rooms.size >= MAX_ROOMS) {
        sendJson(ws, {
          type: 'error',
          message: 'Se ha alcanzado el límite de salas activas.',
        });
        return;
      }
      const durationSec =
        typeof msg.durationSec === 'number' &&
        Number.isInteger(msg.durationSec) &&
        msg.durationSec >= 15 &&
        msg.durationSec <= 7200
          ? msg.durationSec
          : DEFAULT_TIMER_SEC;
      const autoAdvance =
        typeof msg.autoAdvance === 'boolean' ? msg.autoAdvance : true;
      const autoResolveAllSubmitted =
        typeof msg.autoResolveAllSubmitted === 'boolean'
          ? msg.autoResolveAllSubmitted
          : true;

      const code = generateRoomCode();
      const hostToken = generateToken();
      const room: Room = {
        code,
        hostToken,
        hostSocket: ws,
        phase: 'lobby',
        resolvingReason: null,
        companies: [],
        simulador: null,
        durationSec,
        remainingSec: durationSec,
        paused: true,
        locked: false,
        autoAdvance,
        autoResolveAllSubmitted,
        resolvingTimeout: null,
        lastActivity: Date.now(),
        lastTurnSummary: null,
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

    case 'host:kick': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      if (room.phase !== 'lobby') {
        sendJson(ws, {
          type: 'error',
          message: 'Solo se pueden retirar empresas antes de iniciar la partida.',
        });
        return;
      }
      const idx = room.companies.findIndex((c) => c.id === msg.companyId);
      if (idx === -1) return;
      const [removed] = room.companies.splice(idx, 1);
      sendJson(removed.socket, {
        type: 'kicked',
        reason: 'El profesor ha retirado tu empresa de la sala de espera.',
      });
      broadcastState(room);
      return;
    }

    case 'host:set_timer': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      if (
        typeof msg.durationSec !== 'number' ||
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
      if (typeof msg.autoAdvance === 'boolean') {
        room.autoAdvance = msg.autoAdvance;
      }
      if (typeof msg.autoResolveAllSubmitted === 'boolean') {
        room.autoResolveAllSubmitted = msg.autoResolveAllSubmitted;
      }
      if (room.phase === 'lobby') {
        room.remainingSec = room.durationSec;
      }
      broadcastState(room);
      return;
    }

    case 'host:start': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room) return;
      if (room.phase !== 'lobby') return;
      if (room.companies.length === 0) {
        sendJson(ws, {
          type: 'error',
          message: 'Debes esperar a que se conecte al menos una empresa.',
        });
        return;
      }
      room.simulador = new SimuladorInmobiliario(
        room.companies.map((c) => c.nombre),
      );
      room.companies.forEach((c, i) => {
        c.color = room.simulador!.empresas[i].color;
        c.draft = { b: 0, m: 0, a: 0 };
        c.submitted = false;
      });
      room.phase = 'playing';
      room.resolvingReason = null;
      room.remainingSec = room.durationSec;
      room.paused = false;
      room.locked = false;
      room.lastTurnSummary = null;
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
      resolveTurn(room);
      return;
    }

    case 'host:request_report': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || !room.simulador) return;
      sendJson(ws, {
        type: 'host:report',
        filename: SimuladorInmobiliario.exportNombreInforme(),
        content: room.simulador.generarInformeTexto(),
      });
      return;
    }

    case 'host:request_save': {
      const room = verifyHost(ws, msg.roomCode, msg.hostToken);
      if (!room || !room.simulador) return;
      sendJson(ws, {
        type: 'host:save',
        filename: room.simulador.nombreArchivoGuardado(),
        content: JSON.stringify(room.simulador.toJSON(), null, 4),
      });
      return;
    }

    case 'client:auto_resume': {
      const meta = socketMeta.get(ws);
      const parsed = parseSessionCookie(meta?.cookies[COOKIE_CLIENT]);
      if (!parsed) {
        sendJson(ws, { type: 'client:no_session' });
        return;
      }
      const room = rooms.get(parsed.roomCode);
      if (!room) {
        sendJson(ws, { type: 'client:no_session' });
        return;
      }
      const company = room.companies.find((c) => safeEqual(c.token, parsed.token));
      if (!company) {
        sendJson(ws, { type: 'client:no_session' });
        return;
      }
      company.socket = ws;
      updateSocketMeta(ws, {
        role: 'client',
        roomCode: room.code,
        companyId: company.id,
      });
      sendJson(ws, {
        type: 'client:joined',
        roomCode: room.code,
        clientToken: company.token,
        companyId: company.id,
        companyName: company.nombre,
        draft: { ...company.draft },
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
      if (room.phase !== 'lobby') {
        sendJson(ws, {
          type: 'error',
          message:
            'La partida ya ha comenzado. El profesor ha bloqueado la entrada de nuevas empresas.',
        });
        return;
      }
      if (room.companies.length >= MAX_COMPANIES_PER_ROOM) {
        sendJson(ws, {
          type: 'error',
          message: 'La sala está llena.',
        });
        return;
      }
      const companyName = sanitizeCompanyName(msg.companyName);
      if (companyName.length < 2) {
        sendJson(ws, {
          type: 'error',
          message: 'El nombre de la empresa debe tener al menos 2 caracteres.',
        });
        return;
      }
      const exists = room.companies.some(
        (c) => c.nombre.toLowerCase() === companyName.toLowerCase(),
      );
      if (exists) {
        sendJson(ws, {
          type: 'error',
          message: `Ya existe una empresa llamada "${companyName}" en esta sala.`,
        });
        return;
      }

      const id = crypto.randomUUID();
      const token = generateToken();
      const color =
        config.COLORES_GRAFICA[room.companies.length % config.COLORES_GRAFICA.length];
      const company: LobbyCompany = {
        id,
        nombre: companyName,
        color,
        token,
        socket: ws,
        draft: { b: 0, m: 0, a: 0 },
        submitted: false,
      };
      room.companies.push(company);
      updateSocketMeta(ws, { role: 'client', roomCode: code, companyId: id });
      sendJson(ws, {
        type: 'client:joined',
        roomCode: code,
        clientToken: token,
        companyId: id,
        companyName,
        draft: { ...company.draft },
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
      const company = room.companies.find((c) => safeEqual(c.token, msg.clientToken));
      if (!company) {
        sendJson(ws, { type: 'error', message: 'Sesión de empresa no válida.' });
        return;
      }
      company.socket = ws;
      updateSocketMeta(ws, {
        role: 'client',
        roomCode: code,
        companyId: company.id,
      });
      sendJson(ws, {
        type: 'client:joined',
        roomCode: code,
        clientToken: company.token,
        companyId: company.id,
        companyName: company.nombre,
        draft: { ...company.draft },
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
      const company = room.companies.find((c) => safeEqual(c.token, msg.clientToken));
      if (!company) {
        sendJson(ws, { type: 'error', message: 'Empresa no autorizada.' });
        return;
      }
      if (room.phase !== 'playing' || room.locked || room.remainingSec <= 0) {
        sendJson(ws, {
          type: 'error',
          message:
            'El tiempo reglamentario ha terminado. La introducción de valores está bloqueada.',
        });
        return;
      }
      if (
        !isValidUnitCount(msg.b) ||
        !isValidUnitCount(msg.m) ||
        !isValidUnitCount(msg.a)
      ) {
        sendJson(ws, {
          type: 'error',
          message: 'Introduce números enteros válidos (0 o mayores) para cada gama.',
        });
        return;
      }
      const emp = room.simulador.empresas.find((e) => e.nombre === company.nombre);
      if (!emp || emp.quebrada) {
        sendJson(ws, {
          type: 'error',
          message: 'Tu empresa está quebrada y no puede construir en este turno.',
        });
        return;
      }
      try {
        const [coste, faltante] = room.simulador.validarDecisionConstruccion(
          emp,
          msg.b,
          msg.m,
          msg.a,
        );
        company.draft = { b: msg.b, m: msg.m, a: msg.a };
        company.submitted = true;
        sendJson(ws, {
          type: 'client:submit_ack',
          draft: { ...company.draft },
          estimatedCost: coste,
          estimatedLoan: faltante,
        });
        broadcastState(room);
        maybeAutoResolveAllSubmitted(room);
      } catch (err) {
        sendJson(ws, {
          type: 'error',
          message:
            err instanceof Error
              ? err.message
              : `No se pudo validar la decisión (${fmtEur(msg.b + msg.m + msg.a)} viv.).`,
        });
      }
      return;
    }
  }
}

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
}, 1000);

function isOriginAllowed(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const forwardedHost = String(req.headers['x-forwarded-host'] ?? '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const host = String(req.headers.host ?? '').trim().toLowerCase();
    if (forwardedHost && originHost === forwardedHost) return true;
    if (host && originHost === host) return true;
    return false;
  } catch {
    return false;
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  const defaultJsonParser = express.json({ limit: '64kb' });
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/rpg/rooms/') && req.path.endsWith('/story')) {
      next();
      return;
    }
    defaultJsonParser(req, res, next);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/network-info', (_req, res) => {
    res.json({ lanIps: getLanIps(), port: PORT });
  });

  app.post('/api/session/bind-host', (req, res) => {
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
    setSessionCookie(req, res, COOKIE_HOST, `${room.code}.${room.hostToken}`);
    res.json({ ok: true });
  });

  app.post('/api/session/bind-client', (req, res) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origen no permitido.' });
      return;
    }
    const code = normalizeRoomCode(req.body?.roomCode);
    const token =
      typeof req.body?.clientToken === 'string' ? req.body.clientToken : '';
    const room = rooms.get(code);
    const company = room?.companies.find((c) => safeEqual(c.token, token));
    if (!room || !company) {
      res.status(401).json({ error: 'Sesión de empresa no válida.' });
      return;
    }
    setSessionCookie(req, res, COOKIE_CLIENT, `${room.code}.${company.token}`);
    res.json({ ok: true });
  });

  app.post('/api/session/clear', (req, res) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origen no permitido.' });
      return;
    }
    const role = req.body?.role;
    if (role === 'host') {
      clearSessionCookie(req, res, COOKIE_HOST);
    } else if (role === 'client') {
      clearSessionCookie(req, res, COOKIE_CLIENT);
    } else {
      clearSessionCookie(req, res, COOKIE_HOST);
      clearSessionCookie(req, res, COOKIE_CLIENT);
    }
    res.json({ ok: true });
  });

  const pescaWss = attachPescaRoutes(app, isOriginAllowed);
  const rpgWss = attachRpgRoutes(app, isOriginAllowed);
  const ordenWss = attachOrdenRoutes(app, isOriginAllowed);
  const escapeWss = attachEscapeRoutes(app, isOriginAllowed);
  const subastaWss = attachSubastaRoutes(app, isOriginAllowed);

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 32 * 1024,
  });

  server.on('upgrade', (req, socket, head) => {
    if (!isOriginAllowed(req)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }
    let pathname = '';
    try {
      pathname = new URL(req.url ?? '', `http://${req.headers.host ?? 'localhost'}`).pathname;
    } catch {
      socket.destroy();
      return;
    }

    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } else if (pathname === '/ws-pesca') {
      pescaWss.handleUpgrade(req, socket, head, (ws) => {
        pescaWss.emit('connection', ws, req);
      });
    } else if (pathname === '/ws-rpg') {
      rpgWss.handleUpgrade(req, socket, head, (ws) => {
        rpgWss.emit('connection', ws, req);
      });
    } else if (pathname === '/ws-orden') {
      ordenWss.handleUpgrade(req, socket, head, (ws) => {
        ordenWss.emit('connection', ws, req);
      });
    } else if (pathname === '/ws-escape') {
      escapeWss.handleUpgrade(req, socket, head, (ws) => {
        escapeWss.emit('connection', ws, req);
      });
    } else if (pathname === '/ws-subasta') {
      subastaWss.handleUpgrade(req, socket, head, (ws) => {
        subastaWss.emit('connection', ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (ws, req) => {
    socketMeta.set(ws, {
      role: null,
      roomCode: null,
      cookies: parseCookies(req.headers.cookie),
    });

    ws.on('message', (data) => handleMessage(ws, data));
    ws.on('error', () => {
      // Closed abruptly; cleanup runs in 'close'
    });
    ws.on('close', () => {
      const meta = socketMeta.get(ws);
      if (!meta || !meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      if (meta.role === 'host') {
        if (room.hostSocket === ws) room.hostSocket = null;
      } else if (meta.companyId) {
        const company = room.companies.find((c) => c.id === meta.companyId);
        if (company && company.socket === ws) {
          company.socket = null;
          broadcastState(room);
        }
      }
    });
  });

  const isProd = process.env.NODE_ENV?.trim() === 'production';
  const distDir = path.resolve(__dirname, 'dist');
  const distIndexPath = path.join(distDir, 'index.html');
  const hasDistBuild = fs.existsSync(distIndexPath);

  let modeLabel = 'producción (dist/)';
  if (isProd && hasDistBuild) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile('index.html', { root: distDir });
    });
  } else {
    if (isProd && !hasDistBuild) {
      console.warn(
        `[server] No se encontró "${distIndexPath}". Ejecuta "npm run build" para usar el modo producción; usando Vite temporalmente para servir la interfaz.`,
      );
      modeLabel = 'respaldo Vite (falta dist/)';
    } else {
      modeLabel = 'desarrollo (Vite)';
    }
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        root: __dirname,
        server: {
          middlewareMode: true,
          hmr: false,
          allowedHosts: true,
        },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } catch (err) {
      console.error(
        '[server] No se pudo iniciar Vite ni se encontró dist/index.html:',
        err,
      );
      modeLabel = 'sin interfaz compilada';
      app.get('/{*splat}', (req, res, next) => {
        if (req.path.startsWith('/api/')) {
          next();
          return;
        }
        res
          .status(503)
          .type('text/plain; charset=utf-8')
          .send(
            'La interfaz no está compilada (falta dist/index.html). Ejecuta "npm run build" y vuelve a iniciar el servidor.',
          );
      });
    }
  }

  server.listen(PORT, HOST, () => {
    console.log(`Server listening on http://${HOST}:${PORT} [${modeLabel}]`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
