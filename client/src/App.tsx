import React, { useEffect, useState } from 'react';
import { Shield, AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { useSocket } from './context/SocketContext';
import { Lobby } from './components/Lobby';
import { WaitingRoom } from './components/WaitingRoom';
import { GameBoard } from './components/GameBoard';
import { HUD } from './components/HUD';
import { ChatSidebar } from './components/ChatSidebar';
import { HintAction } from './types/game';

function getRoomIdFromUrl(): string | null {
  const match = window.location.pathname.match(/^\/room\/([A-Za-z0-9]+)/);
  return match ? match[1].toUpperCase() : null;
}

export default function App() {
  const {
    connected,
    playerId,
    nickname,
    setNickname,
    room,
    toasts,
    joinRoom,
    leaveRoom,
    rematch,
    movePawn,
    placeWall,
    useTrickCard,
    requestHint,
  } = useSocket();

  const [pendingRoomId, setPendingRoomId] = useState<string | null>(() => getRoomIdFromUrl());
  const [nameInput, setNameInput] = useState(nickname || '');
  const [hint, setHint] = useState<HintAction | null>(null);
  const [trickTargetMode, setTrickTargetMode] = useState<'opponent' | 'wall' | null>(null);

  // Clear hint and trick target mode whenever the turn advances
  useEffect(() => {
    setHint(null);
    setTrickTargetMode(null);
  }, [room?.gameState?.turnNumber]);

  // Auto-join if arriving via /room/:roomId and nickname is already set
  useEffect(() => {
    if (connected && pendingRoomId && !room && nickname) {
      joinRoom(pendingRoomId).then((res) => {
        if (!res.ok) {
          window.history.pushState({}, '', '/');
        }
        setPendingRoomId(null);
      });
    }
  }, [connected, pendingRoomId, room, nickname, joinRoom]);

  const handleNicknameJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) return;
    setNickname(nameInput);
    if (pendingRoomId) {
      const res = await joinRoom(pendingRoomId, nameInput);
      if (!res.ok) {
        window.history.pushState({}, '', '/');
      }
      setPendingRoomId(null);
    }
  };

  return (
    <>
      {/* Nickname Prompt for Direct Invite Links */}
      {pendingRoomId && !nickname && !room && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian-950/95 p-4">
          <form
            onSubmit={handleNicknameJoin}
            className="w-full max-w-sm rounded-2xl border border-slate-800 bg-obsidian-900 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                <Shield className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">Join Room {pendingRoomId}</h2>
                <p className="text-xs text-slate-400">Choose a commander nickname to enter</p>
              </div>
            </div>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Enter your nickname..."
              maxLength={20}
              required
              autoFocus
              className="w-full rounded-xl border border-slate-700 bg-obsidian-950 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 transition"
            >
              Enter Waiting Lobby
            </button>
          </form>
        </div>
      )}

      {/* Main View Router */}
      {!room ? (
        <Lobby />
      ) : room.status === 'waiting' ? (
        <WaitingRoom />
      ) : room.gameState ? (
        <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-obsidian-950 text-slate-100 p-3 sm:p-4 flex flex-col">
          <div className="mx-auto w-full max-w-[1440px] flex-1 min-h-0 grid gap-4 lg:grid-cols-12 items-stretch">
            {/* Left HUD */}
            <div className="lg:col-span-3 order-2 lg:order-1 min-h-0 lg:h-full lg:overflow-y-auto pr-0.5">
              <HUD
                gameState={room.gameState}
                playerId={playerId}
                isHost={room.hostId === playerId}
                allowHostHints={Boolean(room.allowHostHints)}
                hint={hint}
                trickTargetMode={trickTargetMode}
                onActivateTrick={async () => {
                  const me = room.gameState?.players.find((p) => p.id === playerId);
                  const card = me?.trickCard;
                  if (!card || card.used) return;
                  if (card.needsTarget) {
                    setTrickTargetMode(card.needsTarget);
                  } else {
                    await useTrickCard();
                  }
                }}
                onCancelTrickTarget={() => setTrickTargetMode(null)}
                onRequestHint={async () => {
                  const h = await requestHint();
                  if (h) setHint(h);
                }}
                onLeave={leaveRoom}
                onRematch={rematch}
              />
            </div>

            {/* Center Interactive Board */}
            <div className="lg:col-span-6 order-1 lg:order-2 min-h-0 flex items-center justify-center">
              <GameBoard
                gameState={room.gameState}
                playerId={playerId}
                hint={hint}
                trickTargetMode={trickTargetMode}
                onSelectTargetPlayer={async (targetPlayerId) => {
                  setTrickTargetMode(null);
                  await useTrickCard({ targetPlayerId });
                }}
                onSelectTargetWall={async (wallId) => {
                  setTrickTargetMode(null);
                  await useTrickCard({ wallId });
                }}
                onMovePawn={(r, c) => {
                  setHint(null);
                  movePawn(r, c);
                }}
                onPlaceWall={(r, c, o) => {
                  setHint(null);
                  return placeWall(r, c, o);
                }}
              />
            </div>

            {/* Right Chat Sidebar */}
            <div className="lg:col-span-3 order-3 min-h-0 lg:h-full">
              <ChatSidebar />
            </div>
          </div>
        </div>
      ) : null}

      {/* Toast Notifications */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-semibold shadow-xl backdrop-blur-md ${
              t.type === 'error'
                ? 'border-rose-500/40 bg-rose-950/90 text-rose-200'
                : t.type === 'success'
                ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-200'
                : 'border-slate-700 bg-obsidian-900/95 text-slate-200'
            }`}
          >
            {t.type === 'error' ? (
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            ) : t.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            ) : (
              <Info className="h-4 w-4 text-amber-400 shrink-0" />
            )}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </>
  );
}
