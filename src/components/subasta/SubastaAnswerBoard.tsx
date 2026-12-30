import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Send } from 'lucide-react';
import type {
  SubastaPublicRoundMetaDTO,
  SubastaSubmission,
} from '../../subasta/protocol';

interface SubastaAnswerBoardProps {
  round: SubastaPublicRoundMetaDTO;
  disabled?: boolean;
  highContrast?: boolean;
  initialSummary?: string | null;
  submitLabel?: string;
  onSubmit: (submission: SubastaSubmission) => void;
}

export function SubastaAnswerBoard({
  round,
  disabled = false,
  highContrast = false,
  submitLabel,
  onSubmit,
}: SubastaAnswerBoardProps) {
  const [choiceId, setChoiceId] = useState('');
  const [multiIds, setMultiIds] = useState<string[]>([]);
  const [textValue, setTextValue] = useState('');
  const [fillValues, setFillValues] = useState<string[]>([]);
  const [orderedIds, setOrderedIds] = useState<string[]>([]);
  const [matchLinks, setMatchLinks] = useState<Record<string, string>>({});
  const [manualNote, setManualNote] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setChoiceId('');
    setMultiIds([]);
    setTextValue('');
    setFillValues(Array.from({ length: round.blankCount ?? 0 }, () => ''));
    setOrderedIds((round.items ?? []).map((it) => it.id));
    setMatchLinks({});
    setManualNote('');
    setLocalError(null);
  }, [round.id, round.blankCount, round.items]);

  const cardSurface = highContrast
    ? 'bg-[#1E293B] border-[#475569] text-white'
    : 'bg-white border-[#E2E8F0] text-[#0F172A]';
  const mutedText = highContrast ? 'text-[#CBD5E1]' : 'text-[#475569]';
  const inputCls = highContrast
    ? 'bg-[#0F172A] border-[#64748B] text-white placeholder:text-[#94A3B8]'
    : 'bg-white border-[#CBD5E1] text-[#0F172A] placeholder:text-[#94A3B8]';

  const moveOrderItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= orderedIds.length) return;
    const next = [...orderedIds];
    [next[index], next[target]] = [next[target], next[index]];
    setOrderedIds(next);
  };

  const toggleMulti = (id: string) => {
    setMultiIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSend = () => {
    setLocalError(null);
    switch (round.type) {
      case 'choice':
        if (!choiceId) {
          setLocalError('Selecciona una opción antes de enviar.');
          return;
        }
        onSubmit({ type: 'choice', optionId: choiceId });
        return;
      case 'multiselect':
        if (multiIds.length === 0) {
          setLocalError('Marca al menos una opción antes de enviar.');
          return;
        }
        onSubmit({ type: 'multiselect', optionIds: multiIds });
        return;
      case 'number':
        if (!textValue.trim()) {
          setLocalError('Introduce un valor numérico.');
          return;
        }
        onSubmit({ type: 'number', value: textValue.trim() });
        return;
      case 'word':
        if (!textValue.trim()) {
          setLocalError('Escribe tu respuesta antes de enviar.');
          return;
        }
        onSubmit({ type: 'word', value: textValue.trim() });
        return;
      case 'fill':
        if (fillValues.some((v) => !v.trim())) {
          setLocalError('Rellena todos los huecos antes de enviar.');
          return;
        }
        onSubmit({ type: 'fill', values: fillValues.map((v) => v.trim()) });
        return;
      case 'order':
        onSubmit({ type: 'order', orderedIds });
        return;
      case 'match': {
        const leftItems = round.leftItems ?? [];
        if (leftItems.some((l) => !matchLinks[l.id])) {
          setLocalError('Conecta todas las parejas antes de enviar.');
          return;
        }
        onSubmit({ type: 'match', links: matchLinks });
        return;
      }
      case 'manual':
        onSubmit({ type: 'manual', note: manualNote.trim(), ready: true });
        return;
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {round.type === 'choice' && (
        <div className="grid grid-cols-1 gap-2.5" role="radiogroup" aria-label="Opciones de respuesta">
          {(round.options ?? []).map((opt) => {
            const active = choiceId === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabled}
                role="radio"
                aria-checked={active}
                onClick={() => setChoiceId(opt.id)}
                className={`min-h-[48px] w-full text-left px-4 py-3 rounded-xl border transition-colors flex items-center justify-between gap-3 cursor-pointer disabled:opacity-60 ${
                  active
                    ? 'border-[#9F1239] bg-[#FFF1F2] text-[#881337] font-semibold'
                    : `${cardSurface} hover:border-[#9F1239]/50`
                }`}
              >
                <span>{opt.label}</span>
                {active && <Check className="w-4 h-4 shrink-0 text-[#9F1239]" />}
              </button>
            );
          })}
        </div>
      )}

      {round.type === 'multiselect' && (
        <div className="flex flex-col gap-2.5">
          {round.expectedCountHint ? (
            <p className={`text-xs ${mutedText}`}>
              Selecciona las opciones correctas (pista: hay {round.expectedCountHint} correctas).
            </p>
          ) : null}
          {(round.options ?? []).map((opt) => {
            const active = multiIds.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => toggleMulti(opt.id)}
                className={`min-h-[48px] w-full text-left px-4 py-3 rounded-xl border transition-colors flex items-center justify-between gap-3 cursor-pointer disabled:opacity-60 ${
                  active
                    ? 'border-[#9F1239] bg-[#FFF1F2] text-[#881337] font-semibold'
                    : `${cardSurface} hover:border-[#9F1239]/50`
                }`}
              >
                <span>{opt.label}</span>
                <span
                  className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
                    active
                      ? 'bg-[#9F1239] border-[#9F1239] text-white'
                      : 'border-[#CBD5E1]'
                  }`}
                >
                  {active && <Check className="w-3.5 h-3.5" />}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {round.type === 'number' && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`sub-num-${round.id}`} className={`text-sm font-medium ${mutedText}`}>
            Respuesta numérica{round.unit ? ` (${round.unit})` : ''}
          </label>
          <div className="flex items-center gap-2">
            <input
              id={`sub-num-${round.id}`}
              type="text"
              inputMode="decimal"
              disabled={disabled}
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSend();
              }}
              placeholder={round.placeholder || 'Ejemplo: 12,5'}
              className={`min-h-[48px] flex-1 px-4 rounded-xl border text-base font-mono tabular-nums ${inputCls}`}
            />
            {round.unit && (
              <span className={`text-sm font-mono font-medium shrink-0 ${mutedText}`}>
                {round.unit}
              </span>
            )}
          </div>
        </div>
      )}

      {round.type === 'word' && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`sub-word-${round.id}`} className={`text-sm font-medium ${mutedText}`}>
            Palabra o término clave
          </label>
          <input
            id={`sub-word-${round.id}`}
            type="text"
            disabled={disabled}
            value={textValue}
            onChange={(e) => setTextValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSend();
            }}
            placeholder={round.placeholder || 'Escribe tu respuesta...'}
            className={`min-h-[48px] w-full px-4 rounded-xl border text-base ${inputCls}`}
          />
        </div>
      )}

      {round.type === 'fill' && (
        <div className={`p-4 rounded-xl border leading-loose text-base ${cardSurface}`}>
          {(round.segments ?? []).map((seg, idx) => (
            <span key={idx}>
              {seg}
              {idx < (round.blankCount ?? 0) && (
                <input
                  type="text"
                  disabled={disabled}
                  aria-label={`Hueco ${idx + 1}`}
                  value={fillValues[idx] ?? ''}
                  onChange={(e) => {
                    const next = [...fillValues];
                    next[idx] = e.target.value;
                    setFillValues(next);
                  }}
                  placeholder={`hueco ${idx + 1}`}
                  className={`mx-1.5 my-1 px-2.5 py-1 rounded-lg border text-sm font-medium w-40 inline-block ${inputCls}`}
                />
              )}
            </span>
          ))}
        </div>
      )}

      {round.type === 'order' && (
        <div className="flex flex-col gap-2">
          <p className={`text-xs ${mutedText}`}>
            Usa las flechas para colocar los elementos en el orden correcto.
          </p>
          {orderedIds.map((id, idx) => {
            const item = (round.items ?? []).find((it) => it.id === id);
            if (!item) return null;
            return (
              <div
                key={id}
                className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${cardSurface}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#9F1239] w-6 text-center shrink-0">
                    {idx + 1}.
                  </span>
                  <span className="text-sm font-medium">{item.label}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={disabled || idx === 0}
                    aria-label={`Subir ${item.label}`}
                    onClick={() => moveOrderItem(idx, -1)}
                    className="w-10 h-10 rounded-lg border border-[#CBD5E1] flex items-center justify-center hover:bg-[#F1F5F9] disabled:opacity-40 cursor-pointer text-[#334155] bg-white"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled || idx === orderedIds.length - 1}
                    aria-label={`Bajar ${item.label}`}
                    onClick={() => moveOrderItem(idx, 1)}
                    className="w-10 h-10 rounded-lg border border-[#CBD5E1] flex items-center justify-center hover:bg-[#F1F5F9] disabled:opacity-40 cursor-pointer text-[#334155] bg-white"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {round.type === 'match' && (
        <div className="flex flex-col gap-3">
          {(round.leftItems ?? []).map((left) => (
            <div
              key={left.id}
              className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${cardSurface}`}
            >
              <label htmlFor={`match-${left.id}`} className="text-sm font-medium flex-1">
                {left.label}
              </label>
              <select
                id={`match-${left.id}`}
                disabled={disabled}
                value={matchLinks[left.id] ?? ''}
                onChange={(e) =>
                  setMatchLinks((prev) => ({ ...prev, [left.id]: e.target.value }))
                }
                className={`min-h-[44px] sm:w-56 px-3 rounded-lg border text-sm ${inputCls}`}
              >
                <option value="">Selecciona pareja...</option>
                {(round.rightItems ?? []).map((right) => (
                  <option key={right.id} value={right.id}>
                    {right.label}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}

      {round.type === 'manual' && (
        <div className="flex flex-col gap-3">
          <div className={`p-4 rounded-xl border text-sm leading-relaxed ${highContrast ? 'bg-[#1E293B] border-[#64748B] text-[#E2E8F0]' : 'bg-[#FFF1F2] border-[#FECDD3] text-[#881337]'}`}>
            <p className="font-semibold mb-1">Evaluación presencial del profesor</p>
            <p>
              Este reto no se corrige automáticamente. Preparad vuestra respuesta fuera
              de la aplicación y pulsad el botón cuando estéis listos para que el profesor
              os evalúe.
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`sub-man-${round.id}`} className={`text-sm font-medium ${mutedText}`}>
              Nota breve para el profesor (opcional)
            </label>
            <textarea
              id={`sub-man-${round.id}`}
              rows={2}
              disabled={disabled}
              value={manualNote}
              onChange={(e) => setManualNote(e.target.value)}
              placeholder={round.placeholder || 'Ejemplo: «Listos para exponer en mesa 2»'}
              className={`w-full px-3.5 py-2.5 rounded-xl border text-sm ${inputCls}`}
            />
          </div>
        </div>
      )}

      {localError && (
        <p role="alert" className="text-sm font-medium text-[#BE123C]">
          {localError}
        </p>
      )}

      <button
        type="button"
        disabled={disabled}
        onClick={handleSend}
        className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 bg-[#9F1239] hover:bg-[#881337] text-white font-semibold py-2.5 px-5 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
      >
        <Send className="w-4 h-4 shrink-0" />
        {submitLabel ??
          (round.type === 'manual'
            ? 'Marcar como listo para revisión'
            : 'Enviar respuesta')}
      </button>
    </div>
  );
}
