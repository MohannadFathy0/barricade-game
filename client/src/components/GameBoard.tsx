import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GameState, HintAction, Wall, WallOrientation } from '../types/game';
import { getValidPawnMoves, validateWallPreview } from '../utils/gameValidation';

interface GameBoardProps {
  gameState: GameState;
  playerId: string;
  hint?: HintAction | null;
  trickTargetMode?: 'opponent' | 'wall' | null;
  onSelectTargetPlayer?: (targetPlayerId: string) => void;
  onSelectTargetWall?: (wallId: string) => void;
  onMovePawn: (row: number, col: number) => void;
  onPlaceWall: (row: number, col: number, orientation: WallOrientation) => Promise<boolean>;
}

type HoverIntent =
  | { type: 'move'; row: number; col: number }
  | { type: 'wall'; row: number; col: number; orientation: WallOrientation }
  | null;

const CELL = 44;
const GAP = 10;
const STEP = CELL + GAP;
const PAD = 14;

export const GameBoard: React.FC<GameBoardProps> = ({
  gameState,
  playerId,
  hint,
  trickTargetMode = null,
  onSelectTargetPlayer,
  onSelectTargetWall,
  onMovePawn,
  onPlaceWall,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverIntent, setHoverIntent] = useState<HoverIntent>(null);
  const [pendingWall, setPendingWall] = useState<Wall | null>(null);

  const { boardSize, players, walls, hillZone, currentTurnIndex, status, turnNumber } = gameState;
  const currentPlayer = players[currentTurnIndex];
  const isMyTurn = status === 'playing' && currentPlayer?.id === playerId;
  const me = players.find((p) => p.id === playerId);

  // Clear optimistic wall once server state advances
  useEffect(() => {
    setPendingWall(null);
  }, [turnNumber, walls.length]);

  const validMoves = useMemo(() => {
    if (!isMyTurn) return [];
    return getValidPawnMoves(gameState, playerId);
  }, [gameState, isMyTurn, playerId]);

  const validMoveSet = useMemo(() => {
    const s = new Set<string>();
    for (const m of validMoves) s.add(`${m.row},${m.col}`);
    return s;
  }, [validMoves]);

  const ghostValidation = useMemo(() => {
    if (!hoverIntent || hoverIntent.type !== 'wall' || !isMyTurn || pendingWall) return null;
    return validateWallPreview(
      gameState,
      playerId,
      hoverIntent.row,
      hoverIntent.col,
      hoverIntent.orientation
    );
  }, [hoverIntent, isMyTurn, pendingWall, gameState, playerId]);

  const svgSize = PAD * 2 + boardSize * CELL + (boardSize - 1) * GAP;

  const wallRect = (row: number, col: number, orientation: WallOrientation) => {
    if (orientation === 'H') {
      return {
        x: PAD + col * STEP,
        y: PAD + row * STEP + CELL + 1,
        width: CELL * 2 + GAP,
        height: GAP - 2,
      };
    }
    return {
      x: PAD + col * STEP + CELL + 1,
      y: PAD + row * STEP,
      width: GAP - 2,
      height: CELL * 2 + GAP,
    };
  };

  // Determine whether the mouse is targeting a valid pawn move tile OR a horizontal/vertical wall groove
  const getIntentFromPointer = (e: React.MouseEvent<SVGSVGElement>): HoverIntent => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const scale = svgSize / rect.width;
    const relX = (e.clientX - rect.left) * scale - PAD;
    const relY = (e.clientY - rect.top) * scale - PAD;

    const boardSpan = boardSize * CELL + (boardSize - 1) * GAP;
    if (relX < -8 || relY < -8 || relX > boardSpan + 8 || relY > boardSpan + 8) {
      return null;
    }

    const tileCol = Math.floor(relX / STEP);
    const tileRow = Math.floor(relY / STEP);
    const inCellX = relX - tileCol * STEP;
    const inCellY = relY - tileRow * STEP;

    // 1. If hovering inside the inner area of a valid pawn move tile, prioritize pawn movement
    const EDGE_MARGIN = 6;
    if (
      tileRow >= 0 &&
      tileRow < boardSize &&
      tileCol >= 0 &&
      tileCol < boardSize &&
      inCellX >= EDGE_MARGIN &&
      inCellX <= CELL - EDGE_MARGIN &&
      inCellY >= EDGE_MARGIN &&
      inCellY <= CELL - EDGE_MARGIN &&
      validMoveSet.has(`${tileRow},${tileCol}`)
    ) {
      return { type: 'move', row: tileRow, col: tileCol };
    }

    // 2. Otherwise, if player has walls remaining (and not in Double Step bonus move), snap to nearest groove
    const isDoubleStepBonus =
      gameState.activeTrick?.playerId === playerId &&
      gameState.activeTrick?.cardId === 'double_step' &&
      gameState.activeTrick?.step === 2;
    if ((me?.wallsRemaining ?? 0) > 0 && !isDoubleStepBonus) {
      const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
      const maxG = boardSize - 2;

      const hRow = clamp(Math.round((relY - CELL - GAP / 2) / STEP), 0, maxG);
      const vCol = clamp(Math.round((relX - CELL - GAP / 2) / STEP), 0, maxG);

      const hCenterY = hRow * STEP + CELL + GAP / 2;
      const vCenterX = vCol * STEP + CELL + GAP / 2;

      const distY = Math.abs(relY - hCenterY);
      const distX = Math.abs(relX - vCenterX);

      const GROOVE_THRESHOLD = 16;
      if (distY <= GROOVE_THRESHOLD || distX <= GROOVE_THRESHOLD) {
        if (distY <= distX) {
          return { type: 'wall', row: hRow, col: vCol, orientation: 'H' };
        }
        return { type: 'wall', row: hRow, col: vCol, orientation: 'V' };
      }
    }

    return null;
  };

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!isMyTurn || pendingWall || trickTargetMode) {
      if (hoverIntent) setHoverIntent(null);
      return;
    }
    const next = getIntentFromPointer(e);
    if (!next && !hoverIntent) return;
    if (
      next &&
      hoverIntent &&
      next.type === hoverIntent.type &&
      next.row === hoverIntent.row &&
      next.col === hoverIntent.col &&
      (next.type !== 'wall' ||
        (hoverIntent.type === 'wall' && next.orientation === hoverIntent.orientation))
    ) {
      return;
    }
    setHoverIntent(next);
  };

  const handleSvgClick = async (e: React.MouseEvent<SVGSVGElement>) => {
    if (!isMyTurn || pendingWall || trickTargetMode) return;
    const intent = getIntentFromPointer(e);
    if (!intent) return;

    if (intent.type === 'move') {
      setHoverIntent(null);
      onMovePawn(intent.row, intent.col);
      return;
    }

    const check = validateWallPreview(
      gameState,
      playerId,
      intent.row,
      intent.col,
      intent.orientation
    );
    if (!check.valid) return;

    setPendingWall({
      id: 'pending',
      row: intent.row,
      col: intent.col,
      orientation: intent.orientation,
      placedBy: playerId,
      team: me?.team,
    });
    setHoverIntent(null);

    const ok = await onPlaceWall(intent.row, intent.col, intent.orientation);
    if (!ok) {
      setPendingWall(null);
    }
  };

  // Memoize tiles so hovering grooves doesn't re-render 81-169 SVG tile elements
  const tilesLayer = useMemo(() => {
    const isInHill = (r: number, c: number) =>
      Boolean(
        hillZone &&
          r >= hillZone.minRow &&
          r <= hillZone.maxRow &&
          c >= hillZone.minCol &&
          c <= hillZone.maxCol
      );

    return Array.from({ length: boardSize }).map((_, r) =>
      Array.from({ length: boardSize }).map((__, c) => {
        const x = PAD + c * STEP;
        const y = PAD + r * STEP;
        const hill = isInHill(r, c);
        const isValidTarget = validMoveSet.has(`${r},${c}`);

        let fill = '#151c2c';
        let stroke = '#222d42';
        if (hill) {
          fill = '#2a2212';
          stroke = '#b45309';
        }
        if (isValidTarget) {
          fill = '#16342b';
          stroke = '#10b981';
        }

        return (
          <g key={`tile-${r}-${c}`}>
            <rect
              x={x}
              y={y}
              width={CELL}
              height={CELL}
              rx={6}
              fill={fill}
              stroke={stroke}
              strokeWidth={isValidTarget ? 2 : 1}
            />
            {isValidTarget && (
              <circle
                cx={x + CELL / 2}
                cy={y + CELL / 2}
                r={7}
                fill="#10b981"
                opacity={0.75}
              />
            )}
          </g>
        );
      })
    );
  }, [boardSize, hillZone, validMoveSet]);

  const renderedWalls = pendingWall ? [...walls, pendingWall] : walls;

  return (
    <div className="flex flex-col items-center justify-center w-full h-full">
      <div className="relative w-full max-w-[min(680px,calc(100vh-4.5rem))] aspect-square rounded-2xl border border-slate-800 bg-obsidian-900 p-2 sm:p-2.5 shadow-2xl">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${svgSize} ${svgSize}`}
          className={`h-full w-full select-none ${
            hoverIntent ? 'cursor-pointer' : ''
          }`}
          onMouseMove={handleSvgMouseMove}
          onMouseLeave={() => setHoverIntent(null)}
          onClick={handleSvgClick}
        >
          {/* Board inner background */}
          <rect
            x={2}
            y={2}
            width={svgSize - 4}
            height={svgSize - 4}
            rx={14}
            fill="#0b0f17"
            stroke="#1e293b"
            strokeWidth={2}
          />

          {/* 1v1 Goal Edge Highlights */}
          {gameState.mode === '1v1' && (
            <>
              <rect
                x={PAD}
                y={4}
                width={svgSize - PAD * 2}
                height={5}
                rx={2.5}
                fill="#f59e0b"
                opacity={0.45}
              />
              <rect
                x={PAD}
                y={svgSize - 9}
                width={svgSize - PAD * 2}
                height={5}
                rx={2.5}
                fill="#38bdf8"
                opacity={0.45}
              />
            </>
          )}

          {/* Memoized Tiles */}
          {tilesLayer}

          {/* 4v4 Center Hill Outer Glow */}
          {hillZone && (
            <rect
              x={PAD + hillZone.minCol * STEP - 3}
              y={PAD + hillZone.minRow * STEP - 3}
              width={(hillZone.maxCol - hillZone.minCol + 1) * STEP - GAP + 6}
              height={(hillZone.maxRow - hillZone.minRow + 1) * STEP - GAP + 6}
              rx={10}
              fill="none"
              stroke="#f59e0b"
              strokeWidth={2}
              strokeDasharray="6 4"
              opacity={0.8}
              pointerEvents="none"
            />
          )}

          {/* Placed Walls (+ Optimistic Pending Wall) */}
          {renderedWalls.map((w, idx) => {
            const rect = wallRect(w.row, w.col, w.orientation);
            const wallColor =
              w.color ||
              players.find((p) => p.id === w.placedBy)?.color ||
              (w.team === 'cyan' ? '#38bdf8' : '#f59e0b');
            const isTargetableWall =
              trickTargetMode === 'wall' && Boolean(w.id) && w.id !== 'pending';
            return (
              <rect
                key={w.id || `w-${idx}`}
                x={rect.x}
                y={rect.y}
                width={rect.width}
                height={rect.height}
                rx={4}
                fill={wallColor}
                opacity={w.id === 'pending' ? 0.85 : 1}
                stroke={isTargetableWall ? '#fb7185' : '#090b10'}
                strokeWidth={isTargetableWall ? 3 : 1.2}
                pointerEvents={isTargetableWall ? 'auto' : 'none'}
                className={isTargetableWall ? 'cursor-pointer hover:opacity-80' : ''}
                onClick={
                  isTargetableWall
                    ? (e) => {
                        e.stopPropagation();
                        onSelectTargetWall?.(w.id!);
                      }
                    : undefined
                }
              />
            );
          })}

          {/* Pro Bot Hint Overlay (Host Only) */}
          {hint && isMyTurn && hint.type === 'move' && (
            <g pointerEvents="none">
              <rect
                x={PAD + hint.col * STEP + 2}
                y={PAD + hint.row * STEP + 2}
                width={CELL - 4}
                height={CELL - 4}
                rx={6}
                fill="#8b5cf6"
                fillOpacity={0.25}
                stroke="#c4b5fd"
                strokeWidth={2.5}
                strokeDasharray="5 3"
              />
              <circle
                cx={PAD + hint.col * STEP + CELL / 2}
                cy={PAD + hint.row * STEP + CELL / 2}
                r={9}
                fill="#a78bfa"
                opacity={0.9}
              />
            </g>
          )}
          {hint && isMyTurn && hint.type === 'wall' && (
            <rect
              {...wallRect(hint.row, hint.col, hint.orientation)}
              rx={4}
              fill="#8b5cf6"
              opacity={0.85}
              stroke="#e9d5ff"
              strokeWidth={2}
              strokeDasharray="5 3"
              pointerEvents="none"
            />
          )}

          {/* Ghost Move Highlight */}
          {hoverIntent?.type === 'move' && isMyTurn && me && (
            <circle
              cx={PAD + hoverIntent.col * STEP + CELL / 2}
              cy={PAD + hoverIntent.row * STEP + CELL / 2}
              r={CELL * 0.34}
              fill={me.color}
              opacity={0.45}
              stroke="#10b981"
              strokeWidth={2}
              pointerEvents="none"
            />
          )}

          {/* Ghost Wall Preview */}
          {hoverIntent?.type === 'wall' && isMyTurn && ghostValidation && (
            <rect
              {...wallRect(hoverIntent.row, hoverIntent.col, hoverIntent.orientation)}
              rx={4}
              fill={ghostValidation.valid ? '#10b981' : '#ef4444'}
              opacity={0.65}
              stroke={ghostValidation.valid ? '#6ee7b7' : '#fca5a5'}
              strokeWidth={1.5}
              pointerEvents="none"
            />
          )}

          {/* Pawns */}
          {players.map((p) => {
            const cx = PAD + p.pos.col * STEP + CELL / 2;
            const cy = PAD + p.pos.row * STEP + CELL / 2;
            const isCurrent = currentPlayer?.id === p.id && status === 'playing';
            const isMe = p.id === playerId;
            const isTargetableOpponent =
              trickTargetMode === 'opponent' && !isMe && !p.shielded;

            return (
              <g
                key={p.id}
                pointerEvents={isTargetableOpponent ? 'auto' : 'none'}
                className={isTargetableOpponent ? 'cursor-pointer' : ''}
                onClick={
                  isTargetableOpponent
                    ? (e) => {
                        e.stopPropagation();
                        onSelectTargetPlayer?.(p.id);
                      }
                    : undefined
                }
              >
                {isTargetableOpponent && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={CELL * 0.48}
                    fill="#38bdf8"
                    fillOpacity={0.2}
                    stroke="#38bdf8"
                    strokeWidth={2.5}
                    strokeDasharray="4 3"
                  />
                )}
                {p.skipNextTurn && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={CELL * 0.45}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth={2.5}
                  />
                )}
                {p.shielded && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={CELL * 0.46}
                    fill="none"
                    stroke="#10b981"
                    strokeWidth={2.5}
                  />
                )}
                {isCurrent && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={CELL * 0.44}
                    fill="none"
                    stroke={p.color}
                    strokeWidth={2.5}
                    opacity={0.85}
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={CELL * 0.34}
                  fill={p.color}
                  stroke={isMe ? '#ffffff' : '#090b10'}
                  strokeWidth={isMe ? 2.5 : 2}
                  opacity={p.connected ? 1 : 0.45}
                />
                <text
                  x={cx}
                  y={cy + 4}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={800}
                  fill="#090b10"
                >
                  {p.nickname.slice(0, 1).toUpperCase()}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Ghost Preview Validation Feedback */}
      <div className="mt-2 h-5 text-xs font-medium">
        {trickTargetMode === 'opponent' && (
          <span className="text-sky-300">Click any glowing opponent pawn to apply your trick card</span>
        )}
        {trickTargetMode === 'wall' && (
          <span className="text-rose-300">Click any highlighted barricade to destroy it</span>
        )}
        {!trickTargetMode && isMyTurn && hoverIntent?.type === 'move' && (
          <span className="text-emerald-400">Click to move pawn here</span>
        )}
        {!trickTargetMode && isMyTurn && hoverIntent?.type === 'wall' && ghostValidation && (
          <span className={ghostValidation.valid ? 'text-emerald-400' : 'text-rose-400'}>
            {ghostValidation.valid
              ? `Click to place ${hoverIntent.orientation === 'H' ? 'Horizontal' : 'Vertical'} barricade`
              : ghostValidation.reason}
          </span>
        )}
      </div>
    </div>
  );
};
