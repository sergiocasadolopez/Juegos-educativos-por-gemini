import { useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { loadSoundMuted, playRpgSound, setSoundMuted } from '../../rol/soundEngine';

interface SoundToggleButtonProps {
  compact?: boolean;
  className?: string;
}

export function SoundToggleButton({ compact = false, className = '' }: SoundToggleButtonProps) {
  const [muted, setMuted] = useState<boolean>(() => loadSoundMuted());

  const handleToggle = () => {
    const next = !muted;
    setMuted(next);
    setSoundMuted(next);
    if (!next) {
      playRpgSound('vote', true);
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-pressed={!muted}
      aria-label={muted ? 'Activar efectos de sonido' : 'Silenciar efectos de sonido'}
      title={muted ? 'Activar sonido' : 'Silenciar sonido'}
      className={`min-h-[36px] px-2.5 inline-flex items-center gap-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
        muted
          ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#64748B] hover:bg-[#F1F5F9]'
          : 'bg-white border-[#CBD5E1] text-[#0F172A] hover:bg-[#F8FAFC]'
      } ${className}`}
    >
      {muted ? (
        <VolumeX className="w-3.5 h-3.5 shrink-0 text-[#94A3B8]" />
      ) : (
        <Volume2 className="w-3.5 h-3.5 shrink-0 text-[#059669]" />
      )}
      {!compact && <span className="hidden sm:inline">{muted ? 'Sonido off' : 'Sonido on'}</span>}
    </button>
  );
}
