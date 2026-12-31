import { useState } from 'react';
import {
  Building2,
  Compass,
  FileEdit,
  Fish,
  FlaskConical,
  Gavel,
  GraduationCap,
  KeyRound,
  ListOrdered,
  Monitor,
  Smartphone,
  SlidersHorizontal,
} from 'lucide-react';
import cardEscapeImg from './assets/images/card_escape_sim_1798289888946.jpg';
import cardFishingImg from './assets/images/card_fishing_sim_1797894363059.jpg';
import cardOrdenImg from './assets/images/card_orden_sim_1798286046482.jpg';
import cardRealEstateImg from './assets/images/card_real_estate_sim_1797894363152.jpg';
import cardRpgImg from './assets/images/card_rpg_sim_1798040292171.jpg';
import cardSubastaImg from './assets/images/card_subasta_sim_1798627552998.jpg';
import { EscapeClient } from './components/escape/EscapeClient';
import { EscapeEditor } from './components/escape/EscapeEditor';
import { EscapeLocal } from './components/escape/EscapeLocal';
import { EscapeServer } from './components/escape/EscapeServer';
import { SubastaClient } from './components/subasta/SubastaClient';
import { SubastaEditor } from './components/subasta/SubastaEditor';
import { SubastaLocal } from './components/subasta/SubastaLocal';
import { SubastaServer } from './components/subasta/SubastaServer';
import { FishingSimulator } from './components/FishingSimulator';
import { OrdenClient } from './components/orden/OrdenClient';
import { OrdenEditor } from './components/orden/OrdenEditor';
import { OrdenLocal } from './components/orden/OrdenLocal';
import { OrdenServer } from './components/orden/OrdenServer';
import { FishingClient } from './components/pesca/FishingClient';
import { FishingServer } from './components/pesca/FishingServer';
import { RealEstateClient } from './components/RealEstateClient';
import { RealEstateServer } from './components/RealEstateServer';
import { RealEstateSimulator } from './components/RealEstateSimulator';
import { RpgClient } from './components/rol/RpgClient';
import { RpgServer } from './components/rol/RpgServer';
import { RpgStoryEditor } from './components/rol/RpgStoryEditor';
import { RpgTestSandbox } from './components/rol/RpgTestSandbox';
import { ProjectorToggleButton } from './components/ProjectorMode';

type SimuladorActivo =
  | 'menu'
  | 'inmobiliario-local'
  | 'inmobiliario-servidor'
  | 'inmobiliario-cliente'
  | 'pesca-local'
  | 'pesca-servidor'
  | 'pesca-cliente'
  | 'rol-editor'
  | 'rol-servidor'
  | 'rol-cliente'
  | 'rol-test'
  | 'orden-servidor'
  | 'orden-cliente'
  | 'orden-editor'
  | 'orden-local'
  | 'escape-servidor'
  | 'escape-cliente'
  | 'escape-editor'
  | 'escape-local'
  | 'subasta-servidor'
  | 'subasta-cliente'
  | 'subasta-editor'
  | 'subasta-local';

function getInitialMode(): SimuladorActivo {
  const params = new URLSearchParams(window.location.search);
  const modo = params.get('modo')?.toLowerCase();
  if (modo === 'pesca-cliente') return 'pesca-cliente';
  if (modo === 'pesca-servidor') return 'pesca-servidor';
  if (modo === 'rol-cliente') return 'rol-cliente';
  if (modo === 'rol-servidor') return 'rol-servidor';
  if (modo === 'rol-editor') return 'rol-editor';
  if (modo === 'rol-test') return 'rol-test';
  if (modo === 'orden-cliente') return 'orden-cliente';
  if (modo === 'orden-servidor') return 'orden-servidor';
  if (modo === 'orden-editor') return 'orden-editor';
  if (modo === 'orden-local') return 'orden-local';
  if (modo === 'escape-cliente') return 'escape-cliente';
  if (modo === 'escape-servidor') return 'escape-servidor';
  if (modo === 'escape-editor') return 'escape-editor';
  if (modo === 'escape-local') return 'escape-local';
  if (modo === 'subasta-cliente') return 'subasta-cliente';
  if (modo === 'subasta-servidor') return 'subasta-servidor';
  if (modo === 'subasta-editor') return 'subasta-editor';
  if (modo === 'subasta-local') return 'subasta-local';
  if (modo === 'cliente' || params.has('sala')) return 'inmobiliario-cliente';
  if (modo === 'servidor') return 'inmobiliario-servidor';
  return 'menu';
}

export function App() {
  const [activo, setActivo] = useState<SimuladorActivo>(getInitialMode);
  const [realEstateImgFailed, setRealEstateImgFailed] = useState(false);
  const [fishingImgFailed, setFishingImgFailed] = useState(false);
  const [rpgImgFailed, setRpgImgFailed] = useState(false);
  const [ordenImgFailed, setOrdenImgFailed] = useState(false);
  const [escapeImgFailed, setEscapeImgFailed] = useState(false);
  const [subastaImgFailed, setSubastaImgFailed] = useState(false);

  if (activo === 'inmobiliario-servidor') {
    return <RealEstateServer onBack={() => setActivo('menu')} />;
  }

  if (activo === 'inmobiliario-cliente') {
    return <RealEstateClient onBack={() => setActivo('menu')} />;
  }

  if (activo === 'inmobiliario-local') {
    return <RealEstateSimulator onBack={() => setActivo('menu')} />;
  }

  if (activo === 'pesca-servidor') {
    return <FishingServer onBack={() => setActivo('menu')} />;
  }

  if (activo === 'pesca-cliente') {
    return <FishingClient onBack={() => setActivo('menu')} />;
  }

  if (activo === 'pesca-local') {
    return <FishingSimulator onBack={() => setActivo('menu')} />;
  }

  if (activo === 'rol-editor') {
    return <RpgStoryEditor onBack={() => setActivo('menu')} />;
  }

  if (activo === 'rol-servidor') {
    return <RpgServer onBack={() => setActivo('menu')} />;
  }

  if (activo === 'rol-cliente') {
    return <RpgClient onBack={() => setActivo('menu')} />;
  }

  if (activo === 'rol-test') {
    return <RpgTestSandbox onBack={() => setActivo('menu')} />;
  }

  if (activo === 'orden-servidor') {
    return <OrdenServer onBack={() => setActivo('menu')} />;
  }

  if (activo === 'orden-cliente') {
    return <OrdenClient onBack={() => setActivo('menu')} />;
  }

  if (activo === 'orden-editor') {
    return <OrdenEditor onBack={() => setActivo('menu')} />;
  }

  if (activo === 'orden-local') {
    return <OrdenLocal onBack={() => setActivo('menu')} />;
  }

  if (activo === 'escape-servidor') {
    return (
      <EscapeServer
        onBack={() => setActivo('menu')}
        onOpenEditor={() => setActivo('escape-editor')}
      />
    );
  }

  if (activo === 'escape-cliente') {
    const sala = new URLSearchParams(window.location.search).get('sala') ?? '';
    return <EscapeClient initialRoomCode={sala} onBack={() => setActivo('menu')} />;
  }

  if (activo === 'escape-editor') {
    return <EscapeEditor onBack={() => setActivo('menu')} />;
  }

  if (activo === 'escape-local') {
    return <EscapeLocal onBack={() => setActivo('menu')} />;
  }

  if (activo === 'subasta-servidor') {
    return (
      <SubastaServer
        onBack={() => setActivo('menu')}
        onOpenEditor={() => setActivo('subasta-editor')}
      />
    );
  }

  if (activo === 'subasta-cliente') {
    const sala = new URLSearchParams(window.location.search).get('sala') ?? '';
    return <SubastaClient initialRoomCode={sala} onBack={() => setActivo('menu')} />;
  }

  if (activo === 'subasta-editor') {
    return <SubastaEditor onBack={() => setActivo('menu')} />;
  }

  if (activo === 'subasta-local') {
    return <SubastaLocal onBack={() => setActivo('menu')} />;
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-[#E2E8F0] px-4 md:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#0F172A] text-white flex items-center justify-center shrink-0">
            <GraduationCap className="w-4.5 h-4.5" />
          </div>
          <span className="text-base font-bold text-[#0F172A] tracking-tight whitespace-nowrap">
            Juegos Educativos
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden sm:inline text-xs text-[#64748B] whitespace-nowrap">
            Simuladores económicos · Dinámicas de aula
          </span>
          <ProjectorToggleButton compactLabel />
        </div>
      </header>

      {/* Main Launcher */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 md:px-8 py-10 md:py-14 flex flex-col justify-center gap-8">
        <div className="max-w-2xl">
          <h1 className="text-3xl md:text-4xl font-bold text-[#0F172A] tracking-tight leading-tight">
            Simuladores para clase
          </h1>
          <p className="text-base text-[#475569] mt-2.5 leading-relaxed">
            Herramientas interactivas de economía, sostenibilidad, rol y
            clasificación multiasignatura diseñadas para proyector y dispositivos
            de alumnos.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          {/* Real Estate Card */}
          <article className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden flex flex-col">
            <div className="relative aspect-video w-full overflow-hidden bg-gradient-to-br from-[#059669]/15 via-[#E2E8F0]/40 to-[#0284C7]/15">
              {realEstateImgFailed ? (
                <div className="w-full h-full flex items-center justify-center text-[#059669]">
                  <Building2 className="w-12 h-12 opacity-70" />
                </div>
              ) : (
                <img
                  src={cardRealEstateImg}
                  alt="Ilustración del Simulador de Mercado Inmobiliario con edificios modernos y gráficas económicas"
                  referrerPolicy="no-referrer"
                  onError={() => setRealEstateImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              )}
            </div>

            <div className="p-6 flex-1 flex flex-col justify-between gap-6">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-[#059669] mb-1.5">
                  <Building2 className="w-3.5 h-3.5" />
                  <span>20 turnos · 100 años · Red de aula</span>
                </div>
                <h2 className="text-xl font-bold text-[#0F172A] tracking-tight">
                  Mercado Inmobiliario
                </h2>
                <p className="text-sm text-[#475569] mt-2 leading-relaxed">
                  Demografía por cohortes, IPC dinámico, eventos
                  macroeconómicos, préstamos bancarios, pirámide de población e
                  informe final detallado en TXT.
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2.5">
                  <button
                    onClick={() => setActivo('inmobiliario-servidor')}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 bg-[#059669] hover:bg-[#047857] text-white font-semibold py-2.5 px-2.5 rounded-xl cursor-pointer text-[13px] transition-colors whitespace-nowrap"
                  >
                    <Monitor className="w-4 h-4 shrink-0" />
                    Profesor (Servidor)
                  </button>
                  <button
                    onClick={() => setActivo('inmobiliario-cliente')}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 bg-[#0284C7] hover:bg-[#0369A1] text-white font-semibold py-2.5 px-2.5 rounded-xl cursor-pointer text-[13px] transition-colors whitespace-nowrap"
                  >
                    <Smartphone className="w-4 h-4 shrink-0" />
                    Alumno (Cliente)
                  </button>
                </div>
                <button
                  onClick={() => setActivo('inmobiliario-local')}
                  className="min-h-[40px] w-full inline-flex items-center justify-center gap-2 bg-white hover:bg-[#F8FAFC] text-[#334155] font-medium py-2 px-4 rounded-xl border border-[#E2E8F0] cursor-pointer text-xs transition-colors"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Abrir en modo local (1 sola pantalla)
                </button>
              </div>
            </div>
          </article>

          {/* Fishing Card */}
          <article className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden flex flex-col">
            <div className="relative aspect-video w-full overflow-hidden bg-gradient-to-br from-[#0284C7]/15 via-[#E2E8F0]/40 to-[#059669]/15">
              {fishingImgFailed ? (
                <div className="w-full h-full flex items-center justify-center text-[#0284C7]">
                  <Fish className="w-12 h-12 opacity-70" />
                </div>
              ) : (
                <img
                  src={cardFishingImg}
                  alt="Ilustración del Simulador de Pesca Escolar con barcos pesqueros y ecosistema marino sostenible"
                  referrerPolicy="no-referrer"
                  onError={() => setFishingImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              )}
            </div>

            <div className="p-6 flex-1 flex flex-col justify-between gap-6">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-[#0284C7] mb-1.5">
                  <Fish className="w-3.5 h-3.5" />
                  <span>12 meses · 3 escenarios · Red de aula</span>
                </div>
                <h2 className="text-xl font-bold text-[#0F172A] tracking-tight">
                  Ecosistema Pesquero
                </h2>
                <p className="text-sm text-[#475569] mt-2 leading-relaxed">
                  Crecimiento logístico, efecto Allee, captura de Baranov,
                  precios dinámicos de flota y pescado, línea de crédito, modo
                  rescate y evolución de la población en vivo.
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2.5">
                  <button
                    onClick={() => setActivo('pesca-servidor')}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 bg-[#0284C7] hover:bg-[#0369A1] text-white font-semibold py-2.5 px-2.5 rounded-xl cursor-pointer text-[13px] transition-colors whitespace-nowrap"
                  >
                    <Monitor className="w-4 h-4 shrink-0" />
                    Profesor (Servidor)
                  </button>
                  <button
                    onClick={() => setActivo('pesca-cliente')}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 bg-[#0F172A] hover:bg-[#1E293B] text-white font-semibold py-2.5 px-2.5 rounded-xl cursor-pointer text-[13px] transition-colors whitespace-nowrap"
                  >
                    <Smartphone className="w-4 h-4 shrink-0" />
                    Alumno (Cliente)
                  </button>
                </div>
                <button
                  onClick={() => setActivo('pesca-local')}
                  className="min-h-[40px] w-full inline-flex items-center justify-center gap-2 bg-white hover:bg-[#F8FAFC] text-[#334155] font-medium py-2 px-4 rounded-xl border border-[#E2E8F0] cursor-pointer text-xs transition-colors"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Abrir en modo local (1 sola pantalla)
                </button>
              </div>
            </div>
          </article>

          {/* RPG Card */}
          <article className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden flex flex-col">
            <div className="relative aspect-video w-full overflow-hidden bg-gradient-to-br from-[#B45309]/15 via-[#E2E8F0]/40 to-[#0F172A]/10">
              {rpgImgFailed ? (
                <div className="w-full h-full flex items-center justify-center text-[#B45309]">
                  <Compass className="w-12 h-12 opacity-70" />
                </div>
              ) : (
                <img
                  src={cardRpgImg}
                  alt="Ilustración de Aventura de Rol en el aula con salas interconectadas y mapa de expedición"
                  referrerPolicy="no-referrer"
                  onError={() => setRpgImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              )}
            </div>

            <div className="p-6 flex-1 flex flex-col justify-between gap-6">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-[#B45309] mb-1.5">
                  <Compass className="w-3.5 h-3.5" />
                  <span>Por equipos · Mapa en vivo · Red de aula</span>
                </div>
                <h2 className="text-xl font-bold text-[#0F172A] tracking-tight">
                  Aventura de Rol
                </h2>
                <p className="text-sm text-[#475569] mt-2 leading-relaxed">
                  Carga tus propias historias en formato JSON con salas y caminos
                  ramificados. Los equipos avanzan como caballero, mago y sanador
                  mientras el profesor sigue su recorrido en tiempo real.
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2.5">
                  <button
                    onClick={() => setActivo('rol-servidor')}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 bg-[#B45309] hover:bg-[#92400E] text-white font-semibold py-2.5 px-2.5 rounded-xl cursor-pointer text-[13px] transition-colors whitespace-nowrap"
                  >
                    <Monitor className="w-4 h-4 shrink-0" />
                    Profesor (Servidor)
                  </button>
                  <button
                    onClick={() => setActivo('rol-cliente')}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 bg-[#0F172A] hover:bg-[#1E293B] text-white font-semibold py-2.5 px-2.5 rounded-xl cursor-pointer text-[13px] transition-colors whitespace-nowrap"
                  >
                    <Smartphone className="w-4 h-4 shrink-0" />
                    Alumno (Cliente)
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2">
                  <button
                    onClick={() => setActivo('rol-editor')}
                    className="min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 bg-white hover:bg-[#F8FAFC] text-[#334155] font-medium py-2 px-3 rounded-xl border border-[#E2E8F0] cursor-pointer text-xs transition-colors whitespace-nowrap"
                  >
                    <FileEdit className="w-3.5 h-3.5 shrink-0" />
                    Creador (.json)
                  </button>
                  <button
                    onClick={() => setActivo('rol-test')}
                    className="min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 bg-[#FFFBEB] hover:bg-[#FEF3C7] text-[#92400E] font-semibold py-2 px-3 rounded-xl border border-[#FDE68A] cursor-pointer text-xs transition-colors whitespace-nowrap"
                  >
                    <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                    Probar app (Demo)
                  </button>
                </div>
              </div>
            </div>
          </article>

          {/* Línea de Orden y Conexiones Card */}
          <article className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden flex flex-col">
            <div className="relative aspect-video w-full overflow-hidden bg-gradient-to-br from-[#4F46E5]/15 via-[#E2E8F0]/40 to-[#059669]/15">
              {ordenImgFailed ? (
                <div className="w-full h-full flex items-center justify-center text-[#4F46E5]">
                  <ListOrdered className="w-12 h-12 opacity-70" />
                </div>
              ) : (
                <img
                  src={cardOrdenImg}
                  alt="Ilustración de Línea de Orden y Conexiones con tarjetas de secuencia, categorías y arcos de causa y efecto"
                  referrerPolicy="no-referrer"
                  onError={() => setOrdenImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              )}
            </div>

            <div className="p-6 flex-1 flex flex-col justify-between gap-6">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-[#4F46E5] mb-1.5">
                  <ListOrdered className="w-3.5 h-3.5" />
                  <span>Multiasignatura · JSON / CSV · Red de aula</span>
                </div>
                <h2 className="text-xl font-bold text-[#0F172A] tracking-tight">
                  Línea de Orden y Conexiones
                </h2>
                <p className="text-sm text-[#475569] mt-2 leading-relaxed">
                  Ordena secuencias, clasifica conceptos y conecta causa–efecto
                  en vivo para Lengua, Mates, Inglés, Geografía, Historia,
                  Física, Química y Filosofía, con superposición en el proyector.
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    onClick={() => setActivo('orden-servidor')}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 bg-[#4F46E5] hover:bg-[#4338CA] text-white font-semibold py-2.5 px-2.5 rounded-xl cursor-pointer text-[13px] transition-colors whitespace-nowrap"
                  >
                    <Monitor className="w-4 h-4 shrink-0" />
                    Profesor (Servidor)
                  </button>
                  <button
                    onClick={() => setActivo('orden-cliente')}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 bg-[#0F172A] hover:bg-[#1E293B] text-white font-semibold py-2.5 px-2.5 rounded-xl cursor-pointer text-[13px] transition-colors whitespace-nowrap"
                  >
                    <Smartphone className="w-4 h-4 shrink-0" />
                    Alumno (Cliente)
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    onClick={() => setActivo('orden-editor')}
                    className="min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 bg-white hover:bg-[#F8FAFC] text-[#334155] font-medium py-2 px-3 rounded-xl border border-[#E2E8F0] cursor-pointer text-xs transition-colors whitespace-nowrap"
                  >
                    <FileEdit className="w-3.5 h-3.5 shrink-0" />
                    Creador (.json / .csv)
                  </button>
                  <button
                    onClick={() => setActivo('orden-local')}
                    className="min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 bg-[#EEF2FF] hover:bg-[#E0E7FF] text-[#3730A3] font-semibold py-2 px-3 rounded-xl border border-[#C7D2FE] cursor-pointer text-xs transition-colors whitespace-nowrap"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                    Practicar (1 pantalla)
                  </button>
                </div>
              </div>
            </div>
          </article>

          {/* Sala de Escape (Escape Room Modular) Card */}
          <article className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden flex flex-col">
            <div className="relative aspect-video w-full overflow-hidden bg-gradient-to-br from-[#0D9488]/20 via-[#E2E8F0]/40 to-[#0F172A]/15">
              {escapeImgFailed ? (
                <div className="w-full h-full flex items-center justify-center text-[#0D9488]">
                  <KeyRound className="w-12 h-12 opacity-70" />
                </div>
              ) : (
                <img
                  src={cardEscapeImg}
                  alt="Ilustración de Sala de Escape Modular con candados, engranajes y planos de aula"
                  referrerPolicy="no-referrer"
                  onError={() => setEscapeImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              )}
            </div>

            <div className="p-6 flex-1 flex flex-col justify-between gap-6">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-[#0F766E] mb-1.5">
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>2–20 candados · 8 tipos de prueba · Red de aula</span>
                </div>
                <h2 className="text-xl font-bold text-[#0F172A] tracking-tight">
                  Sala de Escape (Escape Room)
                </h2>
                <p className="text-sm text-[#475569] mt-2 leading-relaxed">
                  Cadenas de hasta 20 candados de código, palabra clave, cálculo
                  numérico, opción y selección múltiple, completar huecos,
                  secuencia y conexiones para cualquier asignatura, con mapa de
                  progreso y avisos en vivo.
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    onClick={() => setActivo('escape-servidor')}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold py-2.5 px-2.5 rounded-xl cursor-pointer text-[13px] transition-colors whitespace-nowrap"
                  >
                    <Monitor className="w-4 h-4 shrink-0" />
                    Profesor (Servidor)
                  </button>
                  <button
                    onClick={() => setActivo('escape-cliente')}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 bg-[#0F172A] hover:bg-[#1E293B] text-white font-semibold py-2.5 px-2.5 rounded-xl cursor-pointer text-[13px] transition-colors whitespace-nowrap"
                  >
                    <Smartphone className="w-4 h-4 shrink-0" />
                    Alumno (Cliente)
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    onClick={() => setActivo('escape-editor')}
                    className="min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 bg-white hover:bg-[#F8FAFC] text-[#334155] font-medium py-2 px-3 rounded-xl border border-[#E2E8F0] cursor-pointer text-xs transition-colors whitespace-nowrap"
                  >
                    <FileEdit className="w-3.5 h-3.5 shrink-0" />
                    Creador (.json)
                  </button>
                  <button
                    onClick={() => setActivo('escape-local')}
                    className="min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 bg-[#F0FDFA] hover:bg-[#CCFBF1] text-[#115E59] font-semibold py-2 px-3 rounded-xl border border-[#99F6E4] cursor-pointer text-xs transition-colors whitespace-nowrap"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                    Practicar (1 pantalla)
                  </button>
                </div>
              </div>
            </div>
          </article>

          {/* Subasta del Conocimiento Card */}
          <article className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden flex flex-col">
            <div className="relative aspect-video w-full overflow-hidden bg-gradient-to-br from-[#9F1239]/15 via-[#E2E8F0]/40 to-[#0F172A]/10">
              {subastaImgFailed ? (
                <div className="w-full h-full flex items-center justify-center text-[#9F1239]">
                  <Gavel className="w-12 h-12 opacity-70" />
                </div>
              ) : (
                <img
                  src={cardSubastaImg}
                  alt="Ilustración de Subasta del Conocimiento con mazo de madera, sobres de pistas cerrados y balanza"
                  referrerPolicy="no-referrer"
                  onError={() => setSubastaImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              )}
            </div>

            <div className="p-6 flex-1 flex flex-col justify-between gap-6">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-[#9F1239] mb-1.5">
                  <Gavel className="w-3.5 h-3.5" />
                  <span>Puja ciega · 4 clasificaciones · Red de aula</span>
                </div>
                <h2 className="text-xl font-bold text-[#0F172A] tracking-tight">
                  Subasta del Conocimiento
                </h2>
                <p className="text-sm text-[#475569] mt-2 leading-relaxed">
                  Todos los lotes salen a la vez en puja a ciegas: decide entre datos
                  obvios caros o pistas indirectas baratas, resuelve solo con lo ganado
                  y compite en dinero, aciertos, rentabilidad media y ranking global.
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    onClick={() => setActivo('subasta-servidor')}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 bg-[#9F1239] hover:bg-[#881337] text-white font-semibold py-2.5 px-2.5 rounded-xl cursor-pointer text-[13px] transition-colors whitespace-nowrap"
                  >
                    <Monitor className="w-4 h-4 shrink-0" />
                    Profesor (Servidor)
                  </button>
                  <button
                    onClick={() => setActivo('subasta-cliente')}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 bg-[#0F172A] hover:bg-[#1E293B] text-white font-semibold py-2.5 px-2.5 rounded-xl cursor-pointer text-[13px] transition-colors whitespace-nowrap"
                  >
                    <Smartphone className="w-4 h-4 shrink-0" />
                    Alumno (Cliente)
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    onClick={() => setActivo('subasta-editor')}
                    className="min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 bg-white hover:bg-[#F8FAFC] text-[#334155] font-medium py-2 px-3 rounded-xl border border-[#E2E8F0] cursor-pointer text-xs transition-colors whitespace-nowrap"
                  >
                    <FileEdit className="w-3.5 h-3.5 shrink-0" />
                    Creador (.json / .csv)
                  </button>
                  <button
                    onClick={() => setActivo('subasta-local')}
                    className="min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 bg-[#FFF1F2] hover:bg-[#FFE4E6] text-[#881337] font-semibold py-2 px-3 rounded-xl border border-[#FECDD3] cursor-pointer text-xs transition-colors whitespace-nowrap"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                    Practicar (1 pantalla)
                  </button>
                </div>
              </div>
            </div>
          </article>
        </div>
      </main>
    </div>
  );
}

export default App;
