import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGameState,
  getValidPawnMoves,
  applyPawnMove,
  applyWallPlacement,
  applyTurnTimeout,
} from '../src/gameLogic.js';
import { hasWallCollision, validateWallAntiTrap } from '../src/pathfinding.js';

test('1v1 Classic: initial state, pawn movement, and jump over adjacent pawn', () => {
  const state = createGameState({
    mode: '1v1',
    wallLimit: 7,
    lobbyPlayers: [
      { id: 'p1', nickname: 'Alice', team: 'gold', connected: true },
      { id: 'p2', nickname: 'Bob', team: 'cyan', connected: true },
    ],
  });

  assert.equal(state.boardSize, 9);
  assert.equal(state.players[0].pos.row, 8);
  assert.equal(state.players[0].pos.col, 4);
  assert.equal(state.players[1].pos.row, 0);
  assert.equal(state.players[1].pos.col, 4);

  // Place pawns adjacent to test straight jump
  state.players[0].pos = { row: 4, col: 4 };
  state.players[1].pos = { row: 3, col: 4 };
  const moves = getValidPawnMoves(state, 'p1');
  assert.ok(moves.some((m) => m.row === 2 && m.col === 4), 'Should allow straight jump over adjacent pawn');

  // Block straight jump with horizontal wall -> diagonal jump should be allowed
  state.walls.push({ id: 'w1', row: 2, col: 4, orientation: 'H', placedBy: 'p2', team: 'cyan' });
  const diagMoves = getValidPawnMoves(state, 'p1');
  assert.ok(!diagMoves.some((m) => m.row === 2 && m.col === 4), 'Straight jump should be blocked');
  assert.ok(diagMoves.some((m) => m.row === 3 && m.col === 3), 'Diagonal left jump should be allowed');
  assert.ok(diagMoves.some((m) => m.row === 3 && m.col === 5), 'Diagonal right jump should be allowed');
});

test('Wall collision: prevents overlapping and intersecting walls', () => {
  const existing = [{ row: 3, col: 3, orientation: 'H' }];
  assert.equal(hasWallCollision({ row: 3, col: 3, orientation: 'H' }, existing, 9).valid, false);
  assert.equal(hasWallCollision({ row: 3, col: 3, orientation: 'V' }, existing, 9).valid, false);
  assert.equal(hasWallCollision({ row: 3, col: 4, orientation: 'H' }, existing, 9).valid, false);
  assert.equal(hasWallCollision({ row: 3, col: 2, orientation: 'H' }, existing, 9).valid, false);
  assert.equal(hasWallCollision({ row: 3, col: 5, orientation: 'H' }, existing, 9).valid, true);
});

test('BFS Anti-Trap: rejects wall that completely seals a player from their goal', () => {
  const state = createGameState({
    mode: '1v1',
    wallLimit: 9,
    lobbyPlayers: [
      { id: 'p1', nickname: 'Alice', team: 'gold', connected: true },
      { id: 'p2', nickname: 'Bob', team: 'cyan', connected: true },
    ],
  });

  // Put p2 in top-left corner (0,0) and box them in
  state.players[1].pos = { row: 0, col: 0 };
  // Place vertical wall blocking (0,0)-(0,1) and (1,0)-(1,1)
  state.walls.push({ id: 'w1', row: 0, col: 0, orientation: 'V' });
  // Now placing a horizontal wall at (1,0) would trap p2 completely inside {(0,0), (1,0)}
  const check = validateWallAntiTrap(state, { row: 1, col: 0, orientation: 'H' });
  assert.equal(check.valid, false);
  assert.match(check.reason, /trap Bob/i);

  // Applying via applyWallPlacement should also reject
  const res = applyWallPlacement(state, 'p1', 1, 0, 'H');
  assert.equal(res.ok, false);
});

test('KOTH Free-For-All (2-5 players): equal distance spawns and instant win on reaching center (6,6)', () => {
  const state = createGameState({
    mode: 'koth',
    wallLimit: 5,
    lobbyPlayers: [
      { id: 'p1', nickname: 'Alpha', team: 'ffa', connected: true },
      { id: 'p2', nickname: 'Bravo', team: 'ffa', connected: true },
      { id: 'p3', nickname: 'Charlie', team: 'ffa', connected: true },
      { id: 'p4', nickname: 'Delta', team: 'ffa', connected: true },
      { id: 'p5', nickname: 'Echo', team: 'ffa', connected: true },
    ],
  });

  assert.equal(state.boardSize, 13);
  assert.equal(state.players.length, 5);
  // Every player must start at exact Manhattan distance 6 from center (6,6)
  for (const p of state.players) {
    const dist = Math.abs(p.pos.row - 6) + Math.abs(p.pos.col - 6);
    assert.equal(dist, 6, `${p.nickname} should be distance 6 from center (6,6)`);
  }

  // Move Alpha right next to center (6,5) and step onto center (6,6) to win immediately
  state.players[0].pos = { row: 6, col: 5 };
  const res = applyPawnMove(state, 'p1', 6, 6);
  assert.equal(res.ok, true);
  assert.equal(state.status, 'finished');
  assert.equal(state.winner.id, 'p1');
});

test('Turn timeout: auto-plays the best pawn move (shortest BFS path to goal) without placing walls', () => {
  const state = createGameState({
    mode: '1v1',
    wallLimit: 7,
    lobbyPlayers: [
      { id: 'p1', nickname: 'Alice', team: 'gold', connected: true },
      { id: 'p2', nickname: 'Bob', team: 'cyan', connected: true },
    ],
  });

  // p1 starts at (8,4) targeting row 0. Best move is straight up to (7,4).
  applyTurnTimeout(state);
  assert.equal(state.players[0].pos.row, 7);
  assert.equal(state.players[0].pos.col, 4);
  assert.equal(state.players[0].wallsRemaining, 7, 'Timeout should never place walls');
  assert.equal(state.walls.length, 0);
  assert.equal(state.currentTurnIndex, 1);
});

test('KOTH chain-jump: players can jump over multiple consecutive pawns without getting body-blocked', () => {
  const state = createGameState({
    mode: 'koth',
    wallLimit: 5,
    lobbyPlayers: [
      { id: 'p1', nickname: 'Alpha', team: 'ffa', connected: true },
      { id: 'p2', nickname: 'Bravo', team: 'ffa', connected: true },
      { id: 'p3', nickname: 'Charlie', team: 'ffa', connected: true },
    ],
  });

  state.players[0].pos = { row: 6, col: 3 };
  state.players[1].pos = { row: 6, col: 4 };
  state.players[2].pos = { row: 6, col: 5 };

  const moves = getValidPawnMoves(state, 'p1');
  assert.ok(
    moves.some((m) => m.row === 6 && m.col === 6),
    'Should chain-jump over both Bravo and Charlie to land on (6,6)'
  );
});
