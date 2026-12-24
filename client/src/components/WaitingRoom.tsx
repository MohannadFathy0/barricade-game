import React, { useState } from 'react';
import {
  Copy,
  Check,
  Crown,
  Shield,
  ArrowLeft,
  Play,
  CheckCircle2,
  Circle,
  Lock,
  Globe,
  Users,
  Bot,
  X,
} from 'lucide-react';
import { useSocket } from '../context/SocketContext';
import { BotLevel } from '../types/game';
import { ChatSidebar } from './ChatSidebar';

export const WaitingRoom: React.FC = () => {
  const { room, playerId, leaveRoom, toggleReady, addBot, removeBot, startGame, pushToast } =
    useSocket();
  const [copied, setCopied] = useState(false);

  if (!room) return null;

  const isHost = room.hostId === playerId;
  const me = room.players.find((p) => p.id === playerId);
  const inviteUrl = `${window.location.origin}/room/${room.id}`;

  const copyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      pushToast('Invite link copied to clipboard!', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      pushToast('Could not copy automatically. Copy the URL from your browser.', 'info');
    }
  };

  const ffaColors = ['bg-amber-400', 'bg-sky-400', 'bg-rose-400', 'bg-emerald-400', 'bg-purple-400'];

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-obsidian-950 text-slate-100 p-3 sm:p-4 flex flex-col">
      <div className="mx-auto w-full max-w-6xl flex-1 min-h-0 flex flex-col">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4 shrink-0">
          <div className="flex items-center gap-3">
            <button
              onClick={leaveRoom}
              className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-obsidian-900 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 transition"
            >
              <ArrowLeft className="h-4 w-4" />
              Leave
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-black text-white">{room.name}</h1>
                <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-xs text-amber-400">
                  {room.id}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-800/80 px-2.5 py-0.5 text-[11px] font-semibold text-slate-300">
                  {room.isPrivate ? <Lock className="h-3 w-3 text-violet-400" /> : <Globe className="h-3 w-3 text-emerald-400" />}
                  {room.isPrivate ? 'Private' : 'Public'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {room.mode === 'koth'
                  ? 'King of the Hill — Free-For-All (2–5 Players, 13×13)'
                  : '1v1 Classic (9×9)'}{' '}
                • {room.wallLimit} Barricades per player
              </p>
            </div>
          </div>

          <button
            onClick={copyInviteLink}
            className="inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/20 transition"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied Invite Link!' : 'Copy Invite Link'}
          </button>
        </div>

        <div className="flex-1 min-h-0 grid gap-4 lg:grid-cols-3">
          {/* Players / Teams Panel */}
          <div className="lg:col-span-2 min-h-0 lg:overflow-y-auto space-y-4 pr-0.5">
            {room.mode === '1v1' ? (
              <div className="rounded-2xl border border-slate-800 bg-obsidian-900 p-4 sm:p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                    <Users className="h-4 w-4 text-amber-400" />
                    Duelists ({room.players.length}/2)
                  </h2>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  {[0, 1].map((slot) => {
                    const p = room.players[slot];
                    return (
                      <div
                        key={slot}
                        className={`rounded-xl border p-4 flex items-center justify-between ${
                          p
                            ? 'border-slate-700 bg-obsidian-950'
                            : 'border-dashed border-slate-800 bg-obsidian-950/40'
                        }`}
                      >
                        {p ? (
                          <>
                            <div className="flex items-center gap-3">
                              <div
                                className={`h-9 w-9 rounded-full flex items-center justify-center font-black text-slate-950 ${
                                  slot === 0 ? 'bg-amber-400' : 'bg-sky-400'
                                }`}
                              >
                                {p.nickname.slice(0, 1).toUpperCase()}
                              </div>
                              <div>
                                <div className="flex items-center gap-1.5 font-bold text-sm text-white">
                                  {p.nickname}
                                  {p.id === room.hostId && (
                                    <Crown className="h-3.5 w-3.5 text-amber-400" />
                                  )}
                                </div>
                                <span className="text-[11px] text-slate-400">
                                  {slot === 0 ? 'Bottom Edge (Gold)' : 'Top Edge (Cyan)'}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1 text-xs font-bold ${
                                  p.ready ? 'text-emerald-400' : 'text-slate-500'
                                }`}
                              >
                                {p.ready ? (
                                  <CheckCircle2 className="h-4 w-4" />
                                ) : (
                                  <Circle className="h-4 w-4" />
                                )}
                                {p.ready ? 'Ready' : 'Waiting'}
                              </span>
                              {isHost && p.isBot && (
                                <button
                                  onClick={() => removeBot(p.id)}
                                  title="Remove bot"
                                  className="rounded-lg p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 transition"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </>
                        ) : (
                          <span className="text-xs text-slate-500">Waiting for opponent...</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-800 bg-obsidian-900 p-4 sm:p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                    <Users className="h-4 w-4 text-sky-400" />
                    Free-For-All Contenders ({room.players.length}/5)
                  </h2>
                  <span className="text-xs text-slate-400">2 to 5 players</span>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  {[0, 1, 2, 3, 4].map((slot) => {
                    const p = room.players[slot];
                    return (
                      <div
                        key={slot}
                        className={`rounded-xl border p-3.5 flex items-center justify-between ${
                          p
                            ? 'border-slate-700 bg-obsidian-950'
                            : 'border-dashed border-slate-800 bg-obsidian-950/40'
                        }`}
                      >
                        {p ? (
                          <>
                            <div className="flex items-center gap-3">
                              <div
                                className={`h-8 w-8 rounded-full flex items-center justify-center font-black text-slate-950 text-xs ${
                                  ffaColors[slot % ffaColors.length]
                                }`}
                              >
                                {p.nickname.slice(0, 1).toUpperCase()}
                              </div>
                              <div>
                                <div className="flex items-center gap-1.5 font-bold text-sm text-white">
                                  {p.nickname}
                                  {p.id === room.hostId && (
                                    <Crown className="h-3.5 w-3.5 text-amber-400" />
                                  )}
                                </div>
                                <span className="text-[11px] text-slate-400">
                                  Contender #{slot + 1}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1 text-xs font-bold ${
                                  p.ready ? 'text-emerald-400' : 'text-slate-500'
                                }`}
                              >
                                {p.ready ? (
                                  <CheckCircle2 className="h-4 w-4" />
                                ) : (
                                  <Circle className="h-4 w-4" />
                                )}
                                {p.ready ? 'Ready' : 'Waiting'}
                              </span>
                              {isHost && p.isBot && (
                                <button
                                  onClick={() => removeBot(p.id)}
                                  title="Remove bot"
                                  className="rounded-lg p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 transition"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </>
                        ) : (
                          <span className="text-xs text-slate-500">
                            {slot < 2 ? 'Waiting for player...' : 'Optional slot (open)'}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Add AI Bots Bar (Host only, when open slots remain) */}
            {isHost && room.players.length < room.maxPlayers && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-obsidian-900 px-5 py-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                  <Bot className="h-4 w-4 text-sky-400" />
                  <span>Fill open slot with AI Robot:</span>
                </div>
                <div className="flex items-center gap-2">
                  {(
                    [
                      { level: 'easy', label: 'Easy', cls: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20' },
                      { level: 'medium', label: 'Medium', cls: 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20' },
                      { level: 'hard', label: 'Hard', cls: 'border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20' },
                    ] as { level: BotLevel; label: string; cls: string }[]
                  ).map((b) => (
                    <button
                      key={b.level}
                      onClick={() => addBot(b.level)}
                      className={`rounded-xl border px-3.5 py-1.5 text-xs font-bold transition ${b.cls}`}
                    >
                      + {b.label} Bot
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-obsidian-900 p-4">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Shield className="h-4 w-4 text-amber-400" />
                <span>
                  {isHost
                    ? 'You are the host. Start the match when everyone is ready.'
                    : 'Toggle Ready when you are prepared to begin.'}
                </span>
              </div>

              <div className="flex items-center gap-3">
                {!isHost && (
                  <button
                    onClick={toggleReady}
                    className={`rounded-xl px-5 py-2.5 text-sm font-bold transition ${
                      me?.ready
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-slate-800 text-white hover:bg-slate-700'
                    }`}
                  >
                    {me?.ready ? 'Ready ✓' : 'Mark Ready'}
                  </button>
                )}

                {isHost && (
                  <button
                    onClick={startGame}
                    className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-6 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 transition shadow-lg shadow-amber-500/20"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Start Game
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Chat Sidebar */}
          <div className="lg:col-span-1 min-h-0 lg:h-full">
            <ChatSidebar />
          </div>
        </div>
      </div>
    </div>
  );
};
