import { GameState, Position, Wall, WallOrientation } from '../types/game';

export function isStepBlockedByWall(
  r1: number,
  c1: number,
  r2: number,
  c2: number,
  walls: Wall[]
): boolean {
  const dr = r2 - r1;
  const dc = c2 - c1;
  if (Math.abs(dr) + Math.abs(dc) !== 1) return true;

  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (dr === 1 && dc === 0) {
      if (w.orientation === 'H' && w.row === r1 && (w.col === c1 || w.col === c1 - 1)) return true;
    } else if (dr === -1 && dc === 0) {
      if (w.orientation === 'H' && w.row === r2 && (w.col === c1 || w.col === c1 - 1)) return true;
    } else if (dr === 0 && dc === 1) {
      if (w.orientation === 'V' && w.col === c1 && (w.row === r1 || w.row === r1 - 1)) return true;
    } else if (dr === 0 && dc === -1) {
      if (w.orientation === 'V' && w.col === c2 && (w.row === r1 || w.row === r1 - 1)) return true;
    }
  }
  return false;
}

function inBounds(r: number, c: number, size: number): boolean {
  return r >= 0 && r < size && c >= 0 && c < size;
}

export function getValidPawnMoves(gameState: GameState, playerId: string): Position[] {
  const { boardSize, players, walls, activeTrick, hillZone, mode } = gameState;
  const player = players.find((p) => p.id === playerId);
  if (!player) return [];

  const isPhaseWalk =
    activeTrick?.playerId === playerId && activeTrick?.cardId === 'phase_walk';
  const isDiagonalDash =
    activeTrick?.playerId === playerId && activeTrick?.cardId === 'diagonal_dash';
  const blockCenterWin =
    mode === 'koth' &&
    Boolean(hillZone) &&
    activeTrick?.playerId === playerId &&
    (Boolean(activeTrick.blockCenterWin) ||
      (activeTrick.cardId === 'double_step' && activeTrick.step === 2));

  const isOccupied = (r: number, c: number) =>
    players.some((p) => p.pos.row === r && p.pos.col === c);

  const { row, col } = player.pos;
  const moves: Position[] = [];
  const seen = new Set<string>();

  const isGoalTile = (r: number, c: number) => {
    if (mode === '1v1') return r === player.targetRow;
    if (mode === 'koth' && hillZone) {
      return r === hillZone.minRow && c === hillZone.minCol;
    }
    return false;
  };

  const addMove = (r: number, c: number, isJump = false) => {
    const key = `${r},${c}`;
    if (!seen.has(key) && inBounds(r, c, boardSize) && !isOccupied(r, c)) {
      if (blockCenterWin && hillZone && r === hillZone.minRow && c === hillZone.minCol) {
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
      if (isPhaseWalk && !isOccupied(nr, nc)) {
        if (hasValidPath(boardSize, { row: nr, col: nc }, isGoalTile, walls)) {
          addMove(nr, nc);
        }
      }
      continue;
    }

    if (!isOccupied(nr, nc)) {
      addMove(nr, nc);
    } else {
      const jr = nr + dr;
      const jc = nc + dc;

      const isThirdPlayerBlocking =
        inBounds(jr, jc, boardSize) &&
        !isStepBlockedByWall(nr, nc, jr, jc, walls) &&
        isOccupied(jr, jc);

      if (isThirdPlayerBlocking) {
        continue;
      }

      const canStraightJump =
        inBounds(jr, jc, boardSize) &&
        !isStepBlockedByWall(nr, nc, jr, jc, walls) &&
        !isOccupied(jr, jc);

      if (canStraightJump) {
        addMove(jr, jc, true);
      } else {
        const perpDirs = dr !== 0 ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]];
        for (const [pdr, pdc] of perpDirs) {
          const diagR = nr + pdr;
          const diagC = nc + pdc;
          if (
            inBounds(diagR, diagC, boardSize) &&
            !isStepBlockedByWall(nr, nc, diagR, diagC, walls) &&
            !isOccupied(diagR, diagC)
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

function hasValidPath(
  boardSize: number,
  startPos: Position,
  isGoal: (r: number, c: number) => boolean,
  walls: Wall[]
): boolean {
  if (isGoal(startPos.row, startPos.col)) return true;

  const visited = new Uint8Array(boardSize * boardSize);
  const queue: [number, number][] = [[startPos.row, startPos.col]];
  visited[startPos.row * boardSize + startPos.col] = 1;

  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  let head = 0;
  while (head < queue.length) {
    const [r, c] = queue[head++];
    for (let d = 0; d < 4; d++) {
      const nr = r + dirs[d][0];
      const nc = c + dirs[d][1];
      if (nr < 0 || nr >= boardSize || nc < 0 || nc >= boardSize) continue;
      const idx = nr * boardSize + nc;
      if (visited[idx]) continue;
      if (!isStepBlockedByWall(r, c, nr, nc, walls)) {
        if (isGoal(nr, nc)) return true;
        visited[idx] = 1;
        queue.push([nr, nc]);
      }
    }
  }
  return false;
}

export function validateWallPreview(
  gameState: GameState,
  playerId: string,
  row: number,
  col: number,
  orientation: WallOrientation
): { valid: boolean; reason?: string } {
  const { boardSize, walls, players, mode, hillZone } = gameState;
  const me = players.find((p) => p.id === playerId);
  if (!me || me.wallsRemaining <= 0) {
    return { valid: false, reason: 'No barricades remaining.' };
  }

  if (row < 0 || col < 0 || row >= boardSize - 1 || col >= boardSize - 1) {
    return { valid: false, reason: 'Out of bounds.' };
  }

  for (const w of walls) {
    if (w.row === row && w.col === col) {
      return { valid: false, reason: 'Overlaps or intersects an existing barricade.' };
    }
    if (orientation === 'H' && w.orientation === 'H' && w.row === row && Math.abs(w.col - col) === 1) {
      return { valid: false, reason: 'Overlaps an existing barricade.' };
    }
    if (orientation === 'V' && w.orientation === 'V' && w.col === col && Math.abs(w.row - row) === 1) {
      return { valid: false, reason: 'Overlaps an existing barricade.' };
    }
  }

  const candidateWalls: Wall[] = [...walls, { row, col, orientation }];
  for (const p of players) {
    const isGoal =
      mode === '1v1'
        ? (r: number) => r === p.targetRow
        : (r: number, c: number) =>
            Boolean(
              hillZone &&
                r >= hillZone.minRow &&
                r <= hillZone.maxRow &&
                c >= hillZone.minCol &&
                c <= hillZone.maxCol
            );
    if (!hasValidPath(boardSize, p.pos, isGoal, candidateWalls)) {
      return { valid: false, reason: `Would trap ${p.nickname}!` };
    }
  }

  return { valid: true };
}
