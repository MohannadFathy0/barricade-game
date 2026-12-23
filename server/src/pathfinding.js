/**
 * Pathfinding & Wall-Blocking Geometry for Barricade (Quoridor-style) Board Game.
 *
 * Coordinate System:
 * - Tiles are (row, col) with 0 <= row < boardSize, 0 <= col < boardSize.
 * - Walls are placed at groove intersections (row, col) with:
 *   0 <= row < boardSize - 1, 0 <= col < boardSize - 1.
 * - Horizontal wall ('H') at (r, c):
 *   Blocks vertical movement between:
 *     (r, c) <-> (r + 1, c)
 *     (r, c + 1) <-> (r + 1, c + 1)
 * - Vertical wall ('V') at (r, c):
 *   Blocks horizontal movement between:
 *     (r, c) <-> (r, c + 1)
 *     (r + 1, c) <-> (r + 1, c + 1)
 */

/**
 * Checks whether a single orthogonal step from (r1, c1) to adjacent (r2, c2)
 * is blocked by any wall in `walls`.
 */
export function isStepBlockedByWall(r1, c1, r2, c2, walls) {
  const dr = r2 - r1;
  const dc = c2 - c1;

  if (Math.abs(dr) + Math.abs(dc) !== 1) {
    return true;
  }

  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (dr === 1 && dc === 0) {
      // Moving down: (r1, c1) -> (r1 + 1, c1)
      if (w.orientation === 'H' && w.row === r1 && (w.col === c1 || w.col === c1 - 1)) {
        return true;
      }
    } else if (dr === -1 && dc === 0) {
      // Moving up: (r1, c1) -> (r1 - 1, c1)
      if (w.orientation === 'H' && w.row === r2 && (w.col === c1 || w.col === c1 - 1)) {
        return true;
      }
    } else if (dr === 0 && dc === 1) {
      // Moving right: (r1, c1) -> (r1, c1 + 1)
      if (w.orientation === 'V' && w.col === c1 && (w.row === r1 || w.row === r1 - 1)) {
        return true;
      }
    } else if (dr === 0 && dc === -1) {
      // Moving left: (r1, c1) -> (r1, c1 - 1)
      if (w.orientation === 'V' && w.col === c2 && (w.row === r1 || w.row === r1 - 1)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Checks if a proposed wall { row, col, orientation } overlaps or crosses any existing wall.
 */
export function hasWallCollision(newWall, existingWalls, boardSize) {
  const { row, col, orientation } = newWall;
  if (
    !Number.isInteger(row) ||
    !Number.isInteger(col) ||
    row < 0 ||
    col < 0 ||
    row >= boardSize - 1 ||
    col >= boardSize - 1
  ) {
    return { valid: false, reason: 'Wall placement is out of bounds.' };
  }

  if (orientation !== 'H' && orientation !== 'V') {
    return { valid: false, reason: 'Invalid wall orientation.' };
  }

  for (const w of existingWalls) {
    // Exact duplicate or crossing through the center intersection of another wall
    if (w.row === row && w.col === col) {
      return {
        valid: false,
        reason:
          w.orientation === orientation
            ? 'A barricade already exists here.'
            : 'Barricades cannot intersect through another barricade.',
      };
    }

    // Partial overlap along the same axis
    if (orientation === 'H' && w.orientation === 'H' && w.row === row && Math.abs(w.col - col) === 1) {
      return { valid: false, reason: 'Barricades cannot overlap existing barricades.' };
    }

    if (orientation === 'V' && w.orientation === 'V' && w.col === col && Math.abs(w.row - row) === 1) {
      return { valid: false, reason: 'Barricades cannot overlap existing barricades.' };
    }
  }

  return { valid: true };
}

/**
 * Runs Breadth-First Search (BFS) to return the shortest step distance from
 * `startPos` to any goal tile given `walls`, or `Infinity` if unreachable.
 */
export function getShortestPathDistance(boardSize, startPos, isGoalFn, walls) {
  if (isGoalFn(startPos.row, startPos.col)) {
    return 0;
  }

  const visited = new Uint8Array(boardSize * boardSize);
  const queue = [[startPos.row, startPos.col, 0]];
  visited[startPos.row * boardSize + startPos.col] = 1;

  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  let head = 0;
  while (head < queue.length) {
    const [r, c, dist] = queue[head++];

    for (let d = 0; d < 4; d++) {
      const nr = r + dirs[d][0];
      const nc = c + dirs[d][1];

      if (nr < 0 || nr >= boardSize || nc < 0 || nc >= boardSize) continue;
      const idx = nr * boardSize + nc;
      if (visited[idx]) continue;

      if (!isStepBlockedByWall(r, c, nr, nc, walls)) {
        if (isGoalFn(nr, nc)) {
          return dist + 1;
        }
        visited[idx] = 1;
        queue.push([nr, nc, dist + 1]);
      }
    }
  }

  return Infinity;
}

/**
 * Runs Breadth-First Search (BFS) to verify whether a player at `startPos`
 * can reach at least one goal tile given `walls`.
 *
 * @param {number} boardSize
 * @param {{ row: number, col: number }} startPos
 * @param {(row: number, col: number) => boolean} isGoalFn
 * @param {Array<{ row: number, col: number, orientation: 'H' | 'V' }>} walls
 * @returns {boolean}
 */
export function hasValidPath(boardSize, startPos, isGoalFn, walls) {
  return getShortestPathDistance(boardSize, startPos, isGoalFn, walls) !== Infinity;
}

/**
 * Returns the goal-check predicate for a given player in a given mode.
 */
export function getGoalPredicate(mode, player, hillZone) {
  if (mode === '1v1') {
    const targetRow = player.targetRow;
    return (r, _c) => r === targetRow;
  }
  // 4v4 King of the Hill: every player must retain a path to the Center Hill Zone
  return (r, c) =>
    r >= hillZone.minRow &&
    r <= hillZone.maxRow &&
    c >= hillZone.minCol &&
    c <= hillZone.maxCol;
}

/**
 * Validates that placing `newWall` leaves every active player with at least
 * one valid path to their win condition.
 */
export function validateWallAntiTrap(gameState, newWall) {
  const { boardSize, walls, players, mode, hillZone } = gameState;
  const candidateWalls = [...walls, newWall];

  for (const player of players) {
    const isGoal = getGoalPredicate(mode, player, hillZone);
    if (!hasValidPath(boardSize, player.pos, isGoal, candidateWalls)) {
      return {
        valid: false,
        reason: `Invalid barricade: it would completely trap ${player.nickname} from reaching their objective.`,
      };
    }
  }

  return { valid: true };
}
