import { useState } from 'react';
import {
  Building2,
  Compass,
  FileEdit,
  Fish,
  FlaskConical,
  GraduationCap,
  Monitor,
  Smartphone,
  SlidersHorizontal,
} from 'lucide-react';
import cardFishingImg from './assets/images/card_fishing_sim_1797894363059.jpg';
import cardRealEstateImg from './assets/images/card_real_estate_sim_1797894363152.jpg';
import cardRpgImg from './assets/images/card_rpg_sim_1798040292171.jpg';
import { FishingSimulator } from './components/FishingSimulator';
import { FishingClient } from './components/pesca/FishingClient';
import { FishingServer } from './components/pesca/FishingServer';
import { RealEstateClient } from './components/RealEstateClient';
import { RealEstateServer } from './components/RealEstateServer';
import { RealEstateSimulator } from './components/RealEstateSimulator';
import { RpgClient } from './components/rol/RpgClient';
import { RpgServer } from './components/rol/RpgServer';
import { RpgStoryEditor } from './components/rol/RpgStoryEditor';
import { RpgTestSandbox } from './components/rol/RpgTestSandbox';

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
  | 'rol-test';

function getInitialMode(): SimuladorActivo {
  const params = new URLSearchParams(window.location.search);
  const modo = params.get('modo')?.toLowerCase();
  if (modo === 'pesca-cliente') return 'pesca-cliente';
  if (modo === 'pesca-servidor') return 'pesca-servidor';
  if (modo === 'rol-cliente') return 'rol-cliente';
  if (modo === 'rol-servidor') return 'rol-servidor';
  if (modo === 'rol-editor') return 'rol-editor';
  if (modo === 'rol-test') return 'rol-test';
  if (modo === 'cliente' || params.has('sala')) return 'inmobiliario-cliente';
  if (modo === 'servidor') return 'inmobiliario-servidor';
  return 'menu';
}

export function App() {
  const [activo, setActivo] = useState<SimuladorActivo>(getInitialMode);
  const [realEstateImgFailed, setRealEstateImgFailed] = useState(false);
  const [fishingImgFailed, setFishingImgFailed] = useState(false);
  const [rpgImgFailed, setRpgImgFailed] = useState(false);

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
        <span className="hidden sm:inline text-xs text-[#64748B] whitespace-nowrap">
          Simuladores económicos · Dinámicas de aula
        </span>
      </header>

      {/* Main Launcher */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 md:px-8 py-10 md:py-14 flex flex-col justify-center gap-8">
        <div className="max-w-2xl">
          <h1 className="text-3xl md:text-4xl font-bold text-[#0F172A] tracking-tight leading-tight">
            Simuladores para clase
          </h1>
          <p className="text-base text-[#475569] mt-2.5 leading-relaxed">
            Herramientas interactivas de economía, sostenibilidad y rol diseñadas
            para proyector y dispositivos de alumnos.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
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
        </div>
      </main>
    </div>
  );
}

export default App;
