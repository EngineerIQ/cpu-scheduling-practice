/**
 * Background grid that lights up around the mouse or a tap. The square under the mouse stays
 * lit; entering a new square also lights a random half of its neighbours, which then fade.
 * Purely decorative. It draws only while something is fading.
 */
const CELL = 40;
const POINTER_ALPHA = 0.784;
const NEIGHBOUR_CHANCE = 0.5;
const FADE_MS = 830;

const canvas = document.createElement('canvas');
canvas.className = 'bg-canvas';
canvas.setAttribute('aria-hidden', 'true');
const ctx = canvas.getContext('2d');
document.body.prepend(canvas);

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const trail = new Map(); // "col,row" -> { col, row, alpha }
let current = null; // square under the mouse
let frame = 0;
let last = 0;

function resize() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  wake();
}

function square(col, row, alpha) {
  ctx.globalAlpha = alpha;
  ctx.strokeRect(col * CELL, row * CELL, CELL, CELL);
}

function draw(now) {
  const fade = Math.max(0, now - last) / FADE_MS;
  last = now;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  // Read every time, because the theme can change.
  ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--glow');
  ctx.lineWidth = 1;
  if (current) square(current.col, current.row, POINTER_ALPHA);
  for (const [key, cell] of trail) {
    cell.alpha -= fade;
    if (cell.alpha <= 0) trail.delete(key);
    else square(cell.col, cell.row, cell.alpha);
  }
  frame = trail.size ? requestAnimationFrame(draw) : 0;
}

function wake() {
  if (frame) return;
  last = performance.now();
  frame = requestAnimationFrame(draw);
}

function lightNeighbours({ col, row }) {
  for (let c = col - 1; c <= col + 1; c++) {
    for (let r = row - 1; r <= row + 1; r++) {
      const key = `${c},${r}`;
      if ((c === col && r === row) || trail.has(key) || Math.random() >= NEIGHBOUR_CHANCE) continue;
      trail.set(key, { col: c, row: r, alpha: 1 });
    }
  }
}

const squareAt = (e) => ({ col: Math.floor(e.clientX / CELL), row: Math.floor(e.clientY / CELL) });

addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  const next = squareAt(e);
  if (current && current.col === next.col && current.row === next.row) return;
  current = next;
  if (!reducedMotion.matches) lightNeighbours(current);
  wake();
}, { passive: true });

// A finger has no resting position, so a tap lights its squares once and they all fade.
addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch' || reducedMotion.matches) return;
  const tapped = squareAt(e);
  trail.set(`${tapped.col},${tapped.row}`, { ...tapped, alpha: 1 });
  lightNeighbours(tapped);
  wake();
}, { passive: true });

document.documentElement.addEventListener('pointerleave', () => { current = null; wake(); });
addEventListener('resize', resize);
resize();
