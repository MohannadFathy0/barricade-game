import {
  isStepBlockedByWall,
  hasWallCollision,
  validateWallAntiTrap,
  getGoalPredicate,
  getShortestPathDistance,
  hasValidPath,
} from './pathfinding.js';
import { dealTrickCards } from './trickCards.js';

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
  const basePlayers = active.map((p, idx) => ({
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
  return dealTrickCards(basePlayers);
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
    activeTrick: null, // { playerId, cardId, step?, blockCenterWin? }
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
  const { boardSize, players, walls, activeTrick, hillZone, mode } = gameState;
  const player = players.find((p) => p.id === playerId);
  if (!player) return [];

  const isPhaseWalk =
    activeTrick?.playerId === playerId && activeTrick?.cardId === 'phase_walk';
  const isDiagonalDash =
    activeTrick?.playerId === playerId && activeTrick?.cardId === 'diagonal_dash';
  const blockCenterWin =
    mode === 'koth' &&
    hillZone &&
    activeTrick?.playerId === playerId &&
    (Boolean(activeTrick.blockCenterWin) ||
      (activeTrick.cardId === 'double_step' && activeTrick.step === 2));

  const { row, col } = player.pos;
  const moves = [];
  const seen = new Set();

  const isGoalTile = (r, c) => {
    if (mode === '1v1') return r === player.targetRow;
    if (mode === 'koth' && hillZone) {
      return r === hillZone.minRow && c === hillZone.minCol;
    }
    return false;
  };

  const addMove = (r, c, isJump = false) => {
    const key = `${r},${c}`;
    if (!seen.has(key) && inBounds(r, c, boardSize) && !isOccupied(r, c, players)) {
      if (blockCenterWin && r === hillZone.minRow && c === hillZone.minCol) {
        return;
      }
      if (isJump && isGoalTile(r, c)) {
        return;
      }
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
    const blocked = isStepBlockedByWall(row, col, nr, nc, walls);

    if (blocked) {
      // Phase Walk allows stepping orthogonally through a single barricade into an empty tile,
      // but never into a closed box that has no path to the goal.
      if (isPhaseWalk && !isOccupied(nr, nc, players)) {
        const isGoal = getGoalPredicate(mode, player, hillZone);
        if (hasValidPath(boardSize, { row: nr, col: nc }, isGoal, walls)) {
          addMove(nr, nc);
        }
      }
      continue;
    }

    if (!isOccupied(nr, nc, players)) {
      addMove(nr, nc);
    } else {
      // 2 players in a line can jump over the adjacent pawn;
      // if 3 players are in the same line (tile behind is also occupied), jumping is not allowed.
      const jr = nr + dr;
      const jc = nc + dc;

      const isThirdPlayerBlocking =
        inBounds(jr, jc, boardSize) &&
        !isStepBlockedByWall(nr, nc, jr, jc, walls) &&
        isOccupied(jr, jc, players);

      if (isThirdPlayerBlocking) {
        continue;
      }

      const canStraightJump =
        inBounds(jr, jc, boardSize) &&
        !isStepBlockedByWall(nr, nc, jr, jc, walls) &&
        !isOccupied(jr, jc, players);

      if (canStraightJump) {
        addMove(jr, jc, true);
      } else {
        // Straight jump blocked by wall or board edge -> allow diagonal sidesteps around the adjacent pawn
        const perpDirs = dr !== 0 ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]];
        for (const [pdr, pdc] of perpDirs) {
          const diagR = nr + pdr;
          const diagC = nc + pdc;
          if (
            inBounds(diagR, diagC, boardSize) &&
            !isStepBlockedByWall(nr, nc, diagR, diagC, walls) &&
            !isOccupied(diagR, diagC, players)
          ) {
            addMove(diagR, diagC, true);
          }
        }
      }
    }
  }

  if (isDiagonalDash) {
    const diagDirs = [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ];
    for (const [dr, dc] of diagDirs) {
      const tr = row + dr;
      const tc = col + dc;
      if (!inBounds(tr, tc, boardSize)) continue;
      // Diagonal Dash cannot cut through walls: at least one 2-step L-path around the corner must be unblocked
      const pathVerticalFirst =
        !isStepBlockedByWall(row, col, tr, col, walls) &&
        !isStepBlockedByWall(tr, col, tr, tc, walls);
      const pathHorizontalFirst =
        !isStepBlockedByWall(row, col, row, tc, walls) &&
        !isStepBlockedByWall(row, tc, tr, tc, walls);
      if (pathVerticalFirst || pathHorizontalFirst) {
        addMove(tr, tc);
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
 * Advances turn pointer to the next player, skipping any frozen players,
 * and resets turn timer. Returns list of nicknames skipped by Freeze.
 */
function advanceTurn(gameState) {
  const skippedNames = [];
  if (gameState.status !== 'playing') return skippedNames;

  gameState.activeTrick = null;
  const total = gameState.players.length;
  for (let i = 0; i < total; i++) {
    gameState.currentTurnIndex = (gameState.currentTurnIndex + 1) % total;
    const candidate = gameState.players[gameState.currentTurnIndex];
    if (candidate?.shielded) {
      candidate.shielded = false;
    }
    if (candidate?.skipNextTurn) {
      candidate.skipNextTurn = false;
      skippedNames.push(candidate.nickname);
      continue;
    }
    break;
  }
  gameState.turnNumber += 1;
  gameState.turnStartedAt = Date.now();
  return skippedNames;
}

/**
 * Executes a player's single-use KOTH trick card.
 */
export function applyTrickCard(gameState, playerId, payload = {}) {
  if (gameState.status !== 'playing') {
    return { ok: false, error: 'Game is already over.' };
  }
  if (gameState.mode !== 'koth') {
    return { ok: false, error: 'Trick cards are only available in King of the Hill.' };
  }

  const currentPlayer = gameState.players[gameState.currentTurnIndex];
  if (!currentPlayer || currentPlayer.id !== playerId) {
    return { ok: false, error: 'It is not your turn.' };
  }

  const card = currentPlayer.trickCard;
  if (!card) {
    return { ok: false, error: 'You do not have a trick card.' };
  }
  if (card.used) {
    return { ok: false, error: 'You have already used your trick card.' };
  }
  if (gameState.activeTrick && gameState.activeTrick.playerId === playerId) {
    return { ok: false, error: 'Finish your active trick effect first.' };
  }

  if (card.id === 'fortify') {
    currentPlayer.wallsRemaining += 2;
    card.used = true;
    gameState.lastAction = {
      type: 'trick',
      cardId: card.id,
      cardName: card.name,
      playerId,
      nickname: currentPlayer.nickname,
      summary: `${currentPlayer.nickname} used Fortify (+2 barricades)!`,
      timestamp: Date.now(),
    };
    return { ok: true, summary: gameState.lastAction.summary, gameState };
  }

  if (card.id === 'double_step') {
    card.used = true;
    gameState.activeTrick = {
      playerId,
      cardId: 'double_step',
      step: 1,
      blockCenterWin: false,
    };
    gameState.lastAction = {
      type: 'trick',
      cardId: card.id,
      cardName: card.name,
      playerId,
      nickname: currentPlayer.nickname,
      summary: `${currentPlayer.nickname} activated Double Step (2 moves this turn)!`,
      timestamp: Date.now(),
    };
    return { ok: true, summary: gameState.lastAction.summary, gameState };
  }

  if (card.id === 'phase_walk') {
    card.used = true;
    gameState.activeTrick = {
      playerId,
      cardId: 'phase_walk',
      blockCenterWin: true,
    };
    gameState.lastAction = {
      type: 'trick',
      cardId: card.id,
      cardName: card.name,
      playerId,
      nickname: currentPlayer.nickname,
      summary: `${currentPlayer.nickname} activated Phase Walk (pass through 1 barricade)!`,
      timestamp: Date.now(),
    };
    return { ok: true, summary: gameState.lastAction.summary, gameState };
  }

  if (card.id === 'freeze') {
    const targetPlayer = gameState.players.find(
      (p) => p.id === payload.targetPlayerId && p.id !== playerId
    );
    if (!targetPlayer) {
      return { ok: false, error: 'Select an opponent to freeze.' };
    }
    if (targetPlayer.shielded) {
      return { ok: false, error: `${targetPlayer.nickname} is protected by Aegis Shield.` };
    }
    if (targetPlayer.skipNextTurn) {
      return { ok: false, error: `${targetPlayer.nickname} is already frozen.` };
    }
    targetPlayer.skipNextTurn = true;
    card.used = true;
    gameState.lastAction = {
      type: 'trick',
      cardId: card.id,
      cardName: card.name,
      playerId,
      nickname: currentPlayer.nickname,
      targetPlayerId: targetPlayer.id,
      summary: `${currentPlayer.nickname} used Freeze on ${targetPlayer.nickname}!`,
      timestamp: Date.now(),
    };
    return { ok: true, summary: gameState.lastAction.summary, gameState };
  }

  if (card.id === 'wall_breaker') {
    if (gameState.walls.length === 0) {
      return { ok: false, error: 'There are no barricades on the board to destroy.' };
    }
    const wallIdx = gameState.walls.findIndex((w) => w.id === payload.wallId);
    if (wallIdx === -1) {
      return { ok: false, error: 'Select a valid barricade to destroy.' };
    }
    const [removed] = gameState.walls.splice(wallIdx, 1);
    card.used = true;
    gameState.activeTrick = {
      playerId,
      cardId: 'wall_breaker',
      blockCenterWin: true,
    };
    gameState.lastAction = {
      type: 'trick',
      cardId: card.id,
      cardName: card.name,
      playerId,
      nickname: currentPlayer.nickname,
      summary: `${currentPlayer.nickname} used Wall Breaker and shattered a barricade!`,
      removedWallId: removed.id,
      timestamp: Date.now(),
    };
    return { ok: true, summary: gameState.lastAction.summary, gameState };
  }

  if (card.id === 'diagonal_dash') {
    card.used = true;
    gameState.activeTrick = {
      playerId,
      cardId: 'diagonal_dash',
      blockCenterWin: true,
    };
    gameState.lastAction = {
      type: 'trick',
      cardId: card.id,
      cardName: card.name,
      playerId,
      nickname: currentPlayer.nickname,
      summary: `${currentPlayer.nickname} activated Diagonal Dash!`,
      timestamp: Date.now(),
    };
    return { ok: true, summary: gameState.lastAction.summary, gameState };
  }

  if (card.id === 'knockback') {
    const targetPlayer = gameState.players.find(
      (p) => p.id === payload.targetPlayerId && p.id !== playerId
    );
    if (!targetPlayer) {
      return { ok: false, error: 'Select an opponent to push back.' };
    }
    if (targetPlayer.shielded) {
      return { ok: false, error: `${targetPlayer.nickname} is protected by Aegis Shield.` };
    }

    const centerR = gameState.hillZone ? gameState.hillZone.minRow : Math.floor(gameState.boardSize / 2);
    const centerC = gameState.hillZone ? gameState.hillZone.minCol : Math.floor(gameState.boardSize / 2);
    const curDist = Math.abs(targetPlayer.pos.row - centerR) + Math.abs(targetPlayer.pos.col - centerC);

    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    let bestTile = null;
    let bestDist = -1;
    for (const [dr, dc] of dirs) {
      const nr = targetPlayer.pos.row + dr;
      const nc = targetPlayer.pos.col + dc;
      if (!inBounds(nr, nc, gameState.boardSize)) continue;
      if (isOccupied(nr, nc, gameState.players)) continue;
      if (isStepBlockedByWall(targetPlayer.pos.row, targetPlayer.pos.col, nr, nc, gameState.walls)) continue;
      if (nr === centerR && nc === centerC) continue;
      const d = Math.abs(nr - centerR) + Math.abs(nc - centerC);
      if (d > bestDist) {
        bestDist = d;
        bestTile = { row: nr, col: nc };
      }
    }

    if (!bestTile || bestDist <= curDist) {
      return { ok: false, error: `${targetPlayer.nickname} cannot be pushed further back.` };
    }

    targetPlayer.pos = bestTile;
    card.used = true;
    gameState.lastAction = {
      type: 'trick',
      cardId: card.id,
      cardName: card.name,
      playerId,
      nickname: currentPlayer.nickname,
      targetPlayerId: targetPlayer.id,
      summary: `${currentPlayer.nickname} used Knockback on ${targetPlayer.nickname}!`,
      timestamp: Date.now(),
    };
    return { ok: true, summary: gameState.lastAction.summary, gameState };
  }

  if (card.id === 'wall_snatch') {
    const targetPlayer = gameState.players.find(
      (p) => p.id === payload.targetPlayerId && p.id !== playerId
    );
    if (!targetPlayer) {
      return { ok: false, error: 'Select an opponent to steal a barricade from.' };
    }
    if (targetPlayer.shielded) {
      return { ok: false, error: `${targetPlayer.nickname} is protected by Aegis Shield.` };
    }
    if (targetPlayer.wallsRemaining <= 0) {
      return { ok: false, error: `${targetPlayer.nickname} has no barricades left to steal.` };
    }

    targetPlayer.wallsRemaining -= 1;
    currentPlayer.wallsRemaining += 1;
    card.used = true;
    gameState.lastAction = {
      type: 'trick',
      cardId: card.id,
      cardName: card.name,
      playerId,
      nickname: currentPlayer.nickname,
      targetPlayerId: targetPlayer.id,
      summary: `${currentPlayer.nickname} snatched 1 barricade from ${targetPlayer.nickname}!`,
      timestamp: Date.now(),
    };
    return { ok: true, summary: gameState.lastAction.summary, gameState };
  }

  if (card.id === 'shield') {
    currentPlayer.shielded = true;
    currentPlayer.wallsRemaining += 1;
    card.used = true;
    gameState.lastAction = {
      type: 'trick',
      cardId: card.id,
      cardName: card.name,
      playerId,
      nickname: currentPlayer.nickname,
      summary: `${currentPlayer.nickname} activated Aegis Shield (+1 barricade & trick immunity)!`,
      timestamp: Date.now(),
    };
    return { ok: true, summary: gameState.lastAction.summary, gameState };
  }

  return { ok: false, error: 'Unknown trick card.' };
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
    gameState.activeTrick = null;
    gameState.status = 'finished';
    gameState.winner = {
      type: 'player',
      id: currentPlayer.id,
      name: currentPlayer.nickname,
      team: currentPlayer.team,
      reason: `${currentPlayer.nickname} reached the Center Point first!`,
    };
    return { ok: true, skippedNames: [], gameState };
  }

  // Handle Double Step: after step 1, player gets a 2nd move (cannot enter Center on step 2)
  if (
    gameState.activeTrick?.playerId === playerId &&
    gameState.activeTrick?.cardId === 'double_step' &&
    gameState.activeTrick?.step === 1
  ) {
    gameState.activeTrick = {
      playerId,
      cardId: 'double_step',
      step: 2,
      blockCenterWin: true,
    };
    return { ok: true, skippedNames: [], doubleStepContinuing: true, gameState };
  }

  const skippedNames = advanceTurn(gameState);
  return { ok: true, skippedNames, gameState };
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

  if (
    gameState.activeTrick?.playerId === playerId &&
    gameState.activeTrick?.cardId === 'double_step' &&
    gameState.activeTrick?.step === 2
  ) {
    return { ok: false, error: 'Double Step bonus action must be a pawn move.' };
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

  const skippedNames = advanceTurn(gameState);
  return { ok: true, skippedNames, gameState };
}

/**
 * Auto-plays the best valid pawn move (shortest BFS path to goal) when the
 * 30s turn timer expires. Only moves the pawn — never places walls.
 */
export function applyTurnTimeout(gameState) {
  if (gameState.status !== 'playing') return gameState;
  const currentPlayer = gameState.players[gameState.currentTurnIndex];
  if (!currentPlayer) return gameState;

  gameState.activeTrick = null;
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
