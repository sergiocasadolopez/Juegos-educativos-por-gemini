import type { CalidadVivienda, EventoAnunciado } from './config';

export type RoomPhase = 'lobby' | 'playing' | 'resolving' | 'finished';
export type ResolvingReason = 'timeout' | 'all_submitted' | 'manual' | null;

export interface DecisionPayload {
  b: number;
  m: number;
  a: number;
}

export interface MarketSummaryDTO {
  ano_actual: number;
  turno_actual: number;
  max_turnos: number;
  poblacion: number;
  poder_adquisitivo: number;
  ipc_actual: number;
  demanda_neta: number;
  casas_liberadas: number;
  costes_actuales: Record<CalidadVivienda, number>;
  evento_anunciado: EventoAnunciado;
  impuesto_ricos: boolean;
  historial_anios: number[];
  historial_ipc: number[];
  cohortes: number[];
}

export interface LastTurnSummaryDTO {
  turno: number;
  anio: number;
  evento_nombre: string;
  evento_es_impuesto: boolean;
  evento_delta_pa: number;
  evento_delta_ipc: number;
  demanda_neta: number;
  oferta_total: number;
  ventas_total: number;
  ventas_b: number;
  ventas_m: number;
  ventas_a: number;
  precio_venta_b: number;
  precio_venta_m: number;
  precio_venta_a: number;
  stock_final_total: number;
  log_text: string;
}

export interface CompanyPublicDTO {
  id: string;
  nombre: string;
  color: string;
  connected: boolean;
  submitted: boolean;
  dinero: number;
  stock_b: number;
  stock_m: number;
  stock_a: number;
  prestamo_pendiente: number;
  turnos_negativo: number;
  quebrada: boolean;
  total_construidas: number;
  total_vendidas: number;
  rentabilidad_media: number;
  historial_rentabilidad: number[];
  historial_dinero: number[];
  last_turn?: {
    const_b: number;
    const_m: number;
    const_a: number;
    vendidas_b: number;
    vendidas_m: number;
    vendidas_a: number;
    inversion: number;
    ingresos: number;
    mantenimiento_stock: number;
    interes_pagado: number;
    beneficio_neto: number;
    rentabilidad_pct: number;
    quebrada_en_turno: boolean;
    feedback_line: string;
  };
}

export interface TimerDTO {
  durationSec: number;
  remainingSec: number;
  paused: boolean;
  locked: boolean;
  autoAdvance: boolean;
  autoResolveAllSubmitted: boolean;
}

export interface RoomStateDTO {
  roomCode: string;
  phase: RoomPhase;
  resolvingReason: ResolvingReason;
  timer: TimerDTO;
  market: MarketSummaryDTO | null;
  companies: CompanyPublicDTO[];
  lastTurn: LastTurnSummaryDTO | null;
  ranking: CompanyPublicDTO[];
}

export type ClientToServerMessage =
  | {
      type: 'host:create';
      durationSec?: number;
      autoAdvance?: boolean;
      autoResolveAllSubmitted?: boolean;
    }
  | {
      type: 'host:auto_resume';
    }
  | {
      type: 'host:start';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'host:kick';
      roomCode: string;
      hostToken: string;
      companyId: string;
    }
  | {
      type: 'host:set_timer';
      roomCode: string;
      hostToken: string;
      durationSec: number;
      autoAdvance?: boolean;
      autoResolveAllSubmitted?: boolean;
    }
  | {
      type: 'host:adjust_timer';
      roomCode: string;
      hostToken: string;
      deltaSec: number;
    }
  | {
      type: 'host:toggle_pause';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'host:advance_now';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'host:request_report';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'host:request_save';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'client:join';
      roomCode: string;
      companyName: string;
    }
  | {
      type: 'client:auto_resume';
    }
  | {
      type: 'client:resume';
      roomCode: string;
      clientToken: string;
    }
  | {
      type: 'client:submit';
      roomCode: string;
      clientToken: string;
      b: number;
      m: number;
      a: number;
    };

export type ServerToClientMessage =
  | {
      type: 'host:created';
      roomCode: string;
      hostToken: string;
      state: RoomStateDTO;
      resumed?: boolean;
    }
  | {
      type: 'host:no_session';
    }
  | {
      type: 'client:joined';
      roomCode: string;
      clientToken: string;
      companyId: string;
      companyName: string;
      draft: DecisionPayload;
      state: RoomStateDTO;
      resumed?: boolean;
    }
  | {
      type: 'client:no_session';
    }
  | {
      type: 'room:state';
      state: RoomStateDTO;
    }
  | {
      type: 'timer:tick';
      timer: TimerDTO;
    }
  | {
      type: 'client:submit_ack';
      draft: DecisionPayload;
      estimatedCost: number;
      estimatedLoan: number;
    }
  | {
      type: 'host:report';
      filename: string;
      content: string;
    }
  | {
      type: 'host:save';
      filename: string;
      content: string;
    }
  | {
      type: 'kicked';
      reason: string;
    }
  | {
      type: 'error';
      message: string;
    };
