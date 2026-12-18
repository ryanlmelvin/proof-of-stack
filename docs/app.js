import * as G from './game.js';
import { sfx, unlockAudio, setMuted, isMuted, setMusic } from './audio.js';
import { setupUpdates } from './sw-register.js';

const RELEASE = '2.2.0';
const KEY = `proof-of-stack:${new URL('./', document.baseURI).pathname}:`;
const store = {
  get(k) { try { return localStorage.getItem(KEY + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(KEY + k, v); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(KEY + k); } catch { /* Nothing to remove. */ } },
};

// Colour carries state only: blue is yours, red is the hacker's, grey is bricked, gold is a reward.
const LIGHT = {
  bg: '#E4E6EA', ink: '#111318', inkSoft: '#5B606B', line: '#C4C8D0', well: '#FFFFFF',
  mint: '#2457E6', mintDark: '#1A3FA8', mintText: '#1A3FA8', coral: '#E0262F', coralDark: '#B8141D',
  brick: '#6B6F78', brickDark: '#4A4D55', crack: '#B5B8BF', gold: '#C98A00', hood: '#111318',
  ghostLine: 'rgba(17, 19, 24, 0.3)', ghostFill: 'rgba(17, 19, 24, 0.04)', flash: '255, 255, 255',
};
const DARK = {
  bg: '#121418', ink: '#E8EAEE', inkSoft: '#9BA1AC', line: '#343841', well: '#1D2026',
  mint: '#3A6BF0', mintDark: '#2347B8', mintText: '#8FB0FF', coral: '#F0444C', coralDark: '#FF6B70',
  brick: '#555963', brickDark: '#3D4048', crack: '#8A8E97', gold: '#E8A93A', hood: '#111318',
  ghostLine: 'rgba(232, 234, 238, 0.35)', ghostFill: 'rgba(232, 234, 238, 0.05)', flash: '232, 234, 238',
};
const C = { ...LIGHT };

const $ = (sel) => document.querySelector(sel);
const canvas = $('#board');
const ctx = canvas.getContext('2d');
const stage = $('#stage');
const phraseList = $('#phrase');
const overlay = $('#overlay');
const menuDialog = $('#menu-dialog');
const installDialog = $('#install-dialog');
const pauseButton = $('#pause-button');
const muteButton = $('#mute-button');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

let game = null;
let mode = 'title'; // title | playing | paused | over
let best = { score: 0, wallet: 1 };
let shared = null; // A game someone sent by link: { seed, score }.
try { best = { ...best, ...JSON.parse(store.get('best') || '{}') }; } catch { /* Keep defaults. */ }

// ---------- Layout ----------
const L = { w: 0, h: 0, dpr: 1, cell: 30, wellX: 0, wellY: 0, railX: 0, railW: 0, hold: null, next: [] };

function layout() {
  const rect = stage.getBoundingClientRect();
  L.w = rect.width;
  L.h = rect.height;
  L.dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = Math.round(L.w * L.dpr);
  canvas.height = Math.round(L.h * L.dpr);
  const gap = 0.45;
  const rail = 2.5;
  L.cell = Math.max(10, Math.min(44, Math.floor(Math.min((L.w - 8) / (G.COLS + gap + rail), (L.h - 6) / G.VISIBLE_ROWS))));
  const c = L.cell;
  const total = c * (G.COLS + gap + rail);
  L.wellX = Math.round((L.w - total) / 2);
  L.wellY = Math.round(Math.max(3, (L.h - c * G.VISIBLE_ROWS) / 2));
  L.railX = L.wellX + c * (G.COLS + gap);
  L.railW = c * rail;
  const label = Math.max(14, c * 0.55);
  L.label = label;
  L.hold = { x: L.railX, y: L.wellY + label, w: L.railW, h: L.railW };
  const nextTop = L.hold.y + L.hold.h + label + c * 0.5;
  L.next = [0, 1].map((i) => ({ x: L.railX, y: nextTop + i * (L.railW * 0.85 + c * 0.25), w: L.railW, h: L.railW * 0.85 }));
  const lastNext = L.next[L.next.length - 1];
  L.info = { x: L.railX, y: lastNext.y + lastNext.h + c * 0.6, w: L.railW };
  render(performance.now());
}
new ResizeObserver(layout).observe(stage);

// ---------- Drawing ----------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function drawCell(x, y, s, kind, alpha = 1) {
  const pad = Math.max(1, s * 0.07);
  const r = s * 0.14;
  const w = s - pad * 2;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = kind === 'b' ? C.coral : kind === 'x' ? C.brick : kind === 'g' ? C.gold : C.mint;
  rr(x + pad, y + pad, w, w, r); ctx.fill();
  const cx = x + s / 2;
  const cy = y + s / 2;
  if (kind === 'b') {
    if (s >= 16) {
      // A tiny hooded hacker.
      ctx.fillStyle = C.hood;
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.27, Math.PI, 0);
      ctx.lineTo(cx + s * 0.27, cy + s * 0.22);
      ctx.lineTo(cx - s * 0.27, cy + s * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.03, s * 0.16, s * 0.13, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = C.hood;
      ctx.beginPath(); ctx.arc(cx - s * 0.065, cy + s * 0.02, s * 0.035, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + s * 0.065, cy + s * 0.02, s * 0.035, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = C.hood;
      ctx.beginPath(); ctx.arc(cx, cy, s * 0.18, 0, Math.PI * 2); ctx.fill();
    }
  } else if (kind === 'g' && s >= 12) {
    // A tiny parachute crate: the Airdrop.
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx, cy - s * 0.04, s * 0.26, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1, s * 0.045);
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.26, cy - s * 0.04); ctx.lineTo(cx, cy + s * 0.2);
    ctx.lineTo(cx + s * 0.26, cy - s * 0.04);
    ctx.stroke();
    ctx.fillRect(cx - s * 0.08, cy + s * 0.14, s * 0.16, s * 0.14);
  } else if (kind === 'x' && s >= 14) {
    ctx.strokeStyle = C.crack;
    ctx.lineWidth = Math.max(1, s * 0.06);
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.2, cy - s * 0.25); ctx.lineTo(cx, cy - s * 0.02);
    ctx.lineTo(cx - s * 0.08, cy + s * 0.08); ctx.lineTo(cx + s * 0.18, cy + s * 0.26);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawLink(x, y, s, horizontal, color) {
  const t = s * 0.26;
  const pad = Math.max(1, s * 0.07);
  ctx.fillStyle = color;
  if (horizontal) rr(x + s - pad - 2, y + s / 2 - t / 2, pad * 2 + 4, t, t / 3);
  else rr(x + s / 2 - t / 2, y + s - pad - 2, t, pad * 2 + 4, t / 3);
  ctx.fill();
}

function cellXY(bx, by) {
  return [L.wellX + bx * L.cell, L.wellY + (by - G.HIDDEN) * L.cell];
}

function drawBoardCells(board) {
  const s = L.cell;
  for (let y = G.HIDDEN; y < G.ROWS; y += 1) {
    for (let x = 0; x < G.COLS; x += 1) {
      const c = board[y][x];
      if (!c) continue;
      const [px, py] = cellXY(x, y);
      drawCell(px, py, s, c.k);
    }
  }
  for (let y = G.HIDDEN; y < G.ROWS; y += 1) {
    for (let x = 0; x < G.COLS; x += 1) {
      const c = board[y][x];
      if (!c) continue;
      const [px, py] = cellXY(x, y);
      const right = board[y][x + 1];
      const below = y + 1 < G.ROWS ? board[y + 1][x] : null;
      const linkColor = c.k === 'x' ? C.brickDark : C.mintDark;
      if (right && right.id === c.id && c.id) drawLink(px, py, s, true, right.k === 'x' || c.k === 'x' ? C.brickDark : linkColor);
      if (below && below.id === c.id && c.id) drawLink(px, py, s, false, below.k === 'x' || c.k === 'x' ? C.brickDark : linkColor);
    }
  }
}

function drawPieceCells(piece, ox, oy, s, { clipTop = true, alpha = 1 } = {}) {
  const cells = piece.cells.map(([cx, cy], i) => ({ x: ox + cx * s, y: oy + cy * s, k: piece.type === G.AIRDROP ? 'g' : i === piece.bug ? 'b' : 'p', cx, cy }));
  const visible = (c) => !clipTop || c.y >= L.wellY - 0.5;
  for (const c of cells) if (visible(c)) drawCell(c.x, c.y, s, c.k, alpha);
  for (const a of cells) {
    if (!visible(a)) continue;
    for (const b of cells) {
      if (b.cx === a.cx + 1 && b.cy === a.cy) drawLink(a.x, a.y, s, true, C.mintDark);
      if (b.cx === a.cx && b.cy === a.cy + 1 && visible(b)) {
        drawLink(a.x, a.y, s, false, C.mintDark);
      }
    }
  }
}

function drawGhost(now) {
  const p = game.piece;
  const gy = G.ghostY(game);
  if (p.type === G.AIRDROP) {
    // Show the whole row the Airdrop will clear.
    const [, y] = cellXY(0, gy);
    if (y >= L.wellY - 0.5) {
      ctx.fillStyle = 'rgba(201, 138, 0, 0.2)';
      ctx.fillRect(L.wellX, y, G.COLS * L.cell, L.cell);
    }
    return;
  }
  if (gy === p.y) return;
  const danger = G.ghostDanger(game);
  const s = L.cell;
  const pad = Math.max(1.5, s * 0.1);
  ctx.lineWidth = 2;
  ctx.strokeStyle = danger ? C.coral : C.ghostLine;
  ctx.fillStyle = danger ? 'rgba(224, 38, 47, 0.14)' : C.ghostFill;
  ctx.setLineDash(danger ? [] : [4, 3]);
  let topY = Infinity;
  let midX = 0;
  for (const [cx, cy] of p.cells) {
    const [x, y] = cellXY(p.x + cx, gy + cy);
    if (y < L.wellY - 0.5) continue;
    rr(x + pad, y + pad, s - pad * 2, s - pad * 2, s * 0.18);
    ctx.fill(); ctx.stroke();
    if (y < topY) { topY = y; midX = x + s / 2; }
  }
  ctx.setLineDash([]);
  if (danger && topY < Infinity) {
    ctx.font = `800 ${Math.round(s * 0.7)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = C.coral;
    ctx.fillText('!', midX, topY);
  }
}

function drawMini(piece, box, dim) {
  if (!piece) return;
  const xs = piece.cells.map((c) => c[0]);
  const ys = piece.cells.map((c) => c[1]);
  const minX = Math.min(...xs); const maxX = Math.max(...xs);
  const minY = Math.min(...ys); const maxY = Math.max(...ys);
  const cols = maxX - minX + 1;
  const rows = maxY - minY + 1;
  const s = Math.min(L.cell * 0.62, (box.w * 0.82) / Math.max(cols, 2.2), (box.h * 0.82) / Math.max(rows, 2.2));
  const ox = box.x + (box.w - cols * s) / 2 - minX * s;
  const oy = box.y + (box.h - rows * s) / 2 - minY * s;
  drawPieceCells(piece, ox, oy, s, { clipTop: false, alpha: dim ? 0.4 : 1 });
}

function drawRail() {
  const s = L.cell;
  ctx.font = `600 ${Math.round(L.label * 0.72)}px system-ui, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = C.inkSoft;
  ctx.fillText('HODL', L.hold.x + 2, L.hold.y - 3);
  ctx.fillText('Next', L.next[0].x + 2, L.next[0].y - 3);
  for (const box of [L.hold, ...L.next]) {
    ctx.fillStyle = C.well;
    rr(box.x, box.y, box.w, box.h, 8);
    ctx.fill();
  }
  if (game) {
    drawMini(game.hold, L.hold, game.holdUsed);
    game.queue.slice(0, L.next.length).forEach((p, i) => drawMini(p, L.next[i], false));
    drawInfo();
  }
}

function drawInfo() {
  // Beside the board: how close the hacker's next attack is, and progress to an Airdrop.
  const { x, y } = L.info;
  const small = Math.round(L.label * 0.72);
  const big = Math.round(L.label * 0.95);
  const soon = game.attack <= 2;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `600 ${small}px system-ui, sans-serif`;
  ctx.fillStyle = C.inkSoft;
  ctx.fillText('Attack in', x + 2, y);
  ctx.font = `700 ${big}px system-ui, sans-serif`;
  ctx.fillStyle = soon ? C.coralDark : C.ink;
  ctx.fillText(`${game.attack} ${game.attack === 1 ? 'piece' : 'pieces'}`, x + 2, y + small * 1.3);
  const y2 = y + small * 1.3 + big * 1.9;
  ctx.font = `600 ${small}px system-ui, sans-serif`;
  ctx.fillStyle = C.inkSoft;
  ctx.fillText('Airdrop', x + 2, y2);
  const d = Math.max(6, Math.min(12, (L.railW - 4) / G.CATCH_FOR_AIRDROP - 4));
  for (let i = 0; i < G.CATCH_FOR_AIRDROP; i += 1) {
    const px = x + 2 + i * (d + 4);
    const py = y2 + small * 1.45;
    rr(px, py, d, d, 2);
    if (i < game.caught) { ctx.fillStyle = C.gold; ctx.fill(); }
    else { ctx.strokeStyle = C.line; ctx.lineWidth = 1.5; ctx.stroke(); }
  }
}

// ---------- Effects ----------
const fx = { rows: [], parts: [], pops: [], flashes: [], shake: 0, shakeAt: 0, rise: -1, wipe: -1 };

function shake(amount, now) {
  if (reduceMotion.matches) return;
  fx.shake = Math.max(fx.shake, amount);
  fx.shakeAt = now;
}

function burst(x, y, color, count, now) {
  if (reduceMotion.matches) return;
  for (let i = 0; i < count; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const v = 0.05 + Math.random() * 0.25;
    fx.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.12, color, size: 2 + Math.random() * L.cell * 0.15, t0: now, life: 500 + Math.random() * 500 });
  }
}

function pop(text, x, y, { color = C.ink, size = 0.6, dur = 1100, now = performance.now() } = {}) {
  fx.pops.push({ text, x, y, color, size, dur, t0: now });
}

function drawFx(now) {
  const s = L.cell;
  fx.rows = fx.rows.filter((r) => now - r.t0 < 320);
  for (const r of fx.rows) {
    const t = (now - r.t0) / 320;
    ctx.fillStyle = `rgba(${C.flash}, ${0.95 * (1 - t)})`;
    ctx.fillRect(L.wellX, L.wellY + r.vy * s - t * s * 0.2, G.COLS * s, s * (1 + t * 0.4));
  }
  fx.flashes = fx.flashes.filter((f) => now - f.t0 < 160);
  for (const f of fx.flashes) {
    ctx.fillStyle = `rgba(${C.flash}, ${0.55 * (1 - (now - f.t0) / 160)})`;
    for (const [x, y] of f.cells) {
      if (y < G.HIDDEN) continue;
      const [px, py] = cellXY(x, y);
      rr(px + 1, py + 1, s - 2, s - 2, s * 0.2); ctx.fill();
    }
  }
  fx.parts = fx.parts.filter((p) => now - p.t0 < p.life);
  for (const p of fx.parts) {
    const t = now - p.t0;
    ctx.globalAlpha = 1 - t / p.life;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x + p.vx * t, p.y + p.vy * t + 0.0005 * t * t, p.size, p.size);
  }
  ctx.globalAlpha = 1;
  fx.pops = fx.pops.filter((p) => now - p.t0 < p.dur);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  for (const p of fx.pops) {
    const t = (now - p.t0) / p.dur;
    const scale = t < 0.12 ? 0.6 + (t / 0.12) * 0.4 : 1;
    ctx.globalAlpha = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
    ctx.font = `800 ${Math.round(s * p.size * scale)}px system-ui, sans-serif`;
    const y = p.y - t * s * 0.9;
    ctx.lineWidth = Math.max(3, s * 0.16);
    ctx.strokeStyle = C.well;
    ctx.strokeText(p.text, p.x, y);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, y);
  }
  ctx.globalAlpha = 1;
}

// ---------- Render ----------
function render(now) {
  ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
  ctx.clearRect(0, 0, L.w, L.h);
  const s = L.cell;
  let sx = 0;
  let sy = 0;
  if (fx.shake > 0) {
    const t = (now - fx.shakeAt) / 300;
    if (t >= 1) fx.shake = 0;
    else {
      const amp = fx.shake * (1 - t);
      sx = (Math.random() * 2 - 1) * amp;
      sy = (Math.random() * 2 - 1) * amp;
    }
  }
  ctx.translate(sx, sy);
  const ww = G.COLS * s;
  const wh = G.VISIBLE_ROWS * s;
  ctx.fillStyle = C.well;
  rr(L.wellX - 3, L.wellY - 3, ww + 6, wh + 6, 8);
  ctx.fill();
  if (game) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(L.wellX - 2, L.wellY - 2, ww + 4, wh + 4);
    ctx.clip();
    // After an attack the stack slides up one row into place.
    let lift = 0;
    if (fx.rise >= 0) {
      const t = (now - fx.rise) / 160;
      if (t >= 1 || reduceMotion.matches) fx.rise = -1;
      else lift = (1 - t) * s;
    }
    ctx.translate(0, lift);
    drawBoardCells(game.board);
    ctx.translate(0, -lift);
    if (fx.wipe >= 0) {
      // The board was wiped: a brief blue wash over the well fades out.
      const t = (now - fx.wipe) / 450;
      if (t >= 1) fx.wipe = -1;
      else { ctx.fillStyle = `rgba(36, 87, 230, ${0.35 * (1 - t)})`; ctx.fillRect(L.wellX, L.wellY, ww, wh); }
    }
    if (!game.over && mode !== 'title') {
      drawGhost(now);
      const [px, py] = cellXY(game.piece.x, game.piece.y);
      drawPieceCells(game.piece, px, py, s);
    }
    ctx.restore();
  }

  drawRail();
  drawFx(now);
  ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
}

// ---------- HUD ----------
function renderHud() {
  if (!game) return;
  $('#stat-wallet').textContent = game.wallet;
  $('#stat-words').textContent = `${game.words.length}/${game.need}`;
  $('#stat-score').textContent = game.score.toLocaleString();
}



function renderPhrase(newCount = 0) {
  if (!game) { phraseList.replaceChildren(); return; }
  const items = [];
  for (let i = 0; i < game.need; i += 1) {
    const li = document.createElement('li');
    const word = game.words[i];
    if (word) {
      const n = document.createElement('small');
      n.textContent = i + 1;
      li.append(n, word);
      if (i >= game.words.length - newCount) li.classList.add('new');
    } else {
      li.className = 'empty';
      li.textContent = ' ';
      li.setAttribute('aria-hidden', 'true');
    }
    items.push(li);
  }
  phraseList.replaceChildren(...items);
  const target = items[Math.max(0, game.words.length - 1)];
  if (target) {
    const offset = target.getBoundingClientRect().left - phraseList.getBoundingClientRect().left + phraseList.scrollLeft;
    phraseList.scrollLeft = Math.max(0, offset + target.offsetWidth - phraseList.clientWidth + 8);
  }
}

// ---------- Events from the rules ----------
function vibrate(pattern) {
  try { navigator.vibrate?.(pattern); } catch { /* Not supported. */ }
}

const GAME_OVER = {
  rug: ['Rug pulled.', ['Your stack hit the ceiling.', 'Number go up. Too far up.', 'The hacker says thanks.', 'Funds are safu. (They are not.)']],
};
const WALLET_LINES = [
  'Have you tried writing it down?', 'Maybe a sticky note this time.', 'Do not post it in the group chat.',
  'Now forget this one too.', 'Your memory is fine. It is the wallets.', 'One more. What could go wrong?',
];

function handleEvents(now) {
  const events = game.events.splice(0);
  if (!events.length) return;
  const s = L.cell;
  const midX = L.wellX + (G.COLS * s) / 2;
  let newWords = 0;
  let walletDone = false;
  let linked = false;
  let dropped = false;
  for (const e of events) {
    switch (e.type) {
      case 'drop':
        dropped = true;
        if (e.distance > 1) shake(4, now);
        sfx.drop();
        break;
      case 'lock':
        if (!dropped) sfx.lock();
        vibrate(10);
        fx.flashes.push({ cells: e.piece.cells.map(([x, y]) => [e.piece.x + x, e.piece.y + y]), t0: now });
        break;
      case 'clear': {
        newWords += e.words.length;
        sfx.clear(e.rows.length, e.combo);
        vibrate([20, 30, 20]);
        e.rows.forEach((y, i) => {
          const vy = y - G.HIDDEN;
          fx.rows.push({ vy, t0: now });
          const rowY = L.wellY + vy * s + s / 2;
          burst(midX, rowY, C.mint, 14, now);
          pop(`+${e.words[i]}`, midX, rowY, { color: C.mintText, size: 0.62, now });
        });
        const topY = L.wellY + (Math.min(...e.rows) - G.HIDDEN) * s;
        if (e.combo >= 2) pop(`To the moon! ×${e.combo}`, midX, topY - s * 0.8, { color: C.gold, size: 0.68, dur: 1300, now });
        if (e.patched) pop(`Patched ${e.patched} bug${e.patched > 1 ? 's' : ''}`, midX, topY + s * (e.rows.length + 0.4), { color: C.coralDark, size: 0.45, now });
        break;
      }
      case 'link': {
        // Two red blocks touched: they brick over and the hacker attacks.
        sfx.crack();
        vibrate(120);
        let ly = 0;
        for (const [cx, cy] of e.cells) {
          const [x, y] = cellXY(cx, cy);
          burst(x + s / 2, y + s / 2, C.coral, 8, now);
          ly += y / e.cells.length;
        }
        linked = true;
        pop('Linked up! Hacker attack!', midX, Math.max(L.wellY + s, ly - s * 2), { color: C.coralDark, size: 0.6, dur: 1500, now });
        break;
      }
      case 'hold':
        sfx.hold();
        if (e.fee) pop(`−${e.fee} gas`, L.hold.x + L.hold.w / 2, L.hold.y + L.hold.h + s * 0.3, { color: C.inkSoft, size: 0.42, dur: 900, now });
        break;
      case 'wallet':
        walletDone = true;
        sfx.wallet();
        burst(midX, L.wellY + s * 6, C.gold, 40, now);
        pop(`Wallet ${e.wallet} recovered!`, midX, L.wellY + s * 6.5, { color: C.mintText, size: 0.8, dur: 2600, now });
        pop(WALLET_LINES[(e.wallet - 1) % WALLET_LINES.length], midX, L.wellY + s * 7.5, { color: C.ink, size: 0.42, dur: 2600, now });
        if (e.bonus) pop(`Tidy stack bonus +${e.bonus.toLocaleString()}`, midX, L.wellY + s * 8.5, { color: C.gold, size: 0.5, dur: 2600, now });
        fx.wipe = now;
        break;
      case 'attack': {
        sfx.attack();
        vibrate([40, 40, 40]);
        shake(5, now);
        fx.rise = now;
        if (!linked) pop('Hacker attack!', midX, L.wellY + s * (G.VISIBLE_ROWS - 2.2), { color: C.coralDark, size: 0.6, dur: 1300, now });
        break;
      }
      case 'airdrop':
        sfx.airdrop();
        pop('Airdrop!', L.next[0].x + L.next[0].w / 2, L.next[0].y, { color: C.gold, size: 0.55, dur: 1500, now });
        break;
      case 'over':
        gameOver(e.reason);
        break;
      default:
    }
  }
  renderHud();
  renderPhrase(walletDone ? 0 : newWords);
  if (!game.over && events.some((e) => e.type === 'lock')) saveGame();
}

// ---------- Game flow ----------
function saveGame() {
  if (!game) return true;
  if (game.over) { store.del('save'); return true; }
  return store.set('save', G.snapshot(game));
}

function loadSave() {
  const raw = store.get('save');
  if (!raw) return null;
  try { return G.restore(raw); } catch { store.del('save'); return null; }
}

function startGame(seed = (Math.random() * 2 ** 31) | 0, target = null) {
  unlockAudio();
  game = G.newGame(seed);
  game.target = target;
  if (shared) {
    // The link has done its job; a reload should not offer it again.
    shared = null;
    try { history.replaceState(null, '', location.pathname); } catch { /* Keep the address. */ }
  }
  fx.pops.length = 0;
  fx.parts.length = 0;
  setMode('playing');
  renderHud();
  renderPhrase();
  saveGame();
}

function resumeGame() {
  unlockAudio();
  if (!game) return;
  setMode('playing');
}

function pauseGame() {
  if (mode !== 'playing') return;
  setMode('paused');
  saveGame();
}

function gameOver(reason) {
  sfx.over();
  store.del('save');
  const isBest = game.score > best.score;
  if (isBest) best.score = game.score;
  best.wallet = Math.max(best.wallet, game.wallet);
  store.set('best', JSON.stringify(best));
  recordGame();
  mode = 'over';
  setTimeout(() => showOver(reason, isBest), 800);
}

function setMode(next) {
  mode = next;
  pauseButton.disabled = mode !== 'playing';
  if (mode === 'playing') overlay.hidden = true;
  else if (mode === 'paused') showPaused();
  last = performance.now();
}

function card(html) {
  overlay.innerHTML = `<div class="card">${html}</div>`;
  overlay.hidden = false;
  const primary = overlay.querySelector('[data-primary]');
  primary?.focus({ preventScroll: true });
}

const RULES = `<ul class="rules">
  <li>Clear 12 rows to recover your phrase and unlock the wallet, wiping the board.</li>
  <li><b class="hacker">Red blocks are the hacker's.</b> If two touch, a row gets shoved up from below.</li>
  <li>A row also comes up every few pieces. Clearing rows holds it off.</li>
  <li>Clear 6 red blocks to earn an <b class="reward">Airdrop</b>: a gold block that clears any row it lands in.</li>
  <li>Hit the ceiling and it's over.</li>
</ul>`;

function controlsHint() {
  return matchMedia('(pointer: coarse)').matches
    ? 'Drag to move · Tap to rotate · Flick ↓ to drop · Flick ↑ to HODL'
    : '← → move · ↑ rotate · Space drop · C hold';
}

function showTitle(saved) {
  const bestLine = best.score ? `<p class="tagline">All-time high: <b>${best.score.toLocaleString()}</b> · Wallet ${best.wallet}</p>` : '';
  card(`<h1>Proof of Stack</h1>
    <p class="tagline">You forgot the seed phrase for your crypto wallet! Clear rows to remember it while a hacker tries to bury you.</p>
    ${RULES}
    <p class="fine">${controlsHint()}</p>
    ${shared ? `<p><b>Someone sent you their game.</b> Same pieces, same words.${shared.score ? ` Score to beat: <b>${shared.score.toLocaleString()}</b>.` : ''}</p>` : bestLine}
    <div class="actions">
      ${saved ? `<button type="button" class="chip" data-act="new">New game</button><button type="button" class="chip${shared ? '' : ' chip-go'}" data-act="resume"${shared ? '' : ' data-primary'}>Resume</button>` : ''}
      ${shared ? '<button type="button" class="chip chip-go" data-act="shared" data-primary>Play their game</button>' : ''}
      ${!saved && !shared ? '<button type="button" class="chip chip-go" data-act="new" data-primary>Mint new wallet</button>' : ''}
      ${!saved && shared ? '<button type="button" class="chip" data-act="new">New game</button>' : ''}
    </div>
    <p class="fine">Not financial advice. Barely a game.</p>`);
}

function showPaused() {
  card(`<h2>Paused</h2>
    <p class="tagline">HODLing.</p>
    <p>Wallet ${game.wallet} · ${game.words.length}/${game.need} words · ${game.score.toLocaleString()}</p>
    <div class="actions">
      <button type="button" class="chip" data-act="new">New game</button>
      <button type="button" class="chip chip-go" data-act="resume" data-primary>Resume</button>
    </div>`);
}

function showOver(reason, isBest) {
  const [title, subs] = GAME_OVER[reason] || GAME_OVER.rug;
  const sub = subs[Math.floor(Math.random() * subs.length)];
  card(`<h2>${title}</h2>
    <p class="tagline">${sub}</p>
    <p class="big">${game.score.toLocaleString()}</p>
    ${isBest ? '<p><b class="you">New all-time high.</b></p>' : `<p class="fine">All-time high: ${best.score.toLocaleString()}</p>`}
    <p>Reached wallet ${game.wallet} · ${game.totalWords} words remembered · ${clock(game.ms)}</p>
    ${game.target ? `<p>${game.score > game.target ? '<b class="you">You beat the shared score</b>' : 'Shared score to beat:'} ${game.score > game.target ? 'of ' : ''}${game.target.toLocaleString()}${game.score > game.target ? '.' : ''}</p>` : ''}
    <div class="actions">
      <button type="button" class="chip" data-act="share">Share</button>
      ${game.target && game.gameSeed !== null ? '<button type="button" class="chip" data-act="retry">Retry</button>' : ''}
      <button type="button" class="chip chip-go" data-act="new" data-primary>Mint new wallet</button>
    </div>`);
}

overlay.addEventListener('click', (event) => {
  const act = event.target.closest('[data-act]')?.dataset.act;
  if (act === 'new') startGame();
  if (act === 'resume') resumeGame();
  if (act === 'shared' && shared) startGame(shared.seed, shared.score || null);
  if (act === 'retry') startGame(game.gameSeed, game.target);
  if (act === 'share') share(resultText(), event.target.closest('button'));
});

// ---------- Sharing and stats ----------
const HOME = new URL('./', location.href);
HOME.search = '';
HOME.hash = '';

function clock(ms) {
  const total = Math.floor((ms || 0) / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** A link that deals the same game: g is the seed, s the score to beat. Nothing personal. */
function gameLink(g) {
  if (g.gameSeed === null || g.gameSeed === undefined) return HOME.href;
  return `${HOME.href}?g=${(g.gameSeed >>> 0).toString(36)}&s=${g.score}`;
}

function readSharedLink() {
  const params = new URLSearchParams(location.search);
  const g = params.get('g');
  if (!g || !/^[0-9a-z]{1,7}$/.test(g)) return null;
  const seed = parseInt(g, 36);
  if (!Number.isFinite(seed) || seed > 0xFFFFFFFF) return null;
  const s = params.get('s');
  const score = s && /^\d{1,9}$/.test(s) ? Number(s) : 0;
  return { seed: seed | 0, score };
}

function resultText() {
  return [
    `Proof of Stack: rug pulled at wallet ${game.wallet}`,
    `${game.score.toLocaleString()} points · ${game.totalWords} words · lasted ${clock(game.ms)}`,
    `Same game, see if you last longer: ${gameLink(game)}`,
  ].join('\n');
}

async function share(text, button) {
  if (navigator.share) {
    try { await navigator.share({ text }); return; } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }
  let label = 'Copied';
  try { await navigator.clipboard.writeText(text); } catch { label = 'Could not copy'; }
  if (!button) return;
  const original = button.dataset.label || button.textContent;
  button.dataset.label = original;
  button.textContent = label;
  setTimeout(() => { button.textContent = original; }, 1600);
}

// How long each finished game lasted, in minutes: under 1, 1 to 2, 2 to 4, and so on.
const TIME_EDGES = [1, 2, 4, 6, 10];
const TIME_LABELS = ['Under 1m', '1 to 2m', '2 to 4m', '4 to 6m', '6 to 10m', '10m or more'];
let stats = { games: 0, words: 0, ms: 0, times: TIME_LABELS.map(() => 0) };
try {
  const savedStats = JSON.parse(store.get('stats') || 'null');
  if (savedStats && Array.isArray(savedStats.times) && savedStats.times.length === TIME_LABELS.length) stats = { ...stats, ...savedStats };
} catch { /* Keep defaults. */ }

function recordGame() {
  const minutes = (game.ms || 0) / 60000;
  let bucket = TIME_EDGES.findIndex((edge) => minutes < edge);
  if (bucket < 0) bucket = TIME_EDGES.length;
  stats.games += 1;
  stats.words += game.totalWords;
  stats.ms += game.ms || 0;
  stats.times[bucket] += 1;
  store.set('stats', JSON.stringify(stats));
}

function statsText() {
  const most = Math.max(1, ...stats.times);
  const bars = TIME_LABELS.map((label, i) => `${'█'.repeat(Math.round((stats.times[i] / most) * 10)) || '·'} ${stats.times[i]}  ${label}`);
  return [
    `Proof of Stack: ${stats.games} ${stats.games === 1 ? 'game' : 'games'}, ${stats.words.toLocaleString()} words remembered`,
    `Best ${best.score.toLocaleString()} · furthest wallet ${best.wallet} · ${clock(stats.ms)} played`,
    'How long I lasted:',
    ...bars,
    HOME.href,
  ].join('\n');
}

function renderStats() {
  const box = $('#stats');
  $('#share-stats-button').hidden = !stats.games;
  if (!stats.games) { box.innerHTML = '<p class="fine">Finish a game and your numbers show up here.</p>'; return; }
  const most = Math.max(1, ...stats.times);
  box.innerHTML = `<p>${stats.games} ${stats.games === 1 ? 'game' : 'games'} · best ${best.score.toLocaleString()} · furthest wallet ${best.wallet} · ${stats.words.toLocaleString()} words</p>
    <p class="fine">How long your games lasted</p>
    <ul class="times">${TIME_LABELS.map((label, i) => `<li><span>${label}</span><i style="width:${Math.round((stats.times[i] / most) * 100)}%"></i><b>${stats.times[i]}</b></li>`).join('')}</ul>`;
}

// ---------- Actions ----------
function act(name) {
  if (mode !== 'playing' || !game || game.over) return false;
  let ok = false;
  switch (name) {
    case 'left': ok = G.move(game, -1); if (ok) sfx.move(); break;
    case 'right': ok = G.move(game, 1); if (ok) sfx.move(); break;
    case 'cw': ok = G.rotate(game, 1); if (ok) sfx.rotate(); break;
    case 'ccw': ok = G.rotate(game, -1); if (ok) sfx.rotate(); break;
    case 'soft': ok = G.softDrop(game); break;
    case 'hard': G.hardDrop(game); ok = true; break;
    case 'hold': ok = G.hold(game); break;
    default:
  }
  return ok;
}

// ---------- Touch / pointer ----------
let touch = null;
const inside = (box, x, y) => box && x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;

canvas.addEventListener('pointerdown', (e) => {
  unlockAudio();
  if (mode !== 'playing' || touch) return;
  e.preventDefault();
  try { canvas.setPointerCapture(e.pointerId); } catch { /* Capture is optional. */ }
  touch = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), lx: e.clientX, ly: e.clientY, axis: null, serial: game.serial, dead: false };
});

function flick(dx, dy, elapsed) {
  return elapsed < 180 && Math.abs(dy) >= 60 && Math.abs(dy) > 2 * Math.abs(dx);
}

canvas.addEventListener('pointermove', (e) => {
  if (!touch || e.pointerId !== touch.id || touch.dead || mode !== 'playing') return;
  if (game.serial !== touch.serial) { touch.dead = true; return; }
  const dx = e.clientX - touch.x0;
  const dy = e.clientY - touch.y0;
  const elapsed = performance.now() - touch.t0;
  if (!touch.axis) {
    if (Math.hypot(dx, dy) < 12) return;
    touch.axis = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
  }
  if (touch.axis === 'v') {
    if (flick(dx, dy, elapsed)) {
      act(dy > 0 ? 'hard' : 'hold');
      touch.dead = true;
      return;
    }
    const step = L.cell * 0.6;
    while (e.clientY - touch.ly >= step) {
      touch.ly += step;
      if (!act('soft')) break;
    }
  } else {
    const step = L.cell * 0.8;
    while (e.clientX - touch.lx >= step) { touch.lx += step; act('right'); }
    while (e.clientX - touch.lx <= -step) { touch.lx -= step; act('left'); }
  }
});

canvas.addEventListener('pointerup', (e) => {
  if (!touch || e.pointerId !== touch.id) return;
  const t = touch;
  touch = null;
  if (t.dead || mode !== 'playing') return;
  const dx = e.clientX - t.x0;
  const dy = e.clientY - t.y0;
  const elapsed = performance.now() - t.t0;
  const rect = canvas.getBoundingClientRect();
  if (!t.axis && Math.hypot(dx, dy) < 10 && elapsed < 300) {
    if (inside(L.hold, e.clientX - rect.left, e.clientY - rect.top)) act('hold');
    else act('cw');
    return;
  }
  if (t.axis === 'v' && game.serial === t.serial && flick(dx, dy, elapsed)) act(dy > 0 ? 'hard' : 'hold');
});
canvas.addEventListener('pointercancel', () => { touch = null; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- Keyboard ----------
const KEYMAP = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'soft', ArrowUp: 'cw', KeyX: 'cw', KeyZ: 'ccw',
  Space: 'hard', KeyC: 'hold', ShiftLeft: 'hold', ShiftRight: 'hold',
};
const REPEATS = { left: [150, 45], right: [150, 45], soft: [60, 40] };
const held = new Map();

document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'KeyP' || e.code === 'Escape') {
    e.preventDefault();
    if (mode === 'playing') pauseGame();
    else if (mode === 'paused') resumeGame();
    return;
  }
  const name = KEYMAP[e.code];
  if (!name) {
    if ((e.code === 'Enter') && mode !== 'playing') overlay.querySelector('[data-primary]')?.click();
    return;
  }
  if (mode !== 'playing') return;
  e.preventDefault();
  unlockAudio();
  if (e.repeat) return;
  if (name === 'left') held.delete('right');
  if (name === 'right') held.delete('left');
  act(name);
  if (REPEATS[name]) held.set(name, { code: e.code, next: performance.now() + REPEATS[name][0] });
});
document.addEventListener('keyup', (e) => {
  for (const [name, h] of held) if (h.code === e.code) held.delete(name);
});
window.addEventListener('blur', () => held.clear());

function keyRepeat(now) {
  for (const [name, h] of held) {
    while (now >= h.next) {
      act(name);
      h.next += REPEATS[name][1];
    }
  }
}

// ---------- Header controls ----------
pauseButton.addEventListener('click', () => pauseGame());
setMuted(store.get('muted') === '1');
function renderMute() {
  muteButton.setAttribute('aria-pressed', String(isMuted()));
  muteButton.setAttribute('aria-label', isMuted() ? 'Unmute sound' : 'Mute sound');
  muteButton.title = muteButton.getAttribute('aria-label');
}
renderMute();
muteButton.addEventListener('click', () => {
  unlockAudio();
  setMuted(!isMuted());
  store.set('muted', isMuted() ? '1' : '0');
  renderMute();
});

// Theme: auto follows the system; light or dark is forced by the menu.
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
let themeChoice = store.get('theme') || 'auto';
function applyTheme() {
  const dark = themeChoice === 'dark' || (themeChoice === 'auto' && darkQuery.matches);
  Object.assign(C, dark ? DARK : LIGHT);
  if (themeChoice === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = themeChoice;
  $('meta[name="theme-color"]').content = C.bg;
  document.querySelectorAll('[data-theme-choice]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeChoice === themeChoice)));
}
applyTheme();
darkQuery.addEventListener('change', applyTheme);
document.querySelectorAll('[data-theme-choice]').forEach((b) => b.addEventListener('click', () => {
  themeChoice = b.dataset.themeChoice;
  if (themeChoice === 'auto') store.del('theme'); else store.set('theme', themeChoice);
  applyTheme();
}));

$('#release-id').textContent = RELEASE;
$('#menu-button').addEventListener('click', () => {
  pauseGame();
  renderStats();
  menuDialog.showModal();
});
$('#share-stats-button').addEventListener('click', (event) => share(statsText(), event.currentTarget));
menuDialog.addEventListener('close', () => $('#menu-button').focus({ preventScroll: true }));
$('#new-game-button').addEventListener('click', () => {
  menuDialog.close();
  startGame();
});

// Install: always visible in the browser, hidden once installed.
const standalone = matchMedia('(display-mode: standalone)');
const installButton = $('#install-button');
let installPrompt = null;
function updateInstallButton() {
  installButton.hidden = standalone.matches || navigator.standalone === true;
}
updateInstallButton();
standalone.addEventListener('change', updateInstallButton);
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  installButton.hidden = true;
  if (installDialog.open) installDialog.close();
});
installButton.addEventListener('click', async () => {
  pauseGame();
  if (installPrompt) {
    const prompt = installPrompt;
    installPrompt = null;
    try {
      await prompt.prompt();
      await prompt.userChoice;
      return;
    } catch { /* Fall back to instructions. */ }
  }
  installDialog.showModal();
});
installDialog.addEventListener('close', () => installButton.focus({ preventScroll: true }));

// Pause when the app is hidden; keep the game safe.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { pauseGame(); saveGame(); }
});
window.addEventListener('pagehide', () => saveGame());

setupUpdates({
  beforeReload() {
    if (mode === 'playing') setMode('paused');
    return saveGame();
  },
});

// ---------- Main loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(50, now - last);
  last = now;
  if (mode === 'playing' && game && !game.over) {
    keyRepeat(now);
    G.tick(game, dt);
  }
  if (game) handleEvents(now);
  setMusic(mode === 'playing' && game && !game.over ? (game.wallet >= 3 ? 'fast' : 'main') : null);
  render(now);
  requestAnimationFrame(frame);
}

const saved = loadSave();
if (saved) {
  game = saved;
  renderHud();
  renderPhrase();
}
pauseButton.disabled = true;
shared = readSharedLink();
showTitle(Boolean(saved));
layout();
requestAnimationFrame(frame);
