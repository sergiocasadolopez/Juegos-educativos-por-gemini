import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as config from '../inmobiliario/config';
import type {
  RoomStateDTO,
  ServerToClientMessage,
} from '../inmobiliario/protocol';
import { fmtEur } from '../inmobiliario/simulador';
import { useClassroomSocket } from '../inmobiliario/useClassroomSocket';

function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function getInitialRoomCodeFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return (params.get('sala') ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

export function RealEstateClient({ onBack }: { onBack: () => void }) {
  const [roomCodeInput, setRoomCodeInput] = useState(getInitialRoomCodeFromUrl);
  const [companyNameInput, setCompanyNameInput] = useState('');

  const [session, setSession] = useState<{
    roomCode: string;
    clientToken: string;
    companyId: string;
    companyName: string;
  } | null>(null);
  const [roomState, setRoomState] = useState<RoomStateDTO | null>(null);

  const [bInput, setBInput] = useState('0');
  const [mInput, setMInput] = useState('0');
  const [aInput, setAInput] = useState('0');
  const [confirmedMsg, setConfirmedMsg] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{
    tipo: 'error' | 'info' | 'success';
    texto: string;
  } | null>(null);

  const lastTurnSeenRef = useRef<number>(0);
  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const handleMessage = useCallback((msg: ServerToClientMessage) => {
    switch (msg.type) {
      case 'client:joined':
        setSession({
          roomCode: msg.roomCode,
          clientToken: msg.clientToken,
          companyId: msg.companyId,
          companyName: msg.companyName,
        });
        setRoomState(msg.state);
        setBInput(String(msg.draft.b));
        setMInput(String(msg.draft.m));
        setAInput(String(msg.draft.a));
        lastTurnSeenRef.current = msg.state.market?.turno_actual ?? 0;
        setAviso(null);
        break;
      case 'room:state':
        setRoomState(msg.state);
        if (
          msg.state.market &&
          msg.state.market.turno_actual > lastTurnSeenRef.current
        ) {
          lastTurnSeenRef.current = msg.state.market.turno_actual;
          setBInput('0');
          setMInput('0');
          setAInput('0');
          setConfirmedMsg(null);
        }
        break;
      case 'timer:tick':
        setRoomState((prev) => (prev ? { ...prev, timer: msg.timer } : prev));
        break;
      case 'client:submit_ack':
        setConfirmedMsg(
          `Decisión guardada: ${msg.draft.b}B / ${msg.draft.m}M / ${msg.draft.a}A` +
            (msg.estimatedLoan > 0
              ? ` (préstamo est.: ${fmtEur(msg.estimatedLoan)}€)`
              : ''),
        );
        setAviso(null);
        break;
      case 'kicked':
        setSession(null);
        setRoomState(null);
        setAviso({ tipo: 'error', texto: msg.reason });
        break;
      case 'error':
        setAviso({ tipo: 'error', texto: msg.message });
        break;
    }
  }, []);

  const handleReconnect = useCallback(() => {
    const s = sessionRef.current;
    if (s) {
      sendRef.current?.({
        type: 'client:resume',
        roomCode: s.roomCode,
        clientToken: s.clientToken,
      });
    }
  }, []);

  const { connected, send } = useClassroomSocket(handleMessage, handleReconnect);
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    setAviso(null);
    const code = roomCodeInput.trim().toUpperCase();
    const name = companyNameInput.trim();
    if (!code) {
      setAviso({ tipo: 'error', texto: 'Introduce el código de la sala.' });
      return;
    }
    if (name.length < 2) {
      setAviso({
        tipo: 'error',
        texto: 'El nombre de la empresa debe tener al menos 2 caracteres.',
      });
      return;
    }
    const ok = send({ type: 'client:join', roomCode: code, companyName: name });
    if (!ok) {
      setAviso({
        tipo: 'error',
        texto: 'Sin conexión con el servidor. Espera unos segundos e inténtalo de nuevo.',
      });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !roomState) return;
    setAviso(null);
    const isInt = (s: string) => /^\d+$/.test(s.trim());
    if (!isInt(bInput) || !isInt(mInput) || !isInt(aInput)) {
      setAviso({
        tipo: 'error',
        texto: 'Introduce números enteros (0 o mayores) en Baja, Media y Alta.',
      });
      return;
    }
    send({
      type: 'client:submit',
      roomCode: session.roomCode,
      clientToken: session.clientToken,
      b: Number.parseInt(bInput.trim(), 10),
      m: Number.parseInt(mInput.trim(), 10),
      a: Number.parseInt(aInput.trim(), 10),
    });
  };

  // JOIN SCREEN
  if (!session || !roomState) {
    return (
      <div className="min-h-screen bg-[#f4f6f9] flex flex-col items-center justify-center p-6">
        <form
          onSubmit={handleJoin}
          className="w-full max-w-md bg-white border border-[#dfe6e9] rounded shadow-sm p-6 md:p-8 flex flex-col gap-4"
        >
          <div className="text-center">
            <h1 className="text-2xl font-bold text-[#2c3e50] mb-1">
              📱 Modo Cliente (Alumno)
            </h1>
            <p className="text-sm text-[#5d6d7e]">
              Únete a la sala del profesor y elige el nombre de tu empresa.
            </p>
          </div>

          {!connected && (
            <div className="p-2.5 rounded text-xs bg-[#fcf3cf] text-[#9a7d0a] border border-[#f9e79f] text-center">
              Conectando con el servidor...
            </div>
          )}

          {aviso && (
            <div className="p-3 rounded text-sm bg-[#fadbd8] text-[#c0392b] border border-[#e6b0aa]">
              {aviso.texto}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#2c3e50] mb-1">
              Código de la sala
            </label>
            <input
              type="text"
              value={roomCodeInput}
              onChange={(e) =>
                setRoomCodeInput(
                  e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6),
                )
              }
              placeholder="Ej: K7MP"
              className="w-full border border-[#bdc3c7] rounded px-3 py-2 text-lg font-mono text-center tracking-widest uppercase focus:outline-none focus:border-[#2980b9]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#2c3e50] mb-1">
              Nombre de tu empresa
            </label>
            <input
              type="text"
              maxLength={32}
              value={companyNameInput}
              onChange={(e) => setCompanyNameInput(e.target.value)}
              placeholder="Ej: Constructora Norte"
              className="w-full border border-[#bdc3c7] rounded px-3 py-2 text-base focus:outline-none focus:border-[#2980b9]"
            />
          </div>

          <button
            type="submit"
            disabled={!connected}
            className="w-full bg-[#2980b9] hover:bg-[#1f618d] disabled:bg-[#95a5a6] text-white font-bold py-2.5 rounded cursor-pointer disabled:cursor-not-allowed"
          >
            Unirse a la simulación
          </button>

          <button
            type="button"
            onClick={onBack}
            className="w-full bg-[#ecf0f1] hover:bg-[#dce2e6] text-[#2c3e50] font-semibold py-2 rounded border border-[#bdc3c7] text-sm cursor-pointer"
          >
            ← Volver al Menú Principal
          </button>
        </form>
      </div>
    );
  }

  const myCompany = roomState.companies.find((c) => c.id === session.companyId);

  // LOBBY WAITING SCREEN
  if (roomState.phase === 'lobby') {
    return (
      <div className="min-h-screen bg-[#f4f6f9] flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-[#dfe6e9] rounded shadow-sm p-6 text-center flex flex-col gap-4">
          <div className="text-xs font-bold uppercase text-[#5d6d7e]">
            Sala <span className="font-mono text-[#2980b9]">{session.roomCode}</span>
          </div>
          <h1
            className="text-2xl font-bold"
            style={{ color: myCompany?.color ?? '#2c3e50' }}
          >
            🏢 {session.companyName}
          </h1>
          <div className="bg-[#d4efdf] border border-[#a9dfbf] text-[#1e8449] rounded p-3 text-sm font-medium">
            ✓ Conectado. Esperando a que el profesor inicie la simulación...
          </div>
          <div className="text-xs text-[#5d6d7e]">
            Empresas en la sala: {roomState.companies.length}
          </div>
          <button
            onClick={onBack}
            className="bg-[#ecf0f1] hover:bg-[#dce2e6] text-[#2c3e50] text-xs font-semibold px-4 py-2 rounded border border-[#bdc3c7] cursor-pointer"
          >
            ← Salir de la sala
          </button>
        </div>
      </div>
    );
  }

  // FINISHED VIEW
  if (roomState.phase === 'finished') {
    const pos =
      roomState.ranking.findIndex((c) => c.id === session.companyId) + 1;
    return (
      <div className="min-h-screen bg-[#f4f6f9] p-4 md:p-6 flex flex-col items-center">
        <div className="w-full max-w-2xl flex flex-col gap-4">
          <div className="bg-[#d4efdf] border-2 border-[#a9dfbf] text-[#1e8449] font-bold text-center py-2.5 px-4 rounded">
            🏁 SIMULACIÓN FINALIZADA
          </div>

          {myCompany && (
            <div className="bg-white border border-[#bdc3c7] rounded p-5 text-center shadow-sm">
              <div className="text-xs uppercase text-[#5d6d7e] font-bold">
                Tu resultado final
              </div>
              <div
                className="text-2xl font-bold mt-1"
                style={{ color: myCompany.color }}
              >
                #{pos} {myCompany.nombre}
              </div>
              <div className="text-xl font-bold text-[#2c3e50] mt-2">
                {fmtEur(myCompany.dinero)} €
              </div>
              <div className="text-xs text-[#5d6d7e] mt-1">
                Construidas: {myCompany.total_construidas} | Vendidas:{' '}
                {myCompany.total_vendidas} | Rent. media:{' '}
                {myCompany.rentabilidad_media.toFixed(1)}%
              </div>
            </div>
          )}

          <div className="bg-white border border-[#bdc3c7] rounded p-4 shadow-sm overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#dfe6e9] text-[#2c3e50]">
                  <th className="py-2 px-2">Pos</th>
                  <th className="py-2 px-2 text-left">Empresa</th>
                  <th className="py-2 px-2 text-right">Capital Final</th>
                  <th className="py-2 px-2 text-center">Estado</th>
                </tr>
              </thead>
              <tbody>
                {roomState.ranking.map((emp, i) => (
                  <tr
                    key={emp.id}
                    className={`border-b border-[#f0f3f5] ${
                      emp.id === session.companyId ? 'bg-[#eaf2f8] font-bold' : ''
                    }`}
                  >
                    <td className="py-2 px-2 text-center">{i + 1}</td>
                    <td className="py-2 px-2" style={{ color: emp.color }}>
                      {emp.nombre}
                    </td>
                    <td className="py-2 px-2 text-right">
                      {fmtEur(emp.dinero)} €
                    </td>
                    <td
                      className={`py-2 px-2 text-center text-xs font-bold ${
                        emp.quebrada ? 'text-[#c0392b]' : 'text-[#27ae60]'
                      }`}
                    >
                      {emp.quebrada ? 'QUEBRADA' : 'ACTIVA'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button
            onClick={onBack}
            className="self-center bg-[#2980b9] hover:bg-[#1f618d] text-white font-bold px-5 py-2.5 rounded text-sm cursor-pointer"
          >
            ← Volver al Menú Principal
          </button>
        </div>
      </div>
    );
  }

  // PLAYING / RESOLVING VIEW
  const market = roomState.market!;
  const locked =
    roomState.timer.locked ||
    roomState.phase === 'resolving' ||
    Boolean(myCompany?.quebrada);
  const ratioTimer =
    roomState.timer.remainingSec / Math.max(1, roomState.timer.durationSec);

  const bNum = /^\d+$/.test(bInput.trim()) ? Number.parseInt(bInput.trim(), 10) : 0;
  const mNum = /^\d+$/.test(mInput.trim()) ? Number.parseInt(mInput.trim(), 10) : 0;
  const aNum = /^\d+$/.test(aInput.trim()) ? Number.parseInt(aInput.trim(), 10) : 0;
  const totalUnits = bNum + mNum + aNum;
  const blockFactor =
    1 +
    Math.floor(totalUnits / config.TAMANO_BLOQUE_CONSTRUCCION) *
      config.RECARGO_CONSTRUCCION_POR_BLOQUE;
  const estimatedCost =
    (bNum * market.costes_actuales.Baja +
      mNum * market.costes_actuales.Media +
      aNum * market.costes_actuales.Alta) *
    blockFactor;
  const available = Math.max(0, myCompany?.dinero ?? 0);
  const estimatedLoan = Math.max(0, estimatedCost - available);

  return (
    <div className="min-h-screen bg-[#f4f6f9] p-3 md:p-4 flex flex-col items-center">
      <div className="w-full max-w-2xl flex flex-col gap-3">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs text-[#5d6d7e] font-semibold">
              Sala <span className="font-mono">{session.roomCode}</span> · Año{' '}
              {market.ano_actual} (Turno {market.turno_actual + 1}/
              {market.max_turnos})
            </div>
            <h1
              className="text-lg font-bold"
              style={{ color: myCompany?.color ?? '#2c3e50' }}
            >
              🏢 {session.companyName}
            </h1>
          </div>
          <div className="text-right">
            <div
              className={`text-2xl font-mono font-bold ${
                roomState.timer.remainingSec <= 30 || roomState.timer.locked
                  ? 'text-[#c0392b]'
                  : 'text-[#27ae60]'
              }`}
            >
              ⏱ {formatClock(roomState.timer.remainingSec)}
            </div>
            <div className="w-28 h-2 bg-[#dfe6e9] rounded overflow-hidden">
              <div
                className={`h-full transition-all ${
                  ratioTimer > 0.25 && !roomState.timer.locked
                    ? 'bg-[#27ae60]'
                    : 'bg-[#e74c3c]'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, ratioTimer * 100))}%` }}
              />
            </div>
          </div>
        </div>

        {/* Shared Class Market Summary */}
        <div className="bg-[#fcf3cf] border border-[#f39c12]/50 text-[#d35400] font-bold text-xs md:text-sm px-3 py-2 rounded text-center">
          📰 {market.evento_anunciado[0].toUpperCase()}
        </div>

        <div className="bg-[#ecf0f1] border border-[#bdc3c7] rounded px-3 py-2.5 font-mono text-xs text-[#2c3e50]">
          <div>
            Población: {fmtEur(market.poblacion)} | Poder Adq:{' '}
            {market.poder_adquisitivo.toFixed(2)} | IPC:{' '}
            {market.ipc_actual.toFixed(1)}
          </div>
          <div className="font-bold text-[#1f618d] my-0.5">
            DEMANDA NETA: {fmtEur(market.demanda_neta)} casas
          </div>
          <div>
            Costes/unidad: B {fmtEur(market.costes_actuales.Baja)}€ | M{' '}
            {fmtEur(market.costes_actuales.Media)}€ | A{' '}
            {fmtEur(market.costes_actuales.Alta)}€
          </div>
        </div>

        {/* Lock / Error / Status banners */}
        {roomState.timer.locked && (
          <div className="bg-[#fadbd8] border-2 border-[#e74c3c] text-[#c0392b] font-bold text-sm px-4 py-2 rounded text-center">
            🔒 Tiempo reglamentario agotado — introducción bloqueada.
            {roomState.phase === 'resolving'
              ? ' Resolviendo turno...'
              : ' Esperando al profesor...'}
          </div>
        )}

        {aviso && (
          <div className="bg-[#fadbd8] border border-[#e6b0aa] text-[#c0392b] text-sm px-3 py-2 rounded">
            {aviso.texto}
          </div>
        )}

        {confirmedMsg && !roomState.timer.locked && (
          <div className="bg-[#d4efdf] border border-[#a9dfbf] text-[#1e8449] text-sm font-medium px-3 py-2 rounded">
            ✓ {confirmedMsg}
          </div>
        )}

        {/* My Company Card & Decision Form */}
        {myCompany && (
          <form
            onSubmit={handleSubmit}
            className="bg-white border border-[#bdc3c7] rounded p-4 shadow-sm flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ecf0f1] pb-2">
              <div>
                <div className="text-xs text-[#5d6d7e]">Capital disponible</div>
                <div
                  className={`text-xl font-bold ${
                    myCompany.dinero < 0 ? 'text-[#c0392b]' : 'text-[#27ae60]'
                  }`}
                >
                  {fmtEur(myCompany.dinero)} €
                </div>
              </div>
              <div className="text-right text-xs text-[#2c3e50]">
                <div>
                  <strong>Stock actual:</strong> {myCompany.stock_b}B |{' '}
                  {myCompany.stock_m}M | {myCompany.stock_a}A
                </div>
                {myCompany.turnos_negativo > 0 && !myCompany.quebrada && (
                  <div className="text-[#c0392b] font-bold">
                    ⚠️ Capital negativo ({myCompany.turnos_negativo}/
                    {config.TURNOS_NEGATIVO_QUIEBRA})
                  </div>
                )}
              </div>
            </div>

            {myCompany.quebrada ? (
              <div className="bg-[#fadbd8] border border-[#e6b0aa] text-[#c0392b] rounded p-4 text-center font-bold text-sm">
                💥 Tu empresa ha quebrado y ya no puede construir más viviendas.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#2c3e50] mb-1 text-center">
                      Baja
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={locked}
                      value={bInput}
                      onChange={(e) => setBInput(e.target.value)}
                      className="w-full border border-[#bdc3c7] rounded px-2 py-2 text-center text-base font-bold disabled:bg-[#ecf0f1]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#2c3e50] mb-1 text-center">
                      Media
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={locked}
                      value={mInput}
                      onChange={(e) => setMInput(e.target.value)}
                      className="w-full border border-[#bdc3c7] rounded px-2 py-2 text-center text-base font-bold disabled:bg-[#ecf0f1]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#2c3e50] mb-1 text-center">
                      Alta
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={locked}
                      value={aInput}
                      onChange={(e) => setAInput(e.target.value)}
                      className="w-full border border-[#bdc3c7] rounded px-2 py-2 text-center text-base font-bold disabled:bg-[#ecf0f1]"
                    />
                  </div>
                </div>

                <div className="text-xs text-[#5d6d7e] text-center">
                  Coste estimado: <strong>{fmtEur(estimatedCost)} €</strong>
                  {estimatedLoan > 0 && (
                    <span className="text-[#2980b9] font-semibold">
                      {' '}
                      (préstamo est.: {fmtEur(estimatedLoan)} €)
                    </span>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={locked}
                  className="w-full bg-[#27ae60] hover:bg-[#219150] disabled:bg-[#95a5a6] text-white font-bold py-2.5 rounded text-sm cursor-pointer disabled:cursor-not-allowed"
                >
                  {myCompany.submitted
                    ? 'Actualizar decisión del turno'
                    : 'Confirmar decisión del turno'}
                </button>
              </>
            )}
          </form>
        )}

        {/* Last Turn Summary */}
        {roomState.lastTurn && (
          <div className="bg-white border border-[#dfe6e9] rounded p-3 text-xs text-[#2c3e50]">
            <div className="font-bold mb-1">
              Último turno resuelto (Año {roomState.lastTurn.anio}):
            </div>
            <div>
              Precios de venta: B {fmtEur(roomState.lastTurn.precio_venta_b)}€ |
              M {fmtEur(roomState.lastTurn.precio_venta_m)}€ | A{' '}
              {fmtEur(roomState.lastTurn.precio_venta_a)}€
            </div>
            <div>
              Mercado: Demanda {fmtEur(roomState.lastTurn.demanda_neta)} |
              Oferta {fmtEur(roomState.lastTurn.oferta_total)} | Ventas{' '}
              {fmtEur(roomState.lastTurn.ventas_total)}
            </div>
            {myCompany?.last_turn && (
              <div className="mt-1 pt-1 border-t border-[#ecf0f1] font-semibold">
                Tu empresa: Vendidas{' '}
                {myCompany.last_turn.vendidas_b +
                  myCompany.last_turn.vendidas_m +
                  myCompany.last_turn.vendidas_a}{' '}
                ({myCompany.last_turn.vendidas_b}B/
                {myCompany.last_turn.vendidas_m}M/
                {myCompany.last_turn.vendidas_a}A) | Beneficio:{' '}
                <span
                  className={
                    myCompany.last_turn.beneficio_neto >= 0
                      ? 'text-[#1e8449]'
                      : 'text-[#c0392b]'
                  }
                >
                  {fmtEur(myCompany.last_turn.beneficio_neto)} €
                </span>{' '}
                ({myCompany.last_turn.rentabilidad_pct.toFixed(1)}%)
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
