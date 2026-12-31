import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { Monitor } from 'lucide-react';
import {
  PROJECTOR_STORAGE_KEY,
  applyProjectorModeToDocument,
  readStoredProjectorMode,
  writeStoredProjectorMode,
} from '../projectorModeCore';

interface ProjectorContextValue {
  projectorMode: boolean;
  setProjectorMode: (next: boolean | ((prev: boolean) => boolean)) => void;
  toggleProjectorMode: () => void;
}

const ProjectorContext = createContext<ProjectorContextValue | null>(null);

function getBrowserStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function ProjectorProvider({ children }: { children: ReactNode }) {
  const [projectorMode, setProjectorModeState] = useState<boolean>(() =>
    readStoredProjectorMode(getBrowserStorage()),
  );

  useEffect(() => {
    applyProjectorModeToDocument(projectorMode);
    writeStoredProjectorMode(getBrowserStorage(), projectorMode);
  }, [projectorMode]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === PROJECTOR_STORAGE_KEY) {
        setProjectorModeState(event.newValue === '1');
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setProjectorMode = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      setProjectorModeState((prev) => (typeof next === 'function' ? next(prev) : next));
    },
    [],
  );

  const toggleProjectorMode = useCallback(() => {
    setProjectorModeState((prev) => !prev);
  }, []);

  return (
    <ProjectorContext.Provider
      value={{ projectorMode, setProjectorMode, toggleProjectorMode }}
    >
      {children}
    </ProjectorContext.Provider>
  );
}

export function useProjectorMode(): ProjectorContextValue {
  const ctx = useContext(ProjectorContext);
  if (!ctx) {
    throw new Error('useProjectorMode debe usarse dentro de ProjectorProvider.');
  }
  return ctx;
}

export function ProjectorToggleButton({
  className = '',
  compactLabel = false,
}: {
  className?: string;
  compactLabel?: boolean;
}) {
  const { projectorMode, toggleProjectorMode } = useProjectorMode();

  return (
    <button
      type="button"
      data-projector-toggle="true"
      aria-pressed={projectorMode}
      aria-label={
        projectorMode ? 'Desactivar modo proyector' : 'Activar modo proyector'
      }
      onClick={toggleProjectorMode}
      title="Alternar modo proyector de alto contraste"
      className={`min-h-[36px] inline-flex items-center justify-center gap-1.5 border text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
        projectorMode
          ? 'bg-[#38BDF8] text-[#020617] border-[#38BDF8] hover:bg-[#7DD3FC]'
          : 'bg-white hover:bg-[#F8FAFC] text-[#0F172A] border-[#E2E8F0]'
      } ${className}`}
    >
      <Monitor className="w-3.5 h-3.5 shrink-0" />
      <span className={compactLabel ? 'hidden sm:inline' : 'hidden md:inline'}>
        {projectorMode ? 'Proyector activo' : 'Modo proyector'}
      </span>
    </button>
  );
}
