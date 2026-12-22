import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COLS, ROWS, emptyBoard, newGame, resolveLock, bugGroups, makePiece, rotate,
  hardDrop, hold, tick, snapshot, restore, ghostDanger, move, wordsNeeded, LOCK_DELAY,
} from '../docs/game.js';
import * as G from '../docs/game.js';

const P = (k, id = 99) => ({ k, id });

function fillRow(board, y, except = -1, kind = 'p') {
  for (let x = 0; x < COLS; x += 1) if (x !== except) board[y][x] = P(kind);
}

test('placing a full row clears it and collapses the stack', () => {
  const board = emptyBoard();
  fillRow(board, ROWS - 1, 0);
  board[ROWS - 2][3] = P('p');
  const piece = { cells: [[0, 0]], bug: -1, x: 0, y: ROWS - 1 };
  const r = resolveLock(board, piece, 1);
  assert.deepEqual(r.cleared, [ROWS - 1]);
  assert.equal(r.board[ROWS - 1][3]?.k, 'p');
  assert.equal(r.board[ROWS - 2].every((c) => c === null), true);
});

test('two bugs touching side to side turn into bricked cells', () => {
  for (const [bx, by, px, py] of [[2, ROWS - 1, 2, ROWS - 2], [2, ROWS - 1, 3, ROWS - 1]]) {
    const board = emptyBoard();
    board[by][bx] = P('b');
    const r = resolveLock(board, { cells: [[0, 0]], bug: 0, x: px, y: py }, 1);
    assert.equal(r.links.length, 1);
    assert.equal(r.board[by][bx].k, 'x');
    assert.equal(r.board[py][px].k, 'x');
    assert.equal(bugGroups(r.board).length, 0);
  }
});

test('bugs touching only at a corner, or apart, are safe', () => {
  const board = emptyBoard();
  board[ROWS - 1][2] = P('b');
  board[ROWS - 1][3] = P('p');
  assert.equal(resolveLock(board, { cells: [[0, 0]], bug: 0, x: 3, y: ROWS - 2 }, 1).links.length, 0);
  assert.equal(resolveLock(board, { cells: [[0, 0]], bug: 0, x: 4, y: ROWS - 1 }, 1).links.length, 0);
});

test('a careless clear can drop one bug onto another', () => {
  const board = emptyBoard();
  board[ROWS - 1][0] = P('b');
  fillRow(board, ROWS - 2, 0);
  board[ROWS - 3][0] = P('b');
  const r = resolveLock(board, { cells: [[0, 0]], bug: -1, x: 0, y: ROWS - 2 }, 1);
  assert.deepEqual(r.cleared, [ROWS - 2]);
  assert.equal(r.links.length, 1);
});

test('linking two bugs brings a hacker attack straight away', () => {
  const s = newGame(9);
  s.board[ROWS - 1][0] = P('b');
  s.piece = { type: 'I3', box: 1, cells: [[0, 0]], bug: 0, x: 0, y: 2 };
  assert.equal(ghostDanger(s), true);
  const countdown = s.attack;
  hardDrop(s);
  assert.equal(s.attacks, 1);
  assert.equal(s.attack, countdown - 1);
  assert.equal(s.board[ROWS - 2][0].k, 'x');
  assert.equal(s.board[ROWS - 3][0].k, 'x');
  assert.ok(s.events.some((e) => e.type === 'link'));
  assert.equal(s.over, null);
});

test('the bug bag deals the configured share of bug pieces', () => {
  const s = newGame(42);
  let bugs = 0;
  for (let i = 0; i < 100; i += 1) if (makePiece(s).bug >= 0) bugs += 1;
  assert.equal(bugs, G.bugsPerTen(1) * 10);
});

test('rotation keeps the bug on the same cell', () => {
  const s = newGame(7);
  s.piece = makePiece(s, 'L4', 0);
  s.piece.x = 3; s.piece.y = 5;
  const before = s.piece.cells[0];
  assert.ok(rotate(s, 1));
  assert.notDeepEqual(s.piece.cells[0], before);
  assert.equal(s.piece.bug, 0);
});

test('hold swaps once per piece and charges a small gas fee', () => {
  const s = newGame(3);
  s.score = 100;
  const type = s.piece.type;
  assert.equal(hold(s), true);
  assert.equal(s.hold.type, type);
  assert.equal(s.score, 90);
  assert.equal(hold(s), false);
});

test('gravity and lock delay lock the piece eventually', () => {
  const s = newGame(11);
  const serial = s.serial;
  for (let i = 0; i < 200 && s.serial === serial; i += 1) tick(s, 100);
  assert.equal(s.serial, serial + 1);
  assert.ok(s.events.some((e) => e.type === 'lock'));
  tick(s, LOCK_DELAY);
});

test('clearing rows recovers words and completes a wallet', () => {
  const s = newGame(5);
  s.words = Array(wordsNeeded(1) - 1).fill('x');
  fillRow(s.board, ROWS - 1, 0);
  s.piece = { type: 'I3', box: 3, cells: [[0, 0]], bug: -1, x: 0, y: 2 };
  hardDrop(s);
  assert.equal(s.wallet, 2);
  assert.equal(s.words.length, 0);
  assert.ok(s.events.some((e) => e.type === 'wallet'));
});

test('ghost danger is false when the drop is safe', () => {
  const s = newGame(9);
  s.piece = makePiece(s, 'O4', 0);
  s.piece.x = 3; s.piece.y = 2;
  assert.equal(ghostDanger(s), false);
  move(s, 1);
});

test('a save round-trips exactly', () => {
  const s = newGame(1234);
  hardDrop(s);
  const copy = restore(snapshot(s));
  hardDrop(s);
  hardDrop(copy);
  assert.deepEqual(copy.board, s.board);
  assert.equal(copy.piece.type, s.piece.type);
});

test('unlocking a wallet wipes the board and pays a headroom bonus', () => {
  const s = newGame(5);
  s.words = Array(G.wordsNeeded(1) - 1).fill('x');
  fillRow(s.board, ROWS - 1, 0);
  s.board[ROWS - 2][5] = P('p');
  s.piece = { type: 'I3', box: 1, cells: [[0, 0]], bug: -1, x: 0, y: 3 };
  const before = s.score;
  hardDrop(s);
  assert.equal(s.wallet, 2);
  assert.equal(s.board.every((row) => row.every((c) => c === null)), true);
  assert.ok(s.score - before >= G.walletBonus(1, 14));
});

test('pieces that clear nothing bring a hacker attack that pushes the stack up', () => {
  const s = newGame(11);
  s.attack = 1;
  s.board[ROWS - 1][0] = P('p');
  s.piece = { type: 'I3', box: 1, cells: [[0, 0]], bug: -1, x: 7, y: 3 };
  hardDrop(s);
  assert.equal(s.attack, G.attackEvery(1));
  assert.equal(s.board[ROWS - 2][0]?.k, 'p');
  assert.equal(s.board[ROWS - 2][7]?.k, 'p');
  const bottom = s.board[ROWS - 1];
  assert.equal(bottom.filter((c) => c === null).length, 1);
  assert.ok(bottom.filter((c) => c?.k === 'b').length <= 1);
  assert.ok(s.events.some((e) => e.type === 'attack'));
});

test('an attack row never links bugs on its own', () => {
  for (let seed = 1; seed <= 200; seed += 1) {
    const s = newGame(seed);
    for (let x = 0; x < COLS; x += 2) s.board[ROWS - 1][x] = P('b');
    G.raiseRow(s);
    assert.equal(bugGroups(s.board).length, 0, `seed ${seed}`);
  }
});

test('clearing two rows at once resets the attack countdown', () => {
  const s = newGame(3);
  s.attack = 2;
  fillRow(s.board, ROWS - 1, 0);
  fillRow(s.board, ROWS - 2, 0);
  s.piece = { type: 'I3', box: 2, cells: [[0, 0], [0, 1]], bug: -1, x: 0, y: 3 };
  hardDrop(s);
  assert.equal(s.attack, G.attackEvery(1));
});

test('catching enough bugs earns an Airdrop that clears the row it lands in', () => {
  const s = newGame(8);
  s.caught = G.CATCH_FOR_AIRDROP - 4;
  fillRow(s.board, ROWS - 1, 0);
  for (let x = 1; x <= 7; x += 2) s.board[ROWS - 1][x] = P('b');
  s.attack = 5;
  s.board[ROWS - 2][4] = P('p');
  s.piece = { type: 'I3', box: 1, cells: [[0, 0]], bug: -1, x: 0, y: 3 };
  hardDrop(s);
  assert.equal(s.piece.type, G.AIRDROP);
  assert.equal(s.queue.length, 2);
  assert.equal(s.caught, 0);
  const words = s.words.length;
  s.piece.x = 0;
  hardDrop(s);
  assert.equal(s.words.length, words + 1);
  assert.equal(s.board.every((row) => row.every((c) => c === null)), true);
  assert.equal(s.queue.length, 2);
});

test('an old save gains the new fields', () => {
  const s = newGame(2);
  const old = JSON.parse(snapshot(s));
  old.schema = 1; delete old.attack; delete old.caught; delete old.attacks; old.need = 24;
  const r = restore(JSON.stringify(old));
  assert.equal(r.attack, G.attackEvery(1));
  assert.equal(r.schema, G.SAVE_SCHEMA);
  assert.equal(r.need, 12);
  assert.equal(r.caught, 0);
});

// A simple greedy player: tries every column and rotation, prefers low, flat, hole-free stacks.
function botMove(s) {
  let bestScore = Infinity;
  let best = null;
  const p = s.piece;
  let cells = p.cells;
  for (let r = 0; r < 4; r += 1) {
    for (let x = -2; x < COLS; x += 1) {
      if (G.collides(s.board, cells, x, p.y)) continue;
      let y = p.y;
      while (!G.collides(s.board, cells, x, y + 1)) y += 1;
      const res = resolveLock(s.board, { ...p, cells, x, y });
      let cost = res.links.length * 40 - res.cleared.length * 30;
      for (let cx = 0; cx < COLS; cx += 1) {
        let seen = false;
        for (let cy = 0; cy < ROWS; cy += 1) {
          if (res.board[cy][cx]) { if (!seen) { cost += (ROWS - cy) * 1.5; seen = true; } } else if (seen) cost += 12;
        }
      }
      if (cost < bestScore) { bestScore = cost; best = { r, x }; }
    }
    cells = G.rotateCells(cells, p.box, 1);
  }
  return best;
}

test('a greedy bot plays whole games without breaking the rules', () => {
  for (let seed = 1; seed <= 12; seed += 1) {
    const s = newGame(seed * 7919);
    let pieces = 0;
    while (!s.over && pieces < 3000) {
      const m = botMove(s);
      if (m) {
        for (let i = 0; i < m.r; i += 1) s.piece.cells = G.rotateCells(s.piece.cells, s.piece.box, 1);
        s.piece.x = m.x;
      }
      hardDrop(s);
      pieces += 1;
      assert.equal(s.board.length, ROWS);
      assert.ok(s.queue.length >= 2 && s.queue.length <= 4);
      assert.ok(s.attack >= 1 && s.attack <= G.attackEvery(1));
      s.events.length = 0;
    }
  }
});

test('two games from one seed deal the same pieces however the hacker attacks', () => {
  const a = newGame(777);
  const b = newGame(777);
  const dealt = (s, attackFirst) => {
    const types = [];
    for (let i = 0; i < 40; i += 1) {
      if (attackFirst && i % 5 === 0) G.raiseRow(s);
      const p = makePiece(s);
      types.push(`${p.type}:${p.bug}`);
    }
    return types;
  };
  assert.deepEqual(dealt(a, false), dealt(b, true));
  assert.equal(a.gameSeed, 777);
});

test('play time adds up while the game runs', () => {
  const s = newGame(4);
  tick(s, 16);
  tick(s, 16);
  assert.equal(s.ms, 32);
});

test('a genuine zero-score shared game keeps its target through replay and saved progress', () => {
  const original = newGame(777);
  while (!original.over && original.ms < 240_000) tick(original, 100);
  assert.equal(original.over, 'rug');
  assert.equal(original.score, 0);
  const shared = G.readSharedLink(`?g=${(original.gameSeed >>> 0).toString(36)}&s=${original.score}`);
  assert.deepEqual(shared, { seed: 777, score: 0 });
  assert.equal(G.hasSharedScore(shared.score), true);
  const challenge = newGame(shared.seed, shared.score);
  assert.equal(challenge.target, 0);
  const saved = restore(snapshot(challenge));
  assert.equal(saved.target, 0);
  assert.equal(G.hasSharedScore(saved.target), true);
  const retry = newGame(saved.gameSeed, saved.target);
  assert.equal(retry.target, 0);
  assert.equal(retry.gameSeed, 777);
  assert.deepEqual(retry.piece, challenge.piece);
});

test('missing or invalid shared scores do not create a target, but positive scores still do', () => {
  for (const query of ['?g=ll', '?g=ll&s=', '?g=ll&s=-1', '?g=ll&s=nope', '?g=ll&s=1.5']) {
    const shared = G.readSharedLink(query);
    assert.deepEqual(shared, { seed: 777, score: null });
    assert.equal(G.hasSharedScore(shared.score), false);
    assert.equal(newGame(shared.seed, shared.score).target, null);
  }
  assert.deepEqual(G.readSharedLink('?g=ll&s=123'), { seed: 777, score: 123 });
  assert.equal(G.hasSharedScore(123), true);
  assert.equal(G.hasSharedScore(newGame(777).target), false);
  assert.equal(G.readSharedLink('?g=not-a-seed&s=0'), null);
});
