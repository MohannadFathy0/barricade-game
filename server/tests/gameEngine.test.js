import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGameState,
  getValidPawnMoves,
  applyPawnMove,
  applyWallPlacement,
  applyTrickCard,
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

test('Jump rules: 2 players in a line can jump, 3 in a line cannot jump, and no one can jump onto the goal', () => {
  const state = createGameState({
    mode: 'koth',
    wallLimit: 5,
    lobbyPlayers: [
      { id: 'p1', nickname: 'Alpha', team: 'ffa', connected: true },
      { id: 'p2', nickname: 'Bravo', team: 'ffa', connected: true },
      { id: 'p3', nickname: 'Charlie', team: 'ffa', connected: true },
    ],
  });

  // 3 players in a line (6,2), (6,3), (6,4) -> p1 cannot jump over p2 & p3
  state.players[0].pos = { row: 6, col: 2 };
  state.players[1].pos = { row: 6, col: 3 };
  state.players[2].pos = { row: 6, col: 4 };
  const threeInLineMoves = getValidPawnMoves(state, 'p1');
  assert.ok(!threeInLineMoves.some((m) => m.row === 6 && m.col === 5), '3 players in a line cannot chain-jump');
  assert.ok(!threeInLineMoves.some((m) => m.row === 5 && m.col === 3), '3 players in a line cannot diagonal-jump');

  // 2 players in a line away from goal -> p1 CAN jump over p2
  state.players[2].pos = { row: 0, col: 0 };
  const twoInLineMoves = getValidPawnMoves(state, 'p1');
  assert.ok(twoInLineMoves.some((m) => m.row === 6 && m.col === 4), '2 players in a line should allow straight jump');

  // 2 players in a line where landing tile IS the KOTH goal (6,6) -> cannot jump onto goal
  state.players[0].pos = { row: 6, col: 4 };
  state.players[1].pos = { row: 6, col: 5 };
  const jumpToGoalMoves = getValidPawnMoves(state, 'p1');
  assert.ok(!jumpToGoalMoves.some((m) => m.row === 6 && m.col === 6), 'Cannot jump onto Center goal (6,6)');

  // 1v1: cannot jump onto target edge row (row 0)
  const duel = createGameState({
    mode: '1v1',
    wallLimit: 7,
    lobbyPlayers: [
      { id: 'p1', nickname: 'Alice', team: 'gold', connected: true },
      { id: 'p2', nickname: 'Bob', team: 'cyan', connected: true },
    ],
  });
  duel.players[0].pos = { row: 2, col: 4 };
  duel.players[1].pos = { row: 1, col: 4 };
  const duelJumpMoves = getValidPawnMoves(duel, 'p1');
  assert.ok(!duelJumpMoves.some((m) => m.row === 0 && m.col === 4), 'Cannot jump onto 1v1 goal row');
});

test('KOTH trick cards: deals 1 unique random card per player and leaves 1v1 unaffected', () => {
  const koth = createGameState({
    mode: 'koth',
    wallLimit: 7,
    lobbyPlayers: [
      { id: 'p1', nickname: 'A', team: 'ffa', connected: true },
      { id: 'p2', nickname: 'B', team: 'ffa', connected: true },
      { id: 'p3', nickname: 'C', team: 'ffa', connected: true },
      { id: 'p4', nickname: 'D', team: 'ffa', connected: true },
      { id: 'p5', nickname: 'E', team: 'ffa', connected: true },
    ],
  });

  const ids = koth.players.map((p) => p.trickCard?.id);
  assert.equal(new Set(ids).size, 5, 'All 5 players should receive distinct trick cards');
  for (const p of koth.players) {
    assert.equal(p.trickCard.used, false);
  }

  const duel = createGameState({
    mode: '1v1',
    wallLimit: 7,
    lobbyPlayers: [
      { id: 'p1', nickname: 'A', team: 'gold', connected: true },
      { id: 'p2', nickname: 'B', team: 'cyan', connected: true },
    ],
  });
  assert.equal(duel.players[0].trickCard, undefined);
});

test('KOTH trick cards: balanced effects (fortify, freeze, double_step, phase_walk, wall_breaker)', () => {
  const makeState = () =>
    createGameState({
      mode: 'koth',
      wallLimit: 5,
      lobbyPlayers: [
        { id: 'p1', nickname: 'Alpha', team: 'ffa', connected: true },
        { id: 'p2', nickname: 'Bravo', team: 'ffa', connected: true },
        { id: 'p3', nickname: 'Charlie', team: 'ffa', connected: true },
      ],
    });

  // Fortify: +2 walls, free action
  const s1 = makeState();
  s1.players[0].trickCard = { id: 'fortify', name: 'Fortify', needsTarget: null, used: false };
  assert.equal(applyTrickCard(s1, 'p1').ok, true);
  assert.equal(s1.players[0].wallsRemaining, 7);
  assert.equal(s1.currentTurnIndex, 0, 'Fortify should not end turn');
  assert.equal(applyTrickCard(s1, 'p1').ok, false, 'Cannot reuse card');

  // Freeze: target skips next turn
  const s2 = makeState();
  s2.players[0].trickCard = { id: 'freeze', name: 'Freeze', needsTarget: 'opponent', used: false };
  assert.equal(applyTrickCard(s2, 'p1', { targetPlayerId: 'p2' }).ok, true);
  assert.equal(s2.players[1].skipNextTurn, true);
  const moveRes = applyPawnMove(s2, 'p1', 11, 6);
  assert.equal(moveRes.ok, true);
  assert.deepEqual(moveRes.skippedNames, ['Bravo']);
  assert.equal(s2.currentTurnIndex, 2, 'Turn should skip Bravo and go to Charlie');

  // Double Step: 2 moves, 2nd step cannot enter Center (6,6)
  const s3 = makeState();
  s3.players[0].pos = { row: 8, col: 6 };
  s3.players[0].trickCard = { id: 'double_step', name: 'Double Step', needsTarget: null, used: false };
  assert.equal(applyTrickCard(s3, 'p1').ok, true);
  const firstStep = applyPawnMove(s3, 'p1', 7, 6);
  assert.equal(firstStep.ok, true);
  assert.equal(firstStep.doubleStepContinuing, true);
  assert.equal(s3.currentTurnIndex, 0);
  const step2Moves = getValidPawnMoves(s3, 'p1');
  assert.ok(!step2Moves.some((m) => m.row === 6 && m.col === 6), '2nd step cannot enter Center');
  assert.equal(applyWallPlacement(s3, 'p1', 0, 0, 'H').ok, false, 'Cannot place wall on bonus step');

  // Phase Walk: pass through 1 barricade, cannot enter Center (6,6)
  const s4 = makeState();
  s4.players[0].pos = { row: 7, col: 6 };
  s4.walls.push({ id: 'w_mid', row: 6, col: 6, orientation: 'H' });
  s4.players[0].trickCard = { id: 'phase_walk', name: 'Phase Walk', needsTarget: null, used: false };
  assert.equal(applyTrickCard(s4, 'p1').ok, true);
  const phaseMoves = getValidPawnMoves(s4, 'p1');
  assert.ok(!phaseMoves.some((m) => m.row === 6 && m.col === 6), 'Phase Walk cannot enter Center');

  s4.players[0].pos = { row: 5, col: 4 };
  s4.walls.push({ id: 'w_side', row: 4, col: 4, orientation: 'H' });
  const sidePhaseMoves = getValidPawnMoves(s4, 'p1');
  assert.ok(sidePhaseMoves.some((m) => m.row === 4 && m.col === 4), 'Phase Walk should pass through side wall');

  // Phase Walk: cannot enter a closed box that has no path to the goal
  const s4b = makeState();
  // Seal top-left corner (0,0)-(1,0) into a closed box with walls
  s4b.walls.push({ id: 'box_v', row: 0, col: 0, orientation: 'V' });
  s4b.walls.push({ id: 'box_h', row: 1, col: 0, orientation: 'H' });
  s4b.players[0].pos = { row: 0, col: 1 };
  s4b.players[0].trickCard = { id: 'phase_walk', name: 'Phase Walk', needsTarget: null, used: false };
  assert.equal(applyTrickCard(s4b, 'p1').ok, true);
  const closedBoxMoves = getValidPawnMoves(s4b, 'p1');
  assert.ok(!closedBoxMoves.some((m) => m.row === 0 && m.col === 0), 'Phase Walk must not enter a closed box without the goal');

  // Wall Breaker: destroys wall and blocks entering Center this turn
  const s5 = makeState();
  s5.players[0].pos = { row: 7, col: 6 };
  s5.walls.push({ id: 'w_break', row: 6, col: 6, orientation: 'H' });
  s5.players[0].trickCard = { id: 'wall_breaker', name: 'Wall Breaker', needsTarget: 'wall', used: false };
  assert.equal(applyTrickCard(s5, 'p1', { wallId: 'w_break' }).ok, true);
  assert.equal(s5.walls.length, 0);
  const wbMoves = getValidPawnMoves(s5, 'p1');
  assert.ok(!wbMoves.some((m) => m.row === 6 && m.col === 6), 'Cannot enter Center on same turn as Wall Breaker');

  // Diagonal Dash: allows diagonal steps around open corners, blocks walls and Center (6,6)
  const s6 = makeState();
  s6.players[0].pos = { row: 7, col: 7 };
  s6.walls.push({ id: 'diag_block', row: 7, col: 7, orientation: 'H' }); // blocks (7,7)->(8,7) and (7,8)->(8,8)
  s6.players[0].trickCard = { id: 'diagonal_dash', name: 'Diagonal Dash', needsTarget: null, used: false };
  assert.equal(applyTrickCard(s6, 'p1').ok, true);
  const diagMoves = getValidPawnMoves(s6, 'p1');
  assert.ok(!diagMoves.some((m) => m.row === 8 && m.col === 8), 'Diagonal Dash must not pass through a wall');
  assert.ok(diagMoves.some((m) => m.row === 6 && m.col === 8), 'Should allow diagonal step when corner is open');
  assert.ok(!diagMoves.some((m) => m.row === 6 && m.col === 6), 'Diagonal Dash cannot enter Center');

  // Knockback: pushes opponent 1 tile away from Center (6,6)
  const s7 = makeState();
  s7.players[1].pos = { row: 5, col: 6 };
  s7.players[0].trickCard = { id: 'knockback', name: 'Knockback', needsTarget: 'opponent', used: false };
  assert.equal(applyTrickCard(s7, 'p1', { targetPlayerId: 'p2' }).ok, true);
  assert.deepEqual(s7.players[1].pos, { row: 4, col: 6 });

  // Wall Snatch: steals 1 barricade from opponent
  const s8 = makeState();
  s8.players[0].trickCard = { id: 'wall_snatch', name: 'Wall Snatch', needsTarget: 'opponent', used: false };
  assert.equal(applyTrickCard(s8, 'p1', { targetPlayerId: 'p2' }).ok, true);
  assert.equal(s8.players[0].wallsRemaining, 6);
  assert.equal(s8.players[1].wallsRemaining, 4);

  // Aegis Shield: +1 wall and blocks opponent targeted tricks
  const s9 = makeState();
  s9.players[0].trickCard = { id: 'shield', name: 'Aegis Shield', needsTarget: null, used: false };
  s9.players[1].trickCard = { id: 'freeze', name: 'Freeze', needsTarget: 'opponent', used: false };
  assert.equal(applyTrickCard(s9, 'p1').ok, true);
  assert.equal(s9.players[0].wallsRemaining, 6);
  assert.equal(s9.players[0].shielded, true);
  applyPawnMove(s9, 'p1', 11, 6);
  const blockedFreeze = applyTrickCard(s9, 'p2', { targetPlayerId: 'p1' });
  assert.equal(blockedFreeze.ok, false, 'Shield should block Freeze');
});
