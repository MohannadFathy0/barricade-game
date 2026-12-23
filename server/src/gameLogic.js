import {
  isStepBlockedByWall,
  hasWallCollision,
  validateWallAntiTrap,
  getGoalPredicate,
  getShortestPathDistance,
} from './pathfinding.js';

export const TURN_DURATION_MS = 30_000;

export const BOARD_CONFIG = {
  '1v1': {
    boardSize: 9,
    maxPlayers: 2,
    minPlayers: 2,
    hillZone: null,
  },
  koth: {
    boardSize: 13,
    maxPlayers: 5,
    minPlayers: 2,
    hillZone: {
      minRow: 6,
      maxRow: 6,
      minCol: 6,
      maxCol: 6,
    },
  },
};

const PAWN_COLORS_1V1 = ['#f59e0b', '#38bdf8'];
const FFA_COLORS = ['#f59e0b', '#38bdf8', '#f43f5e', '#10b981', '#a855f7'];

// Symmetric spawns around center (6, 6) — every spawn is exact Manhattan distance 6 from (6, 6)
const FFA_SPAWNS_BY_COUNT = {
  2: [
    { row: 12, col: 6 },
    { row: 0, col: 6 },
  ],
  3: [
    { row: 12, col: 6 },
    { row: 3, col: 3 },
    { row: 3, col: 9 },
  ],
  4: [
    { row: 12, col: 6 },
    { row: 0, col: 6 },
    { row: 6, col: 0 },
    { row: 6, col: 12 },
  ],
  5: [
    { row: 12, col: 6 }, // Bottom
    { row: 8, col: 10 }, // Lower-Right
    { row: 2, col: 8 },  // Upper-Right
    { row: 2, col: 4 },  // Upper-Left
    { row: 8, col: 2 },  // Lower-Left
  ],
};

/**
 * Computes spawn positions for players based on mode.
 */
function assignSpawns(mode, lobbyPlayers, wallLimit) {
  if (mode === '1v1') {
    return lobbyPlayers.slice(0, 2).map((p, idx) => ({
      id: p.id,
      nickname: p.nickname,
      team: idx === 0 ? 'gold' : 'cyan',
      color: PAWN_COLORS_1V1[idx],
      pos: idx === 0 ? { row: 8, col: 4 } : { row: 0, col: 4 },
      targetRow: idx === 0 ? 0 : 8,
      wallsRemaining: wallLimit,
      connected: p.connected,
      isBot: Boolean(p.isBot),
      botLevel: p.botLevel || null,
    }));
  }

  // King of the Hill Free-For-All (2 to 5 players equally spaced around center (6, 6))
  const active = lobbyPlayers.slice(0, 5);
  const spawns = FFA_SPAWNS_BY_COUNT[active.length] || FFA_SPAWNS_BY_COUNT[5];
  return active.map((p, idx) => ({
    id: p.id,
    nickname: p.nickname,
    team: 'ffa',
    color: FFA_COLORS[idx % FFA_COLORS.length],
    pos: { ...spawns[idx] },
    targetRow: null,
    wallsRemaining: wallLimit,
    connected: p.connected,
    isBot: Boolean(p.isBot),
    botLevel: p.botLevel || null,
  }));
}

/**
 * Creates the initial authoritative game state.
 */
export function createGameState({ mode, wallLimit, lobbyPlayers }) {
  const config = BOARD_CONFIG[mode];
  const players = assignSpawns(mode, lobbyPlayers, wallLimit);

  return {
    mode,
    boardSize: config.boardSize,
    hillZone: config.hillZone,
    wallLimit,
    players,
    walls: [], // { id, row, col, orientation: 'H' | 'V', placedBy, team, color }
    currentTurnIndex: 0,
    turnNumber: 1,
    turnStartedAt: Date.now(),
    turnDurationMs: TURN_DURATION_MS,
    scores: null,
    targetScore: null,
    hillControl: null,
    winner: null, // { type: 'player', id, name, team, reason }
    lastAction: null,
    status: 'playing', // 'playing' | 'finished'
  };
}

/**
 * Checks if a coordinate is inside the board.
 */
function inBounds(r, c, boardSize) {
  return r >= 0 && r < boardSize && c >= 0 && c < boardSize;
}

/**
 * Checks if any player occupies (r, c).
 */
function isOccupied(r, c, players) {
  return players.some((p) => p.pos.row === r && p.pos.col === c);
}

/**
 * Returns all valid pawn destination tiles { row, col } for the given player.
 * Supports 1-tile orthogonal movement and Quoridor-style jumping (straight or diagonal fallback).
 */
export function getValidPawnMoves(gameState, playerId) {
  const { boardSize, players, walls } = gameState;
  const player = players.find((p) => p.id === playerId);
  if (!player) return [];

  const { row, col } = player.pos;
  const moves = [];
  const seen = new Set();

  const addMove = (r, c) => {
    const key = `${r},${c}`;
    if (!seen.has(key) && inBounds(r, c, boardSize) && !isOccupied(r, c, players)) {
      seen.add(key);
      moves.push({ row: r, col: c });
    }
  };

  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  for (const [dr, dc] of dirs) {
    const nr = row + dr;
    const nc = col + dc;

    if (!inBounds(nr, nc, boardSize)) continue;
    if (isStepBlockedByWall(row, col, nr, nc, walls)) continue;

    if (!isOccupied(nr, nc, players)) {
      addMove(nr, nc);
    } else {
      // Adjacent pawn(s) exist: chain-jump over consecutive pawns in this direction
      let prevR = nr;
      let prevC = nc;
      let jr = nr + dr;
      let jc = nc + dc;

      while (
        inBounds(jr, jc, boardSize) &&
        !isStepBlockedByWall(prevR, prevC, jr, jc, walls) &&
        isOccupied(jr, jc, players)
      ) {
        prevR = jr;
        prevC = jc;
        jr += dr;
        jc += dc;
      }

      const canStraightJump =
        inBounds(jr, jc, boardSize) &&
        !isStepBlockedByWall(prevR, prevC, jr, jc, walls) &&
        !isOccupied(jr, jc, players);

      if (canStraightJump) {
        addMove(jr, jc);
      } else {
        // Straight jump blocked by wall or board edge -> allow diagonal sidesteps around the blocking pawn
        const perpDirs = dr !== 0 ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]];
        for (const [pdr, pdc] of perpDirs) {
          const diagR = prevR + pdr;
          const diagC = prevC + pdc;
          if (
            inBounds(diagR, diagC, boardSize) &&
            !isStepBlockedByWall(prevR, prevC, diagR, diagC, walls) &&
            !isOccupied(diagR, diagC, players)
          ) {
            addMove(diagR, diagC);
          }
        }
      }
    }
  }

  return moves;
}

/**
 * Evaluates Free-For-All King of the Hill control & scoring after a turn.
 * If exactly one player occupies the Center Hill, they earn +1 point.
 * If multiple players are on the Hill, it is contested and no points are awarded.
 */
function evaluateHillControl(gameState) {
  if (gameState.mode !== 'koth' || !gameState.hillZone) return;

  const { minRow, maxRow, minCol, maxCol } = gameState.hillZone;
  const occupants = [];

  for (const p of gameState.players) {
    const inHill =
      p.pos.row >= minRow &&
      p.pos.row <= maxRow &&
      p.pos.col >= minCol &&
      p.pos.col <= maxCol;
    if (inHill) {
      occupants.push(p);
    }
  }

  let controllerId = null;
  let controllerName = null;

  if (occupants.length === 1) {
    const holder = occupants[0];
    controllerId = holder.id;
    controllerName = holder.nickname;
    gameState.scores[holder.id] = (gameState.scores[holder.id] || 0) + 1;

    if (gameState.scores[holder.id] >= gameState.targetScore) {
      gameState.status = 'finished';
      gameState.winner = {
        type: 'player',
        id: holder.id,
        name: holder.nickname,
        team: holder.team,
        reason: `${holder.nickname} dominated the Center Hill and reached ${gameState.targetScore} points!`,
      };
    }
  }

  gameState.hillControl = {
    occupants: occupants.map((p) => p.id),
    controllerId,
    controllerName,
  };
}

/**
 * Advances turn pointer to the next player and resets turn timer.
 */
function advanceTurn(gameState) {
  if (gameState.status !== 'playing') return;
  gameState.currentTurnIndex = (gameState.currentTurnIndex + 1) % gameState.players.length;
  gameState.turnNumber += 1;
  gameState.turnStartedAt = Date.now();
}

/**
 * Executes a pawn move action on the authoritative game state.
 */
export function applyPawnMove(gameState, playerId, targetRow, targetCol) {
  if (gameState.status !== 'playing') {
    return { ok: false, error: 'Game is already over.' };
  }

  const currentPlayer = gameState.players[gameState.currentTurnIndex];
  if (!currentPlayer || currentPlayer.id !== playerId) {
    return { ok: false, error: 'It is not your turn.' };
  }

  const validMoves = getValidPawnMoves(gameState, playerId);
  const isLegal = validMoves.some((m) => m.row === targetRow && m.col === targetCol);
  if (!isLegal) {
    return { ok: false, error: 'Illegal pawn move.' };
  }

  const from = { ...currentPlayer.pos };
  currentPlayer.pos = { row: targetRow, col: targetCol };
  gameState.lastAction = {
    type: 'move',
    playerId,
    nickname: currentPlayer.nickname,
    from,
    to: { row: targetRow, col: targetCol },
    timestamp: Date.now(),
  };

  // Check 1v1 win condition
  if (gameState.mode === '1v1' && targetRow === currentPlayer.targetRow) {
    gameState.status = 'finished';
    gameState.winner = {
      type: 'player',
      id: currentPlayer.id,
      name: currentPlayer.nickname,
      team: currentPlayer.team,
      reason: `${currentPlayer.nickname} reached the opposite edge!`,
    };
    return { ok: true, gameState };
  }

  // Check KOTH win condition: first player to reach the central point (6, 6) wins!
  if (
    gameState.mode === 'koth' &&
    gameState.hillZone &&
    targetRow === gameState.hillZone.minRow &&
    targetCol === gameState.hillZone.minCol
  ) {
    gameState.status = 'finished';
    gameState.winner = {
      type: 'player',
      id: currentPlayer.id,
      name: currentPlayer.nickname,
      team: currentPlayer.team,
      reason: `${currentPlayer.nickname} reached the Center Point first!`,
    };
    return { ok: true, gameState };
  }

  advanceTurn(gameState);
  return { ok: true, gameState };
}

/**
 * Executes a barricade placement action with full overlap, intersection, and BFS anti-trap validation.
 */
export function applyWallPlacement(gameState, playerId, row, col, orientation) {
  if (gameState.status !== 'playing') {
    return { ok: false, error: 'Game is already over.' };
  }

  const currentPlayer = gameState.players[gameState.currentTurnIndex];
  if (!currentPlayer || currentPlayer.id !== playerId) {
    return { ok: false, error: 'It is not your turn.' };
  }

  if (currentPlayer.wallsRemaining <= 0) {
    return { ok: false, error: 'You have no barricades remaining.' };
  }

  const newWall = { row, col, orientation };

  const collisionCheck = hasWallCollision(newWall, gameState.walls, gameState.boardSize);
  if (!collisionCheck.valid) {
    return { ok: false, error: collisionCheck.reason };
  }

  const antiTrapCheck = validateWallAntiTrap(gameState, newWall);
  if (!antiTrapCheck.valid) {
    return { ok: false, error: antiTrapCheck.reason };
  }

  const placedWall = {
    id: `w_${gameState.walls.length + 1}_${row}_${col}_${orientation}`,
    row,
    col,
    orientation,
    placedBy: playerId,
    team: currentPlayer.team,
    color: currentPlayer.color,
  };

  gameState.walls.push(placedWall);
  currentPlayer.wallsRemaining -= 1;
  gameState.lastAction = {
    type: 'wall',
    playerId,
    nickname: currentPlayer.nickname,
    wall: placedWall,
    timestamp: Date.now(),
  };

  // In KOTH, hill control is evaluated each turn
  if (gameState.mode === 'koth') {
    evaluateHillControl(gameState);
  }

  advanceTurn(gameState);
  return { ok: true, gameState };
}

/**
 * Auto-plays the best valid pawn move (shortest BFS path to goal) when the
 * 30s turn timer expires. Only moves the pawn — never places walls.
 */
export function applyTurnTimeout(gameState) {
  if (gameState.status !== 'playing') return gameState;
  const currentPlayer = gameState.players[gameState.currentTurnIndex];
  if (!currentPlayer) return gameState;

  const validMoves = getValidPawnMoves(gameState, currentPlayer.id);
  if (validMoves.length > 0) {
    const isGoal = getGoalPredicate(gameState.mode, currentPlayer, gameState.hillZone);
    const center = (gameState.boardSize - 1) / 2;

    let bestMove = validMoves[0];
    let bestDist = Infinity;
    let bestCenterTie = Infinity;

    for (const move of validMoves) {
      const dist = getShortestPathDistance(gameState.boardSize, move, isGoal, gameState.walls);
      const centerDist = Math.abs(move.col - center) + Math.abs(move.row - center);
      if (dist < bestDist || (dist === bestDist && centerDist < bestCenterTie)) {
        bestDist = dist;
        bestCenterTie = centerDist;
        bestMove = move;
      }
    }

    applyPawnMove(gameState, currentPlayer.id, bestMove.row, bestMove.col);
    if (gameState.lastAction) {
      gameState.lastAction.type = 'timeout';
    }
    return gameState;
  }

  // Fallback if completely boxed in with no legal moves
  gameState.lastAction = {
    type: 'timeout',
    playerId: currentPlayer.id,
    nickname: currentPlayer.nickname,
    timestamp: Date.now(),
  };
  if (gameState.mode === 'koth') {
    evaluateHillControl(gameState);
  }
  advanceTurn(gameState);
  return gameState;
}
