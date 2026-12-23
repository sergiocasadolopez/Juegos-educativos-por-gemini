import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { CLASS_DEFINITIONS } from '../../rol/classes';
import { MAX_CHAT_LENGTH, type TeamChatMessage } from '../../rol/silenceGames';

interface TeamChatPanelProps {
  messages: TeamChatMessage[];
  currentStudentId: string;
  onSendMessage: (text: string) => void;
  disabled?: boolean;
  compact?: boolean;
  teamName?: string;
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function TeamChatPanel({
  messages,
  currentStudentId,
  onSendMessage,
  disabled = false,
  compact = false,
  teamName,
}: TeamChatPanelProps) {
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled) return;
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendMessage(trimmed.slice(0, MAX_CHAT_LENGTH));
    setDraft('');
  };

  return (
    <div
      data-testid={`team-chat-${currentStudentId}`}
      className={`border border-[#E2E8F0] rounded-xl bg-[#F8FAFC] flex flex-col overflow-hidden ${
        compact ? '' : 'bg-white rounded-2xl'
      }`}
    >
      <div
        className={`px-3 py-1.5 border-b border-[#E2E8F0] bg-white flex items-center justify-between gap-2 ${
          compact ? 'text-[11px]' : 'text-xs py-2.5 px-4'
        }`}
      >
        <span className="inline-flex items-center gap-1.5 font-bold text-[#0F172A]">
          <MessageSquare className={compact ? 'w-3.5 h-3.5 text-[#0284C7]' : 'w-4 h-4 text-[#0284C7]'} />
          Chat del equipo{teamName ? ` · ${teamName}` : ''}
        </span>
        <span className="text-[10px] text-[#64748B]">Solo tu equipo</span>
      </div>

      <div
        ref={listRef}
        className={`overflow-y-auto px-2.5 py-2 space-y-1.5 ${
          compact ? 'h-24' : 'max-h-52 min-h-[110px]'
        }`}
      >
        {messages.length === 0 ? (
          <p className="text-[11px] text-[#94A3B8] text-center py-4">
            Prohibido hablar en voz alta. Escribid aquí para coordinaros.
          </p>
        ) : (
          messages.map((m) => {
            const isMe = m.senderId === currentStudentId;
            const roleDef = CLASS_DEFINITIONS[m.senderRole];
            return (
              <div
                key={m.id}
                className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
              >
                <div className="flex items-center gap-1 text-[10px] text-[#64748B] px-1">
                  <span className="font-semibold" style={{ color: roleDef.accent }}>
                    {isMe ? 'Tú' : m.senderName}
                  </span>
                  <span className="font-mono">{formatTime(m.timestamp)}</span>
                </div>
                <div
                  className={`max-w-[90%] px-2.5 py-1 rounded-xl text-[11px] leading-snug break-words ${
                    isMe
                      ? 'bg-[#0F172A] text-white rounded-br-sm'
                      : 'bg-white border border-[#E2E8F0] text-[#1E293B] rounded-bl-sm'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            );
          })
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-2 border-t border-[#E2E8F0] bg-white flex items-center gap-1.5"
      >
        <input
          type="text"
          value={draft}
          disabled={disabled}
          maxLength={MAX_CHAT_LENGTH}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Escribe al equipo…"
          aria-label="Mensaje para el chat del equipo"
          className="flex-1 min-w-0 border border-[#CBD5E1] rounded-lg px-2.5 py-1.5 text-[11px] bg-white text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0284C7]"
        />
        <button
          type="submit"
          disabled={disabled || !draft.trim()}
          aria-label="Enviar mensaje al equipo"
          className="px-2.5 py-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:bg-[#CBD5E1] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed shrink-0"
        >
          <Send className="w-3 h-3" />
        </button>
      </form>
    </div>
  );
}
