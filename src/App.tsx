import { useState } from 'react';
import { FishingSimulator } from './components/FishingSimulator';
import { RealEstateClient } from './components/RealEstateClient';
import { RealEstateServer } from './components/RealEstateServer';
import { RealEstateSimulator } from './components/RealEstateSimulator';

type SimuladorActivo =
  | 'menu'
  | 'inmobiliario-local'
  | 'inmobiliario-servidor'
  | 'inmobiliario-cliente'
  | 'pesca';

function getInitialMode(): SimuladorActivo {
  const params = new URLSearchParams(window.location.search);
  const modo = params.get('modo')?.toLowerCase();
  if (modo === 'cliente' || params.has('sala')) return 'inmobiliario-cliente';
  if (modo === 'servidor') return 'inmobiliario-servidor';
  return 'menu';
}

export function App() {
  const [activo, setActivo] = useState<SimuladorActivo>(getInitialMode);

  if (activo === 'inmobiliario-servidor') {
    return <RealEstateServer onBack={() => setActivo('menu')} />;
  }

  if (activo === 'inmobiliario-cliente') {
    return <RealEstateClient onBack={() => setActivo('menu')} />;
  }

  if (activo === 'inmobiliario-local') {
    return <RealEstateSimulator onBack={() => setActivo('menu')} />;
  }

  if (activo === 'pesca') {
    return <FishingSimulator onBack={() => setActivo('menu')} />;
  }

  return (
    <div className="min-h-screen bg-[#f4f6f9] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-3xl text-center">
        <h1 className="text-3xl font-bold text-[#2c3e50] mb-2">
          Juegos Educativos
        </h1>
        <p className="text-sm md:text-base text-[#5d6d7e] mb-8">
          Colección de simuladores económicos y de gestión orientados a entornos
          educativos.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-left">
          <div className="bg-white border border-[#dfe6e9] rounded shadow-sm p-6 flex flex-col justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-[#2c3e50] mb-2">
                🏢 Simulador de Mercado Inmobiliario
              </h2>
              <p className="text-sm text-[#5d6d7e] leading-relaxed">
                Simulación por turnos quinquenales (hasta 20 turnos / 100 años
                desde 2025) con demografía por cohortes, IPC dinámico, eventos
                macroeconómicos, préstamos bancarios, pirámide demográfica e
                informe final en TXT.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => setActivo('inmobiliario-servidor')}
                className="w-full bg-[#27ae60] hover:bg-[#219150] text-white font-bold py-2.5 px-4 rounded cursor-pointer text-sm"
              >
                🖥️ Modo Servidor (Profesor)
              </button>
              <button
                onClick={() => setActivo('inmobiliario-cliente')}
                className="w-full bg-[#2980b9] hover:bg-[#1f618d] text-white font-bold py-2.5 px-4 rounded cursor-pointer text-sm"
              >
                📱 Modo Cliente (Alumno)
              </button>
              <button
                onClick={() => setActivo('inmobiliario-local')}
                className="w-full bg-[#ecf0f1] hover:bg-[#dce2e6] text-[#2c3e50] font-semibold py-2 px-4 rounded border border-[#bdc3c7] cursor-pointer text-xs"
              >
                Abrir en modo local (1 pantalla)
              </button>
            </div>
          </div>

          <div className="bg-white border border-[#dfe6e9] rounded shadow-sm p-6 flex flex-col justify-between">
            <div>
              <h2 className="text-lg font-bold text-[#2980b9] mb-2">
                🎣 Simulador de Pesca Escolar
              </h2>
              <p className="text-sm text-[#5d6d7e] leading-relaxed mb-4">
                Simulación mensual (12 meses) con crecimiento logístico, efecto
                Allee, captura exponencial de Baranov, tres escenarios de
                dificultad, precios dinámicos de flota y pescado, línea de
                crédito, modo rescate y gráfica en tiempo real.
              </p>
            </div>
            <button
              onClick={() => setActivo('pesca')}
              className="w-full bg-[#2980b9] hover:bg-[#1f618d] text-white font-bold py-2.5 px-4 rounded cursor-pointer"
            >
              Abrir Simulador de Pesca
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
