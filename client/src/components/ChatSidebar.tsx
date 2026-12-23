import React, { useEffect, useRef, useState } from 'react';
import { Send, MessageSquare } from 'lucide-react';
import { useSocket } from '../context/SocketContext';

const TEAM_TEXT_COLOR: Record<string, string> = {
  gold: 'text-amber-400',
  cyan: 'text-sky-400',
  red: 'text-rose-400',
  blue: 'text-blue-400',
  system: 'text-slate-400 italic',
};

export const ChatSidebar: React.FC = () => {
  const { room, sendChat } = useSocket();
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [room?.chat.length]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    sendChat(input);
    setInput('');
  };

  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-800 bg-obsidian-900 overflow-hidden">
      <div className="flex items-center gap-2 border-b border-slate-800 px-4 py-3">
        <MessageSquare className="h-4 w-4 text-amber-400" />
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">Room Chat</h3>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5 min-h-[200px] max-h-[420px] lg:max-h-none">
        {room?.chat.map((msg) => (
          <div key={msg.id} className="text-xs leading-relaxed">
            {msg.team === 'system' ? (
              <div className="rounded-lg bg-slate-800/50 px-2.5 py-1.5 text-slate-400 italic">
                {msg.text}
              </div>
            ) : (
              <div>
                <span className={`font-bold ${TEAM_TEXT_COLOR[msg.team] || 'text-slate-200'}`}>
                  {msg.senderName}:
                </span>{' '}
                <span className="text-slate-200 break-words">{msg.text}</span>
              </div>
            )}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={handleSend} className="border-t border-slate-800 p-2.5 flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Message teammates..."
          maxLength={300}
          className="flex-1 rounded-xl border border-slate-700/80 bg-obsidian-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
        />
        <button
          type="submit"
          className="flex items-center justify-center rounded-xl bg-amber-500 px-3 text-slate-950 hover:bg-amber-400 transition"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
};
