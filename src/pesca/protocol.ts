export type PescaRoomPhase =
  | 'lobby'
  | 'playing'
  | 'resolving'
  | 'debrief'
  | 'finished';
export type PescaResolvingReason = 'timeout' | 'all_submitted' | 'manual' | null;

export interface PescaTimerDTO {
  durationSec: number;
  remainingSec: number;
  paused: boolean;
  locked: boolean;
  autoAdvance: boolean;
  autoResolveAllSubmitted: boolean;
  pauseAfterMonth: boolean;
}

export interface PescaEcosystemDTO {
  perfil_nombre: string;
  mes_idx: number;
  total_meses: number;
  mes_actual: string;
  precio_barco: number;
  precio_pescado_est: number;
  demanda_idx: number;
  recargo_barco_extra: number;
  capacidad_carga: number;
  umbral_sostenible: number;
  umbral_peligro: number;
  umbral_colapso_allee: number;
  historial_meses: string[];
  historial_poblacion: number[];
  /** Only populated once the game has finished so players don't see live hidden stock. */
  poblacion_final: number | null;
  estado_ecosistema_final: 'sostenible' | 'debil' | 'colapsado' | null;
}

export interface PescaLastMonthTeamDTO {
  barcos_alquilados: number;
  captura_mes: number;
  ingresos_mes: number;
  gastos_mes: number;
  sobrecoste_flota_mes: number;
  intereses_mes: number;
  beneficio_mes: number;
  uso_rescate_mes: boolean;
  feedback_line: string;
}

export interface PescaMonthTeamRecord {
  teamId: string;
  nombre: string;
  color: string;
  barcos: number;
  captura: number;
  ingresos: number;
  gastos: number;
  sobrecoste: number;
  intereses: number;
  beneficio: number;
  dinero_tras: number;
  uso_rescate: boolean;
  share_captura_pct: number;
  presion_flota_ratio: number;
}

export interface PescaMonthHistoryRecord {
  mes_idx: number;
  mes_nombre: string;
  barcos_totales: number;
  captura_total: number;
  precio_barco: number;
  precio_pescado_estimado: number;
  precio_pescado_real: number;
  poblacion_antes: number;
  poblacion_despues: number;
  crecimiento_natural: number;
  balance_biologico: number;
  factor_allee: number;
  alerta_ecologica: 'none' | 'aviso' | 'critica';
  sostenible_mes: boolean;
  equipos: PescaMonthTeamRecord[];
}

export interface PescaLastMonthSummaryDTO {
  mes_idx: number;
  mes_nombre: string;
  barcos_totales: number;
  captura_total: number;
  precio_barco: number;
  precio_pescado_estimado: number;
  precio_pescado_real: number;
  poblacion_antes: number;
  crecimiento_natural: number;
  balance_biologico: number;
  factor_allee: number;
  alerta_ecologica: 'none' | 'aviso' | 'critica';
  log_text: string;
}

export interface PescaTeamSustainabilityDTO {
  beneficio_total: number;
  rentabilidad_pct: number;
  meses_sobrepesca: number;
  meses_conservadores: number;
  meses_en_rescate: number;
  media_barcos: number;
  cuota_captura_pct: number;
  indice_sostenibilidad: number;
  perfil_estrategia: 'Conservadora' | 'Equilibrada' | 'Extractiva';
}

export interface PescaTeamPublicDTO {
  id: string;
  nombre: string;
  color: string;
  connected: boolean;
  submitted: boolean;
  restored_unclaimed: boolean;
  dinero: number;
  max_barcos: number;
  es_rescate: boolean;
  total_captura: number;
  total_barcos: number;
  historial_dinero: number[];
  last_month?: PescaLastMonthTeamDTO;
  sostenibilidad: PescaTeamSustainabilityDTO;
}

export interface PescaRoomStateDTO {
  roomCode: string;
  phase: PescaRoomPhase;
  resolvingReason: PescaResolvingReason;
  perfil: string;
  timer: PescaTimerDTO;
  ecosystem: PescaEcosystemDTO | null;
  teams: PescaTeamPublicDTO[];
  lastMonth: PescaLastMonthSummaryDTO | null;
  monthHistory: PescaMonthHistoryRecord[];
  ranking: PescaTeamPublicDTO[];
}

export type PescaClientToServerMessage =
  | {
      type: 'host:auto_resume';
    }
  | {
      type: 'host:create';
      perfil?: string;
      durationSec?: number;
      autoAdvance?: boolean;
      autoResolveAllSubmitted?: boolean;
      pauseAfterMonth?: boolean;
    }
  | {
      type: 'host:set_config';
      roomCode: string;
      hostToken: string;
      perfil?: string;
      durationSec?: number;
      autoAdvance?: boolean;
      autoResolveAllSubmitted?: boolean;
      pauseAfterMonth?: boolean;
    }
  | {
      type: 'host:kick';
      roomCode: string;
      hostToken: string;
      teamId: string;
    }
  | {
      type: 'host:start';
      roomCode: string;
      hostToken: string;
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
      type: 'host:next_month';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'host:request_report';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'host:request_csv';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'host:request_save';
      roomCode: string;
      hostToken: string;
    }
  | {
      type: 'host:load_save';
      roomCode: string;
      hostToken: string;
      rawJson: string;
    }
  | {
      type: 'client:auto_resume';
    }
  | {
      type: 'client:join';
      roomCode: string;
      teamName: string;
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
      barcos: number;
    };

export type PescaServerToClientMessage =
  | {
      type: 'host:created';
      roomCode: string;
      hostToken: string;
      state: PescaRoomStateDTO;
      resumed?: boolean;
    }
  | {
      type: 'host:no_session';
    }
  | {
      type: 'client:joined';
      roomCode: string;
      clientToken: string;
      teamId: string;
      teamName: string;
      draftBoats: number;
      state: PescaRoomStateDTO;
      resumed?: boolean;
    }
  | {
      type: 'client:no_session';
    }
  | {
      type: 'room:state';
      state: PescaRoomStateDTO;
    }
  | {
      type: 'timer:tick';
      timer: PescaTimerDTO;
    }
  | {
      type: 'client:submit_ack';
      barcos: number;
      estimatedCost: number;
      estimatedSurcharge: number;
      estimatedFixedCost: number;
      estimatedInterest: number;
      esRescate: boolean;
    }
  | {
      type: 'host:report';
      filename: string;
      content: string;
    }
  | {
      type: 'host:csv';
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
