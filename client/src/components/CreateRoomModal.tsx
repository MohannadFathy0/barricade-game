import React, { useState } from 'react';
import { X, Shield, Users, Lock, Globe, Swords, Sparkles } from 'lucide-react';
import { GameMode, WallLimit } from '../types/game';
import { useSocket } from '../context/SocketContext';

interface CreateRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CreateRoomModal: React.FC<CreateRoomModalProps> = ({ isOpen, onClose }) => {
  const { createRoom, nickname } = useSocket();
  const [name, setName] = useState(`${nickname || 'Commander'}'s Arena`);
  const [mode, setMode] = useState<GameMode>('1v1');
  const [wallLimit, setWallLimit] = useState<WallLimit>(7);
  const [isPrivate, setIsPrivate] = useState(false);
  const [allowHostHints, setAllowHostHints] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await createRoom({ name, mode, wallLimit, isPrivate, allowHostHints });
    setSubmitting(false);
    if (res.ok) onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-700/80 bg-obsidian-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
              <Swords className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Create Tactical Room</h2>
              <p className="text-xs text-slate-400">Configure rules, mode, and privacy</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Room Name */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Room Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={36}
              required
              placeholder="e.g. Grandmaster Showdown"
              className="w-full rounded-xl border border-slate-700 bg-obsidian-950 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
          </div>

          {/* Game Mode */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Game Mode
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMode('1v1')}
                className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
                  mode === '1v1'
                    ? 'border-amber-500 bg-amber-500/10 text-white'
                    : 'border-slate-700/80 bg-obsidian-950/60 text-slate-400 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <Swords className="h-4 w-4 text-amber-400" />
                  1v1 Classic
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  9×9 grid. Race to reach the opposite edge.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setMode('koth')}
                className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
                  mode === 'koth'
                    ? 'border-sky-500 bg-sky-500/10 text-white'
                    : 'border-slate-700/80 bg-obsidian-950/60 text-slate-400 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <Users className="h-4 w-4 text-sky-400" />
                  King of the Hill (FFA)
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  13×13 grid. 2–5 players race to reach the Center Point first.
                </p>
              </button>
            </div>
          </div>

          {/* Barricade Limit */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Barricades Per Player
            </label>
            <div className="grid grid-cols-3 gap-3">
              {([5, 7, 9] as WallLimit[]).map((limit) => (
                <button
                  key={limit}
                  type="button"
                  onClick={() => setWallLimit(limit)}
                  className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-bold transition ${
                    wallLimit === limit
                      ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                      : 'border-slate-700/80 bg-obsidian-950/60 text-slate-400 hover:border-slate-600'
                  }`}
                >
                  <Shield className="h-4 w-4" />
                  {limit} Walls
                </button>
              ))}
            </div>
          </div>

          {/* Privacy Toggle */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Room Visibility
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setIsPrivate(false)}
                className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-semibold transition ${
                  !isPrivate
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                    : 'border-slate-700/80 bg-obsidian-950/60 text-slate-400 hover:border-slate-600'
                }`}
              >
                <Globe className="h-4 w-4" />
                Public Lobby
              </button>
              <button
                type="button"
                onClick={() => setIsPrivate(true)}
                className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-semibold transition ${
                  isPrivate
                    ? 'border-violet-500 bg-violet-500/15 text-violet-300'
                    : 'border-slate-700/80 bg-obsidian-950/60 text-slate-400 hover:border-slate-600'
                }`}
              >
                <Lock className="h-4 w-4" />
                Private (Invite Only)
              </button>
            </div>
          </div>

          {/* Optional Host Pro Hints */}
          <div className="flex items-center justify-between rounded-xl border border-slate-700/80 bg-obsidian-950/60 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <Sparkles className="h-4 w-4 text-violet-400" />
              <div>
                <div className="text-xs font-bold text-slate-200">Host Pro Hints (Optional)</div>
                <div className="text-[11px] text-slate-400">
                  Enable 2-ply Pro AI move &amp; barricade hints for the host
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAllowHostHints((v) => !v)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                allowHostHints ? 'bg-violet-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                  allowHostHints ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-300 hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition shadow-lg shadow-amber-500/20"
            >
              {submitting ? 'Creating...' : 'Create Room'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
