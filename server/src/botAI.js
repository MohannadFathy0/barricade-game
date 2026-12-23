import {
  getGoalPredicate,
  getShortestPathDistance,
  hasWallCollision,
  validateWallAntiTrap,
} from './pathfinding.js';
import { getValidPawnMoves } from './gameLogic.js';

/**
 * Finds the leading opponent (the opponent closest to winning).
 */
function getLeadingOpponent(gameState, botId) {
  const { boardSize, players, walls, mode, hillZone, scores } = gameState;
  const opponents = players.filter((p) => p.id !== botId);
  if (opponents.length === 0) return null;

  let leader = opponents[0];
  let bestThreat = -Infinity;

  for (const opp of opponents) {
    const isGoal = getGoalPredicate(mode, opp, hillZone);
    const dist = getShortestPathDistance(boardSize, opp.pos, isGoal, walls);
    const scoreBonus = mode === 'koth' && scores ? (scores[opp.id] || 0) * 2.5 : 0;
    const threat = scoreBonus - dist;
    if (threat > bestThreat) {
      bestThreat = threat;
      leader = opp;
    }
  }

  return leader;
}

/**
 * Picks a top optimal pawn move using BFS shortest-path distance to the bot's goal,
 * randomly breaking ties among equally optimal moves so games stay varied.
 */
function pickBestMove(gameState, bot) {
  const validMoves = getValidPawnMoves(gameState, bot.id);
  if (validMoves.length === 0) return null;

  const isGoal = getGoalPredicate(gameState.mode, bot, gameState.hillZone);

  let bestDist = Infinity;
  let bestMoves = [];

  for (const move of validMoves) {
    const dist = getShortestPathDistance(gameState.boardSize, move, isGoal, gameState.walls);
    if (dist < bestDist) {
      bestDist = dist;
      bestMoves = [move];
    } else if (dist === bestDist) {
      bestMoves.push(move);
    }
  }

  const chosen = bestMoves[Math.floor(Math.random() * bestMoves.length)];
  return { move: chosen, dist: bestDist, validMoves };
}

/**
 * Generates candidate wall placements near a target position to keep evaluation fast.
 */
function getCandidateWallsNear(pos, boardSize, radius = 2) {
  const candidates = [];
  const minR = Math.max(0, pos.row - radius);
  const maxR = Math.min(boardSize - 2, pos.row + radius - 1);
  const minC = Math.max(0, pos.col - radius);
  const maxC = Math.min(boardSize - 2, pos.col + radius - 1);

  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      candidates.push({ row: r, col: c, orientation: 'H' });
      candidates.push({ row: r, col: c, orientation: 'V' });
    }
  }
  return candidates;
}

/**
 * Evaluates candidate walls to find the one that maximizes net delay against the leader.
 */
function findBestWall(gameState, bot, leader, radius = 2) {
  if (bot.wallsRemaining <= 0 || !leader) return null;

  const { boardSize, walls, mode, hillZone } = gameState;
  const botGoal = getGoalPredicate(mode, bot, hillZone);
  const oppGoal = getGoalPredicate(mode, leader, hillZone);

  const curBotDist = getShortestPathDistance(boardSize, bot.pos, botGoal, walls);
  const curOppDist = getShortestPathDistance(boardSize, leader.pos, oppGoal, walls);

  const candidates = getCandidateWallsNear(leader.pos, boardSize, radius);
  const scoredWalls = [];
  let bestGain = 0;

  for (const cand of candidates) {
    if (!hasWallCollision(cand, walls, boardSize).valid) continue;
    if (!validateWallAntiTrap(gameState, cand).valid) continue;

    const nextWalls = [...walls, cand];
    const nextOppDist = getShortestPathDistance(boardSize, leader.pos, oppGoal, nextWalls);
    const nextBotDist = getShortestPathDistance(boardSize, bot.pos, botGoal, nextWalls);

    const oppDelay = nextOppDist - curOppDist;
    const selfDelay = nextBotDist - curBotDist;
    const gain = oppDelay * 2.0 - selfDelay * 1.4;

    if (oppDelay > 0 && gain > 0) {
      scoredWalls.push({ wall: cand, gain });
      if (gain > bestGain) bestGain = gain;
    }
  }

  if (scoredWalls.length === 0) return null;

  // Pick randomly among top-tier walls within 0.4 of the best gain for variety
  const topWalls = scoredWalls.filter((w) => w.gain >= bestGain - 0.4);
  return topWalls[Math.floor(Math.random() * topWalls.length)];
}

/**
 * Chooses the next action for a bot:
 * returns { type: 'move', row, col } | { type: 'wall', row, col, orientation } | null
 */
export function chooseBotAction(gameState, botId, level = 'medium') {
  const bot = gameState.players.find((p) => p.id === botId);
  if (!bot) return null;

  const moveInfo = pickBestMove(gameState, bot);
  if (!moveInfo) return null;

  const leader = getLeadingOpponent(gameState, botId);

  // EASY: 30% random move, 15% casual wall, otherwise optimal move
  if (level === 'easy') {
    if (bot.wallsRemaining > 0 && leader && Math.random() < 0.15) {
      const cands = getCandidateWallsNear(leader.pos, gameState.boardSize, 1);
      for (let i = cands.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [cands[i], cands[j]] = [cands[j], cands[i]];
      }
      for (const c of cands) {
        if (
          hasWallCollision(c, gameState.walls, gameState.boardSize).valid &&
          validateWallAntiTrap(gameState, c).valid
        ) {
          return { type: 'wall', ...c };
        }
      }
    }

    if (Math.random() < 0.3) {
      const randMove = moveInfo.validMoves[Math.floor(Math.random() * moveInfo.validMoves.length)];
      return { type: 'move', row: randMove.row, col: randMove.col };
    }
    return { type: 'move', row: moveInfo.move.row, col: moveInfo.move.col };
  }

  // MEDIUM: Always optimal BFS move; places a blocking wall ~45% of the time if it delays leader by >= 2
  if (level === 'medium') {
    if (bot.wallsRemaining > 0 && leader && moveInfo.dist > 0 && Math.random() < 0.45) {
      const wallChoice = findBestWall(gameState, bot, leader, 1);
      if (wallChoice && wallChoice.gain >= 2.0) {
        return { type: 'wall', ...wallChoice.wall };
      }
    }
    return { type: 'move', row: moveInfo.move.row, col: moveInfo.move.col };
  }

  // HARD: Tactical wall placement whenever a wall gives strong net advantage over moving
  if (bot.wallsRemaining > 0 && leader && moveInfo.dist > 0) {
    const oppGoal = getGoalPredicate(gameState.mode, leader, gameState.hillZone);
    const curOppDist = getShortestPathDistance(
      gameState.boardSize,
      leader.pos,
      oppGoal,
      gameState.walls
    );
    const wallChoice = findBestWall(gameState, bot, leader, 2);

    // Prioritize blocking if opponent is close to winning or wall gives strong delay
    // Add slight tactical variance when not in immediate danger so bots don't repeat scripts
    const urgent = curOppDist <= 3 && wallChoice && wallChoice.gain >= 1.5;
    const strongBlock = wallChoice && wallChoice.gain >= 2.5 && Math.random() < 0.75;
    if (urgent || strongBlock) {
      return { type: 'wall', ...wallChoice.wall };
    }
  }

  return { type: 'move', row: moveInfo.move.row, col: moveInfo.move.col };
}

/**
 * Evaluates a board position from `meId`'s perspective using BFS path race + wall economy.
 */
function evaluatePosition(boardSize, players, walls, mode, hillZone, meId) {
  const me = players.find((p) => p.id === meId);
  if (!me) return -Infinity;

  const myGoal = getGoalPredicate(mode, me, hillZone);
  const myDist = getShortestPathDistance(boardSize, me.pos, myGoal, walls);
  if (myDist === 0) return 1000;

  let minOppDist = Infinity;
  let oppWallSum = 0;
  let oppCount = 0;

  for (const opp of players) {
    if (opp.id === meId) continue;
    const oppGoal = getGoalPredicate(mode, opp, hillZone);
    const d = getShortestPathDistance(boardSize, opp.pos, oppGoal, walls);
    if (d === 0) return -1000;
    if (d < minOppDist) minOppDist = d;
    oppWallSum += opp.wallsRemaining;
    oppCount++;
  }

  const avgOppWalls = oppCount > 0 ? oppWallSum / oppCount : 0;
  return (minOppDist - myDist) * 3.0 + (me.wallsRemaining - avgOppWalls) * 0.35;
}

/**
 * Simulates the leading opponent's best 1-ply pawn move response to a candidate state.
 */
function simulateOpponentBestReply(gameState, players, walls, meId) {
  const simState = { ...gameState, players, walls };
  const leader = getLeadingOpponent(simState, meId);
  if (!leader) {
    return evaluatePosition(
      gameState.boardSize,
      players,
      walls,
      gameState.mode,
      gameState.hillZone,
      meId
    );
  }

  const oppMoves = getValidPawnMoves(simState, leader.id);
  if (oppMoves.length === 0) {
    return evaluatePosition(
      gameState.boardSize,
      players,
      walls,
      gameState.mode,
      gameState.hillZone,
      meId
    );
  }

  let worstForMe = Infinity;
  for (const m of oppMoves) {
    const nextPlayers = players.map((p) =>
      p.id === leader.id ? { ...p, pos: { row: m.row, col: m.col } } : p
    );
    const score = evaluatePosition(
      gameState.boardSize,
      nextPlayers,
      walls,
      gameState.mode,
      gameState.hillZone,
      meId
    );
    if (score < worstForMe) worstForMe = score;
  }

  return worstForMe;
}

/**
 * Pro-level Hint Engine (smarter than Hard Bot):
 * Uses 2-ply Minimax lookahead over all legal pawn moves and expanded tactical wall
 * placements (radius 3 around the leading opponent) to find the highest-value play.
 */
export function chooseProHint(gameState, playerId) {
  const me = gameState.players.find((p) => p.id === playerId);
  if (!me) return null;

  const { boardSize, players, walls, mode, hillZone } = gameState;
  const myGoal = getGoalPredicate(mode, me, hillZone);
  const validMoves = getValidPawnMoves(gameState, playerId);

  // 1. Instant win check
  for (const m of validMoves) {
    if (myGoal(m.row, m.col)) {
      return { type: 'move', row: m.row, col: m.col };
    }
  }

  let bestAction = null;
  let bestScore = -Infinity;

  // 2. Evaluate every legal pawn move with 2-ply opponent-reply lookahead
  for (const m of validMoves) {
    const nextPlayers = players.map((p) =>
      p.id === playerId ? { ...p, pos: { row: m.row, col: m.col } } : p
    );
    const score = simulateOpponentBestReply(gameState, nextPlayers, walls, playerId);
    if (score > bestScore) {
      bestScore = score;
      bestAction = { type: 'move', row: m.row, col: m.col };
    }
  }

  // 3. Evaluate expanded tactical walls (radius 3 around leader) with 2-ply lookahead
  if (me.wallsRemaining > 0) {
    const leader = getLeadingOpponent(gameState, playerId);
    if (leader) {
      const candidates = getCandidateWallsNear(leader.pos, boardSize, 3);
      const nextPlayers = players.map((p) =>
        p.id === playerId ? { ...p, wallsRemaining: p.wallsRemaining - 1 } : p
      );

      for (const cand of candidates) {
        if (!hasWallCollision(cand, walls, boardSize).valid) continue;
        if (!validateWallAntiTrap(gameState, cand).valid) continue;

        const nextWalls = [...walls, cand];
        const score = simulateOpponentBestReply(gameState, nextPlayers, nextWalls, playerId);
        // Require a slight edge over moving so we don't waste walls on ties
        if (score > bestScore + 0.15) {
          bestScore = score;
          bestAction = { type: 'wall', ...cand };
        }
      }
    }
  }

  return bestAction;
}
