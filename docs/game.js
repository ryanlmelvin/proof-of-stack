// Proof of Stack rules: pure, deterministic, no DOM. The whole state is plain
// JSON (the RNG state included), so a game can be saved and restored exactly.

export const COLS = 8;
export const VISIBLE_ROWS = 16;
export const HIDDEN = 2;
export const ROWS = VISIBLE_ROWS + HIDDEN;
export const LOCK_DELAY = 500;
export const MAX_RESETS = 12;
export const MAX_ATTACK_ROWS = 2;
export const SAVE_SCHEMA = 3;
export const AIRDROP = 'A1';
export const CATCH_FOR_AIRDROP = 6;

// Cells are [x, y] inside a square box of size `box`. Order matters: the bug
// index refers to a cell, and rotation keeps cell order.
export const SHAPES = {
  I3: { box: 3, cells: [[0, 1], [1, 1], [2, 1]] },
  V3: { box: 2, cells: [[0, 0], [0, 1], [1, 1]] },
  I4: { box: 4, cells: [[0, 1], [1, 1], [2, 1], [3, 1]] },
  O4: { box: 2, cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  T4: { box: 3, cells: [[1, 0], [0, 1], [1, 1], [2, 1]] },
  S4: { box: 3, cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
  Z4: { box: 3, cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
  J4: { box: 3, cells: [[0, 0], [0, 1], [1, 1], [2, 1]] },
  L4: { box: 3, cells: [[2, 0], [0, 1], [1, 1], [2, 1]] },
  P5: { box: 3, cells: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]] },
  U5: { box: 3, cells: [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1]] },
  // The reward piece: one gold block that clears whatever row it lands in.
  A1: { box: 1, cells: [[0, 0]] },
};
const BASIC = ['I3', 'V3', 'I4', 'O4', 'T4', 'S4', 'Z4', 'J4', 'L4'];
const ADVANCED = [...BASIC, 'P5', 'U5'];

// Not a real recovery word list. Please do not put your life savings in "lambo".
export const WORDS = [
  'moon', 'lambo', 'hodl', 'fomo', 'wagmi', 'rekt', 'ape', 'pump', 'gm', 'yield',
  'whale', 'bro', 'mint', 'fork', 'gas', 'dip', 'diamond', 'hands', 'wen', 'ser',
  'fren', 'ngmi', 'shill', 'degen', 'airdrop', 'stake', 'burn', 'bags', 'floor', 'alpha',
  'based', 'cope', 'vibes', 'token', 'oracle', 'bridge', 'shrimp', 'dao', 'hunter2', 'password1',
  'synergy', 'wifi', 'pizza', 'grandma', 'nonce', 'sticky', 'napkin', 'trust',
];

export const SCORE_ROWS = [0, 100, 300, 600, 1000, 1500];
export const HOLD_FEE = 10;

export function wordsNeeded() { return 12; }
/** Each wallet starts faster than the last, and speeds up with every word recovered. */
export function gravityMs(wallet, words = 0) {
  return Math.max(80, 660 * 0.84 ** (wallet - 1) * 0.98 ** words);
}
/** Pieces that clear nothing before the hacker pushes a row up from below. */
export function attackEvery(wallet) { return Math.max(4, 9 - wallet); }
/** Paid on unlocking a wallet: more for every empty row left above the stack. */
export function walletBonus(wallet, emptyRows) { return 50 * wallet * emptyRows; }
export function bugsPerTen(wallet) { return Math.min(7, 3 + wallet); }

/**
 * Seeded random numbers. Pieces and words draw from `seed`; hacker attack rows draw
 * from `aseed`, so how you play never changes which pieces a shared game deals.
 */
export function rand(s, key = 'seed') {
  s[key] = (s[key] + 0x6D2B79F5) | 0;
  let t = s[key];
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function shuffle(s, list, key = 'seed') {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand(s, key) * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function emptyBoard() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

export function readSharedLink(search) {
  const params = new URLSearchParams(search);
  const g = params.get('g');
  if (!g || !/^[0-9a-z]{1,7}$/.test(g)) return null;
  const seed = parseInt(g, 36);
  if (!Number.isFinite(seed) || seed > 0xFFFFFFFF) return null;
  const s = params.get('s');
  const score = s && /^\d{1,9}$/.test(s) ? Number(s) : null;
  return { seed: seed | 0, score };
}

// A shared challenge can have a genuine score of zero.
export function hasSharedScore(score) {
  return score !== null && score !== undefined;
}

export function newGame(seed = Date.now(), target = null) {
  const s = {
    schema: SAVE_SCHEMA,
    seed: seed | 0,
    aseed: (seed ^ 0x9E3779B9) | 0,
    gameSeed: seed | 0,
    target,
    ms: 0,
    board: emptyBoard(),
    bag: [],
    bugBag: [],
    queue: [],
    piece: null,
    hold: null,
    holdUsed: false,
    score: 0,
    wallet: 1,
    need: wordsNeeded(1),
    words: [],
    totalWords: 0,
    wordOrder: [],
    attack: attackEvery(1),
    caught: 0,
    attacks: 0,
    combo: 0,
    serial: 0,
    gravAcc: 0,
    lockTimer: 0,
    resets: 0,
    lowestY: 0,
    over: null,
    events: [],
  };
  s.wordOrder = shuffle(s, WORDS.map((_, i) => i));
  s.queue = [makePiece(s), makePiece(s)];
  spawn(s);
  return s;
}

function nextType(s) {
  if (!s.bag.length) s.bag = shuffle(s, [...(s.wallet >= 3 ? ADVANCED : BASIC)]);
  return s.bag.pop();
}

function nextHasBug(s) {
  if (!s.bugBag.length) {
    const bugs = bugsPerTen(s.wallet);
    s.bugBag = shuffle(s, Array.from({ length: 10 }, (_, i) => i < bugs));
  }
  return s.bugBag.pop();
}

export function makePiece(s, type = nextType(s), bug) {
  const shape = SHAPES[type];
  const hasBug = bug === undefined ? nextHasBug(s) : bug >= 0;
  return {
    type,
    box: shape.box,
    cells: shape.cells.map((c) => c.slice()),
    bug: bug !== undefined ? bug : (hasBug ? Math.floor(rand(s) * shape.cells.length) : -1),
    x: 0,
    y: 0,
  };
}

function placeAtSpawn(piece) {
  piece.x = Math.floor((COLS - piece.box) / 2);
  piece.y = 1;
}

function resetLock(s) {
  s.gravAcc = 0;
  s.lockTimer = 0;
  s.resets = 0;
  s.lowestY = s.piece.y;
}

function spawn(s, piece) {
  s.piece = piece || s.queue.shift();
  while (s.queue.length < 2) s.queue.push(makePiece(s));
  placeAtSpawn(s.piece);
  resetLock(s);
  if (collides(s.board, s.piece.cells, s.piece.x, s.piece.y)) endGame(s, 'rug');
}

function endGame(s, reason) {
  s.over = reason;
  s.events.push({ type: 'over', reason });
}

export function collides(board, cells, x, y) {
  for (const [cx, cy] of cells) {
    const bx = x + cx;
    const by = y + cy;
    if (bx < 0 || bx >= COLS || by < 0 || by >= ROWS) return true;
    if (board[by][bx]) return true;
  }
  return false;
}

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * Groups of two or more bug cells that touch side to side (not corners).
 * Each group is a list of [x, y] cells.
 */
export function bugGroups(board) {
  const seen = new Set();
  const isBug = (x, y) => x >= 0 && x < COLS && y >= 0 && y < ROWS && board[y][x]?.k === 'b';
  const groups = [];
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      if (!isBug(x, y) || seen.has(y * COLS + x)) continue;
      const cells = [];
      const todo = [[x, y]];
      seen.add(y * COLS + x);
      while (todo.length) {
        const [cx, cy] = todo.pop();
        cells.push([cx, cy]);
        for (const [dx, dy] of SIDES) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (isBug(nx, ny) && !seen.has(ny * COLS + nx)) { seen.add(ny * COLS + nx); todo.push([nx, ny]); }
        }
      }
      if (cells.length >= 2) groups.push(cells);
    }
  }
  return groups;
}

/**
 * Lock a piece into a copy of the board: place, clear rows (full ones, plus the
 * row an Airdrop lands in), collapse, then brick every group of touching bugs
 * (`links`). Used for real locks and for the ghost's danger warning.
 */
export function resolveLock(board, piece, id = 0) {
  let b = board.map((row) => row.slice());
  piece.cells.forEach(([cx, cy], i) => {
    b[piece.y + cy][piece.x + cx] = { k: i === piece.bug ? 'b' : 'p', id };
  });
  const cleared = [];
  const air = piece.type === AIRDROP ? piece.y + piece.cells[0][1] : -1;
  for (let y = 0; y < ROWS; y += 1) if (y === air || b[y].every(Boolean)) cleared.push(y);
  let bugsCleared = 0;
  if (cleared.length) {
    for (const y of cleared) bugsCleared += b[y].filter((c) => c?.k === 'b').length;
    const kept = b.filter((_, y) => !cleared.includes(y));
    while (kept.length < ROWS) kept.unshift(Array(COLS).fill(null));
    b = kept;
  }
  const links = bugGroups(b);
  for (const cells of links) {
    for (const [x, y] of cells) b[y][x] = { k: 'x', id: b[y][x].id };
  }
  return { board: b, cleared, bugsCleared, links };
}

export function ghostY(s) {
  const p = s.piece;
  let y = p.y;
  while (!collides(s.board, p.cells, p.x, y + 1)) y += 1;
  return y;
}

/** True when locking the current piece where it would land links two bugs. */
export function ghostDanger(s) {
  if (!s.piece) return false;
  return resolveLock(s.board, { ...s.piece, y: ghostY(s) }).links.length > 0;
}

function grounded(s) {
  return collides(s.board, s.piece.cells, s.piece.x, s.piece.y + 1);
}

function afterMove(s) {
  if (s.piece.y > s.lowestY) {
    s.lowestY = s.piece.y;
    s.lockTimer = 0;
    s.resets = 0;
  } else if (grounded(s) && s.resets < MAX_RESETS) {
    s.lockTimer = 0;
    s.resets += 1;
  }
}

export function move(s, dx) {
  if (s.over) return false;
  const p = s.piece;
  if (collides(s.board, p.cells, p.x + dx, p.y)) return false;
  p.x += dx;
  afterMove(s);
  return true;
}

const KICKS = [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1]];

export function rotateCells(cells, box, dir) {
  return cells.map(([x, y]) => (dir > 0 ? [box - 1 - y, x] : [y, box - 1 - x]));
}

export function rotate(s, dir = 1) {
  if (s.over) return false;
  const p = s.piece;
  const cells = rotateCells(p.cells, p.box, dir);
  for (const [kx, ky] of KICKS) {
    if (!collides(s.board, cells, p.x + kx, p.y + ky)) {
      p.cells = cells;
      p.x += kx;
      p.y += ky;
      afterMove(s);
      return true;
    }
  }
  return false;
}

export function softDrop(s) {
  if (s.over) return false;
  const p = s.piece;
  if (collides(s.board, p.cells, p.x, p.y + 1)) return false;
  p.y += 1;
  s.score += 1;
  s.gravAcc = 0;
  afterMove(s);
  return true;
}

export function hardDrop(s) {
  if (s.over) return 0;
  const target = ghostY(s);
  const distance = target - s.piece.y;
  s.piece.y = target;
  s.score += 2 * distance;
  s.events.push({ type: 'drop', distance });
  lock(s);
  return distance;
}

export function hold(s) {
  if (s.over || s.holdUsed) return false;
  const current = makePiece(s, s.piece.type, s.piece.bug);
  const fee = Math.min(HOLD_FEE, s.score);
  s.score -= fee;
  s.holdUsed = true;
  if (s.hold) spawn(s, s.hold);
  else spawn(s);
  s.hold = current;
  s.events.push({ type: 'hold', fee });
  return true;
}

export function tick(s, dt) {
  if (s.over) return;
  s.ms += dt;
  s.gravAcc += dt;
  const interval = gravityMs(s.wallet, s.words.length);
  while (s.gravAcc >= interval) {
    s.gravAcc -= interval;
    if (grounded(s)) break;
    s.piece.y += 1;
    afterMove(s);
  }
  if (grounded(s)) {
    s.lockTimer += dt;
    if (s.lockTimer >= LOCK_DELAY) lock(s);
  } else {
    s.lockTimer = 0;
  }
}

function nextWord(s) {
  const word = WORDS[s.wordOrder[s.totalWords % s.wordOrder.length]];
  s.totalWords += 1;
  return word;
}

export function lock(s) {
  s.serial += 1;
  const piece = s.piece;
  const r = resolveLock(s.board, piece, s.serial);
  s.board = r.board;
  s.events.push({ type: 'lock', piece: { ...piece, cells: piece.cells.map((c) => c.slice()) } });
  const lines = r.cleared.length;
  if (lines) {
    s.combo += 1;
    let points = SCORE_ROWS[Math.min(lines, SCORE_ROWS.length - 1)] + 50 * (s.combo - 1);
    points += 25 * r.bugsCleared;
    points *= s.wallet;
    s.score += points;
    const words = [];
    for (let i = 0; i < lines; i += 1) words.push(nextWord(s));
    s.words.push(...words);
    s.events.push({
      type: 'clear', rows: r.cleared, words, combo: s.combo,
      patched: r.bugsCleared, points,
    });
  } else {
    s.combo = 0;
  }
  // Every group of bugs that linked up brings an attack.
  for (const cells of r.links) s.events.push({ type: 'link', cells });
  let attacks = r.links.length;
  if (toppedOut(s)) return endGame(s, 'rug');
  s.caught += r.bugsCleared;
  if (s.words.length >= s.need) {
    // Wallet unlocked: a bonus for headroom, a clean board, a faster round.
    const emptyRows = s.board.slice(HIDDEN).filter((row) => !row.some(Boolean)).length;
    const bonus = walletBonus(s.wallet, emptyRows);
    s.score += bonus;
    s.events.push({ type: 'wallet', wallet: s.wallet, words: s.words.slice(0, s.need), bonus });
    s.wallet += 1;
    s.need = wordsNeeded(s.wallet);
    s.words = [];
    s.board = emptyBoard();
    s.attack = attackEvery(s.wallet);
    attacks = 0;
  } else if (lines >= 2) {
    s.attack = attackEvery(s.wallet);
  } else if (!lines) {
    s.attack -= 1;
    if (s.attack <= 0) {
      attacks += 1;
      s.attack = attackEvery(s.wallet);
    }
  }
  for (let i = 0; i < Math.min(attacks, MAX_ATTACK_ROWS); i += 1) {
    raiseRow(s);
    if (toppedOut(s)) return endGame(s, 'rug');
  }
  while (s.caught >= CATCH_FOR_AIRDROP) {
    s.caught -= CATCH_FOR_AIRDROP;
    s.queue.unshift(makePiece(s, AIRDROP, -1));
    s.events.push({ type: 'airdrop' });
  }
  s.holdUsed = false;
  spawn(s);
}

function toppedOut(s) {
  return s.board.slice(0, HIDDEN).some((row) => row.some(Boolean));
}

/**
 * The hacker's attack: push the whole stack up one row. The new bottom row is
 * bricked cells with one gap and, where it would not touch another bug, one bug.
 */
export function raiseRow(s) {
  const gap = Math.floor(rand(s, 'aseed') * COLS);
  const row = Array.from({ length: COLS }, (_, x) => (x === gap ? null : { k: 'x', id: 0 }));
  const board = [...s.board.slice(1), row];
  const columns = shuffle(s, row.map((_, x) => x).filter((x) => x !== gap), 'aseed');
  for (const x of columns) {
    row[x] = { k: 'b', id: 0 };
    if (!bugGroups(board).length) break;
    row[x] = { k: 'x', id: 0 };
  }
  s.board = board;
  s.attacks += 1;
  s.events.push({ type: 'attack', gap });
}

/** A JSON-safe copy without transient events. */
export function snapshot(s) {
  return JSON.stringify({ ...s, events: [] });
}

export function restore(json) {
  const s = JSON.parse(json);
  if (!s || ![1, 2, SAVE_SCHEMA].includes(s.schema) || !Array.isArray(s.board) || s.board.length !== ROWS || !s.piece) {
    throw new Error('Unrecognized save');
  }
  if (s.schema === 2) {
    // Saves from when touching bugs did nothing until four lined up.
    s.board = resolveLock(s.board, { cells: [], x: 0, y: 0 }).board;
    s.attack = Math.min(s.attack, attackEvery(s.wallet));
  }
  if (s.schema === 1) {
    // Saves from before hacker attacks and Airdrops.
    s.need = wordsNeeded(s.wallet);
    s.attack = attackEvery(s.wallet);
    s.caught = 0;
    s.attacks = 0;
    s.board = resolveLock(s.board, { cells: [], x: 0, y: 0 }).board;
  }
  // Saves from before games could be shared by link.
  if (s.aseed === undefined) s.aseed = s.seed;
  if (s.gameSeed === undefined) s.gameSeed = null;
  if (s.target === undefined) s.target = null;
  if (!Number.isFinite(s.ms)) s.ms = 0;
  s.schema = SAVE_SCHEMA;
  s.events = [];
  return s;
}
