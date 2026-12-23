import React, { useMemo, useState } from 'react';
import {
  Plus,
  Users,
  Shield,
  Swords,
  Crown,
  KeyRound,
  Wifi,
  WifiOff,
  Filter,
  User,
} from 'lucide-react';
import { useSocket } from '../context/SocketContext';
import { GameMode, WallLimit } from '../types/game';
import { CreateRoomModal } from './CreateRoomModal';

export const Lobby: React.FC = () => {
  const { connected, nickname, setNickname, publicRooms, joinRoom } = useSocket();
  const [createOpen, setCreateOpen] = useState(false);
  const [modeFilter, setModeFilter] = useState<'all' | GameMode>('all');
  const [wallFilter, setWallFilter] = useState<'all' | WallLimit>('all');
  const [roomCode, setRoomCode] = useState('');
  const [joiningId, setJoiningId] = useState<string | null>(null);

  const filteredRooms = useMemo(() => {
    return publicRooms.filter((r) => {
      if (modeFilter !== 'all' && r.mode !== modeFilter) return false;
      if (wallFilter !== 'all' && r.wallLimit !== wallFilter) return false;
      return true;
    });
  }, [publicRooms, modeFilter, wallFilter]);

  const handleJoin = async (id: string) => {
    setJoiningId(id);
    await joinRoom(id);
    setJoiningId(null);
  };

  const handleCodeJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomCode.trim()) return;
    await handleJoin(roomCode.trim());
  };

  return (
    <div className="min-h-screen bg-obsidian-950 text-slate-100">
      {/* Top Bar */}
      <header className="border-b border-slate-800/80 bg-obsidian-900/80 backdrop-blur-md sticky top-0 z-30">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 text-slate-950 font-black shadow-lg shadow-amber-500/20">
              <Shield className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight text-white">BARRICADE</h1>
              <p className="text-xs text-slate-400">Real-Time Tactical Board Arena</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {/* Nickname inline editor */}
            <div className="hidden sm:flex items-center gap-2 rounded-xl border border-slate-700/80 bg-obsidian-950 px-3 py-1.5">
              <User className="h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Your Nickname"
                maxLength={20}
                className="w-32 bg-transparent text-sm font-medium text-white placeholder-slate-500 focus:outline-none"
              />
            </div>

            <div
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                connected
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                  : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
              }`}
            >
              {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {connected ? 'Live' : 'Connecting...'}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {/* Hero / Quick Actions */}
        <div className="grid gap-6 lg:grid-cols-3 mb-8">
          <div className="lg:col-span-2 rounded-2xl border border-slate-800 bg-gradient-to-br from-obsidian-900 via-obsidian-900 to-amber-950/20 p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-400 border border-amber-500/30 mb-4">
                <Crown className="h-3.5 w-3.5" />
                1v1 Classic &amp; 2–5 Player King of the Hill (FFA)
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                Outsmart. Block. Conquer.
              </h2>
              <p className="mt-2 text-sm text-slate-400 max-w-xl leading-relaxed">
                Race across a 9×9 grid in 1v1 Classic, or battle 2–5 players Free-For-All on a
                13×13 battlefield to reach the Center Point first. Server-authoritative BFS anti-trap
                validation guarantees fair play on every turn.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400 transition shadow-lg shadow-amber-500/20"
              >
                <Plus className="h-4 w-4" />
                Create Room
              </button>
            </div>
          </div>

          {/* Join by Private Code */}
          <div className="rounded-2xl border border-slate-800 bg-obsidian-900 p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-slate-200 font-bold mb-1">
                <KeyRound className="h-4 w-4 text-violet-400" />
                Join by Room Code
              </div>
              <p className="text-xs text-slate-400 mb-4">
                Have a private invite code? Enter it below to jump straight into the lobby.
              </p>
              <form onSubmit={handleCodeJoin} className="space-y-3">
                <input
                  type="text"
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                  placeholder="e.g. A7K9P2"
                  maxLength={8}
                  className="w-full rounded-xl border border-slate-700 bg-obsidian-950 px-4 py-2.5 text-sm font-mono uppercase tracking-widest text-white placeholder-slate-500 focus:border-violet-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!roomCode.trim() || joiningId !== null}
                  className="w-full rounded-xl bg-violet-600 py-2.5 text-sm font-bold text-white hover:bg-violet-500 disabled:opacity-50 transition"
                >
                  Join Private Room
                </button>
              </form>
            </div>
            <div className="mt-4 pt-4 border-t border-slate-800/80 text-xs text-slate-500">
              Tip: Shareable links like <span className="font-mono text-slate-400">/room/CODE</span>{' '}
              work directly too.
            </div>
          </div>
        </div>

        {/* Public Rooms Browser */}
        <section className="rounded-2xl border border-slate-800 bg-obsidian-900 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 px-6 py-4">
            <div className="flex items-center gap-2.5">
              <Filter className="h-4 w-4 text-amber-400" />
              <h3 className="text-base font-bold text-white">Public Rooms</h3>
              <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs font-semibold text-slate-300">
                {filteredRooms.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Mode Filter */}
              <div className="flex rounded-lg border border-slate-700/80 bg-obsidian-950 p-0.5 text-xs">
                {(['all', '1v1', 'koth'] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setModeFilter(m)}
                    className={`rounded-md px-2.5 py-1 font-semibold transition ${
                      modeFilter === m
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {m === 'all' ? 'All Modes' : m === '1v1' ? '1v1 Classic' : 'KOTH (FFA)'}
                  </button>
                ))}
              </div>

              {/* Wall Filter */}
              <div className="flex rounded-lg border border-slate-700/80 bg-obsidian-950 p-0.5 text-xs">
                {(['all', 5, 7, 9] as const).map((w) => (
                  <button
                    key={String(w)}
                    onClick={() => setWallFilter(w)}
                    className={`rounded-md px-2.5 py-1 font-semibold transition ${
                      wallFilter === w
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {w === 'all' ? 'Any Walls' : `${w} Walls`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredRooms.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <Swords className="mx-auto h-10 w-10 text-slate-700 mb-3" />
              <p className="text-sm font-semibold text-slate-300">No open public rooms found</p>
              <p className="mt-1 text-xs text-slate-500">
                Create a new room to start a match or invite friends with a private link.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {filteredRooms.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 hover:bg-slate-800/30 transition"
                >
                  <div className="flex items-center gap-4">
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-xl border ${
                        r.mode === 'koth'
                          ? 'border-sky-500/30 bg-sky-500/10 text-sky-400'
                          : 'border-amber-500/30 bg-amber-500/10 text-amber-400'
                      }`}
                    >
                      {r.mode === 'koth' ? (
                        <Crown className="h-5 w-5" />
                      ) : (
                        <Swords className="h-5 w-5" />
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white">{r.name}</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                          {r.id}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-3 text-xs text-slate-400">
                        <span>Host: {r.hostName}</span>
                        <span>•</span>
                        <span className={r.mode === 'koth' ? 'text-sky-400' : 'text-amber-400'}>
                          {r.mode === 'koth' ? 'King of the Hill (FFA)' : '1v1 Classic'}
                        </span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1">
                          <Shield className="h-3 w-3" />
                          {r.wallLimit} Barricades
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-1.5 rounded-lg bg-obsidian-950 border border-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200">
                      <Users className="h-3.5 w-3.5 text-slate-400" />
                      {r.playerCount}/{r.maxPlayers}
                    </div>
                    <button
                      onClick={() => handleJoin(r.id)}
                      disabled={joiningId === r.id || r.playerCount >= r.maxPlayers}
                      className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40 transition"
                    >
                      {joiningId === r.id ? 'Joining...' : 'Join'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      <CreateRoomModal isOpen={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
};
