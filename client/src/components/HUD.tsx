import React, { useEffect, useState } from 'react';
import {
  Shield,
  Footprints,
  Clock,
  Crown,
  Trophy,
  ArrowLeft,
  RotateCcw,
  Sparkles,
  Zap,
  Snowflake,
  Hammer,
  Ghost,
  ShieldPlus,
  ShieldCheck,
  Wind,
  Hand,
  Compass,
  X,
} from 'lucide-react';
import { GameState, HintAction, TrickCardId } from '../types/game';

interface HUDProps {
  gameState: GameState;
  playerId: string;
  isHost: boolean;
  allowHostHints: boolean;
  hint: HintAction | null;
  trickTargetMode: 'opponent' | 'wall' | null;
  onActivateTrick: () => void;
  onCancelTrickTarget: () => void;
  onRequestHint: () => void;
  onLeave: () => void;
  onRematch: () => void;
}

function getTrickIcon(cardId: TrickCardId | null | undefined) {
  switch (cardId) {
    case 'double_step':
      return <Zap className="h-4 w-4 text-amber-300" />;
    case 'phase_walk':
      return <Ghost className="h-4 w-4 text-violet-300" />;
    case 'freeze':
      return <Snowflake className="h-4 w-4 text-sky-300" />;
    case 'wall_breaker':
      return <Hammer className="h-4 w-4 text-rose-300" />;
    case 'fortify':
      return <ShieldPlus className="h-4 w-4 text-emerald-300" />;
    case 'diagonal_dash':
      return <Compass className="h-4 w-4 text-cyan-300" />;
    case 'knockback':
      return <Wind className="h-4 w-4 text-orange-300" />;
    case 'wall_snatch':
      return <Hand className="h-4 w-4 text-fuchsia-300" />;
    case 'shield':
      return <ShieldCheck className="h-4 w-4 text-emerald-300" />;
    default:
      return <Sparkles className="h-4 w-4 text-amber-300" />;
  }
}

export const HUD: React.FC<HUDProps> = ({
  gameState,
  playerId,
  isHost,
  allowHostHints,
  hint,
  trickTargetMode,
  onActivateTrick,
  onCancelTrickTarget,
  onRequestHint,
  onLeave,
  onRematch,
}) => {
  const [secondsLeft, setSecondsLeft] = useState(30);

  useEffect(() => {
    if (gameState.status !== 'playing') return;
    const update = () => {
      const elapsed = Date.now() - gameState.turnStartedAt;
      const rem = Math.max(0, Math.ceil((gameState.turnDurationMs - elapsed) / 1000));
      setSecondsLeft(rem);
    };
    update();
    const interval = setInterval(update, 250);
    return () => clearInterval(interval);
  }, [gameState.turnStartedAt, gameState.turnDurationMs, gameState.status]);

  const currentPlayer = gameState.players[gameState.currentTurnIndex];
  const isMyTurn = gameState.status === 'playing' && currentPlayer?.id === playerId;
  const me = gameState.players.find((p) => p.id === playerId);
  const timerPct = Math.min(100, (secondsLeft / (gameState.turnDurationMs / 1000)) * 100);

  return (
    <div className="space-y-2.5">
      {/* Turn Banner & Timer */}
      <div className="rounded-2xl border border-slate-800 bg-obsidian-900 p-3">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Turn #{gameState.turnNumber}
            </span>
            <div className="flex items-center gap-2 mt-0.5">
              <span
                className="h-3 w-3 rounded-full"
                style={{ backgroundColor: currentPlayer?.color || '#f59e0b' }}
              />
              <span className="text-sm font-black text-white">
                {isMyTurn ? 'Your Turn!' : `${currentPlayer?.nickname}'s Turn`}
              </span>
            </div>
          </div>

          <div
            className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-mono text-sm font-bold ${
              secondsLeft <= 8
                ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                : 'bg-obsidian-950 text-slate-200 border border-slate-800'
            }`}
          >
            <Clock className="h-4 w-4" />
            {secondsLeft}s
          </div>
        </div>

        {/* Countdown bar */}
        <div className="h-1.5 w-full rounded-full bg-obsidian-950 overflow-hidden">
          <div
            className={`h-full transition-all duration-200 ${
              secondsLeft <= 8 ? 'bg-rose-500' : 'bg-amber-500'
            }`}
            style={{ width: `${timerPct}%` }}
          />
        </div>
      </div>

      {/* KOTH Free-For-All Hill Control Scoreboard */}
      {gameState.mode === 'koth' && gameState.scores && gameState.targetScore && (
        <div className="rounded-2xl border border-amber-500/30 bg-obsidian-900 p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="inline-flex items-center gap-1.5 text-amber-400">
              <Crown className="h-3.5 w-3.5" />
              HILL CONTROL (FFA)
            </span>
            <span className="text-slate-400 font-mono">Goal: {gameState.targetScore}</span>
          </div>

          <div className="space-y-2">
            {gameState.players.map((p) => {
              const score = gameState.scores?.[p.id] ?? 0;
              const pct = Math.min(100, (score / gameState.targetScore!) * 100);
              const holding = gameState.hillControl?.controllerId === p.id;
              return (
                <div key={p.id} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 font-semibold text-slate-200 truncate">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      {p.nickname}
                      {holding && (
                        <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold text-amber-300">
                          HOLDING
                        </span>
                      )}
                    </span>
                    <span className="font-mono font-bold text-slate-300">
                      {score}/{gameState.targetScore}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-obsidian-950 overflow-hidden">
                    <div
                      className="h-full transition-all duration-300"
                      style={{ width: `${pct}%`, backgroundColor: p.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {gameState.hillControl && (
            <p className="pt-1 text-center text-[11px] text-slate-400">
              {gameState.hillControl.occupants.length === 0
                ? 'Center Hill is empty'
                : gameState.hillControl.occupants.length > 1
                ? 'Hill Contested! (No points awarded)'
                : `${gameState.hillControl.controllerName} controls the Hill (+1/turn)`}
            </p>
          )}
        </div>
      )}

      {/* Trick Card Panel (KOTH Only) */}
      {gameState.mode === 'koth' && me?.trickCard && (
        <div
          className={`rounded-2xl border p-3 space-y-2 ${
            trickTargetMode
              ? 'border-sky-400/70 bg-sky-950/30'
              : me.trickCard.used
              ? 'border-slate-800 bg-obsidian-900/70 opacity-75'
              : 'border-amber-500/40 bg-obsidian-900'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              {getTrickIcon(me.trickCard.id)}
              Your Trick Card
            </span>
            <span
              className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase border ${
                me.trickCard.used
                  ? 'border-slate-700 bg-slate-800 text-slate-400'
                  : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
              }`}
            >
              {me.trickCard.used ? 'Used' : '1 Use'}
            </span>
          </div>

          <div>
            <div className="text-sm font-black text-white">{me.trickCard.name}</div>
            <p className="mt-0.5 text-xs text-slate-400 leading-snug">
              {me.trickCard.shortDesc}
            </p>
          </div>

          {gameState.activeTrick?.playerId === playerId && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-[11px] font-bold text-amber-200">
              {gameState.activeTrick.cardId === 'double_step'
                ? `Double Step Active — Move ${gameState.activeTrick.step}/2`
                : gameState.activeTrick.cardId === 'phase_walk'
                ? 'Phase Walk Active — Step through a barricade'
                : gameState.activeTrick.cardId === 'diagonal_dash'
                ? 'Diagonal Dash Active — Step 1 tile diagonally'
                : 'Wall Breaker Used — Center blocked this turn'}
            </div>
          )}

          {trickTargetMode ? (
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] font-semibold text-sky-300">
                {trickTargetMode === 'opponent'
                  ? 'Click an opponent pawn on the board'
                  : 'Click a barricade on the board to destroy'}
              </span>
              <button
                onClick={onCancelTrickTarget}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-obsidian-950 px-2 py-1 text-[10px] font-bold text-slate-300 hover:bg-slate-800 transition shrink-0"
              >
                <X className="h-3 w-3" />
                Cancel
              </button>
            </div>
          ) : !me.trickCard.used ? (
            <button
              onClick={onActivateTrick}
              disabled={
                !isMyTurn ||
                Boolean(gameState.activeTrick) ||
                (me.trickCard.id === 'wall_breaker' && gameState.walls.length === 0)
              }
              className="w-full rounded-xl bg-amber-500 py-2 text-xs font-black text-slate-950 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              {me.trickCard.id === 'wall_breaker' && gameState.walls.length === 0
                ? 'No Barricades on Board'
                : me.trickCard.needsTarget
                ? `Select Target for ${me.trickCard.name}`
                : `Use ${me.trickCard.name}`}
            </button>
          ) : null}
        </div>
      )}

      {/* Controls Guide */}
      <div className="rounded-2xl border border-slate-800 bg-obsidian-900 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Your Barricades
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 px-2.5 py-1 font-mono text-xs font-bold text-amber-300 border border-amber-500/30">
            <Shield className="h-3.5 w-3.5" />
            {me?.wallsRemaining ?? 0} Left
          </span>
        </div>
        <div className="space-y-1.5 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <Footprints className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <span>Hover a highlighted tile &amp; click to move</span>
          </div>
          <div className="flex items-center gap-2">
            <Shield className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span>Hover any gap between tiles &amp; click to barricade</span>
          </div>
        </div>

        {/* Host-Only Pro Bot Hint (when enabled in room settings) */}
        {isHost && allowHostHints && (
          <button
            onClick={onRequestHint}
            disabled={!isMyTurn}
            className="w-full mt-2 flex items-center justify-center gap-2 rounded-xl border border-violet-500/40 bg-violet-500/15 py-2 text-xs font-bold text-violet-200 hover:bg-violet-500/25 disabled:opacity-40 transition"
          >
            <Sparkles className="h-3.5 w-3.5 text-violet-300" />
            {hint
              ? hint.type === 'move'
                ? 'Pro Hint: Move to glowing tile'
                : `Pro Hint: Place ${hint.orientation === 'H' ? 'Horizontal' : 'Vertical'} wall`
              : 'Get Pro Bot Hint (Host)'}
          </button>
        )}
      </div>

      {/* Players & Remaining Barricades */}
      <div className="rounded-2xl border border-slate-800 bg-obsidian-900 p-3">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-2">
          Commanders
        </span>
        <div className="space-y-1.5 max-h-[200px] overflow-y-auto pr-1">
          {gameState.players.map((p, idx) => {
            const active = idx === gameState.currentTurnIndex && gameState.status === 'playing';
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                  active
                    ? 'border-amber-500/60 bg-amber-500/10'
                    : 'border-slate-800 bg-obsidian-950/70'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: p.color }}
                  />
                  <span className="font-semibold text-white truncate">
                    {p.nickname}
                    {p.id === playerId ? ' (You)' : ''}
                  </span>
                  {p.isBot && (
                    <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-sky-300 border border-sky-500/30">
                      BOT
                    </span>
                  )}
                  {p.skipNextTurn && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-sky-200 border border-sky-400/40">
                      <Snowflake className="h-2.5 w-2.5" />
                      Frozen
                    </span>
                  )}
                  {p.shielded && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-200 border border-emerald-400/40">
                      <ShieldCheck className="h-2.5 w-2.5" />
                      Shield
                    </span>
                  )}
                  {gameState.mode === 'koth' && p.trickCard && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase border ${
                        p.trickCard.used
                          ? 'border-slate-700 bg-slate-800/80 text-slate-500'
                          : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                      }`}
                      title={p.trickCard.hidden ? 'Secret trick card' : p.trickCard.name}
                    >
                      {p.trickCard.used ? 'Used' : p.trickCard.hidden ? 'Card' : p.trickCard.name}
                    </span>
                  )}
                  {!p.connected && !p.isBot && (
                    <span className="text-[10px] text-rose-400 font-bold">(DC)</span>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-300 shrink-0">
                  <Shield className="h-3 w-3 text-amber-400" />
                  {p.wallsRemaining}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Leave Match */}
      <button
        onClick={onLeave}
        className="w-full flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-obsidian-900 py-2.5 text-xs font-semibold text-slate-400 hover:bg-slate-800 hover:text-white transition"
      >
        <ArrowLeft className="h-4 w-4" />
        Leave Match
      </button>

      {/* Winner Modal */}
      {gameState.status === 'finished' && gameState.winner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-obsidian-900 p-6 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
              <Trophy className="h-8 w-8" />
            </div>
            <h2 className="text-2xl font-black text-white">{gameState.winner.name} Wins!</h2>
            <p className="mt-2 text-sm text-slate-400">{gameState.winner.reason}</p>

            <div className="mt-6 flex justify-center gap-3">
              <button
                onClick={onLeave}
                className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-300 hover:bg-slate-800 transition"
              >
                Back to Lobby
              </button>
              {isHost && (
                <button
                  onClick={onRematch}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 transition"
                >
                  <RotateCcw className="h-4 w-4" />
                  Rematch Lobby
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
