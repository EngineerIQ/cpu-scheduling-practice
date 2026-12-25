/** The "video" player for the Explain feature: renders frames from explainer.js in a dialog. */
import { ALGORITHMS } from './scheduler.js';
import { buildFrames } from './explainer.js?v=3';

const $ = (id) => document.getElementById(id);

const player = {
  frames: [],
  index: 0,
  playing: false,
  timer: null,
  processes: [],
  solution: null,
  total: 1,
  columns: [],
};

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'style') node.setAttribute('style', value);
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

const indexOf = (pid) => player.processes.findIndex((p) => p.id === pid);
const chip = (pid) => el('span', { class: `ex-chip c${indexOf(pid)}`, text: pid });
const pct = (t) => `${(t / player.total) * 100}%`;

/** Caption mini-markup → DOM: [P1] chip, {cls|text} highlight, **bold**. Built with textContent only. */
function rich(text) {
  const nodes = [];
  const pattern = /\[(P\d+)\]|\{(\w+)\|([^}]*)\}|\*\*([^*]+)\*\*/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) nodes.push(document.createTextNode(text.slice(last, match.index)));
    if (match[1]) nodes.push(chip(match[1]));
    else if (match[2]) nodes.push(el('span', { class: `hl ${match[2]}`, text: match[3] }));
    else nodes.push(el('b', { text: match[4] }));
    last = match.index + match[0].length;
  }
  if (last < text.length) nodes.push(document.createTextNode(text.slice(last)));
  return nodes;
}

/* ---------- rendering ---------- */

function renderCaption(frame) {
  $('ex-caption').replaceChildren(
    ...frame.caption.map((line, i) =>
      el('li', { style: `animation-delay:${i * 0.35}s` }, [
        el('span', {}, rich(line.text)),
      ]),
    ),
  );
}

function renderReady(frame) {
  const box = $('ex-ready');
  if (!frame.ready) {
    box.replaceChildren(el('p', { class: 'ex-ready-empty', text: frame.phase === 'intro' ? 'Press Play to start.' : '' }));
    return;
  }
  const { ready } = frame;
  const cards = [];
  ready.items.forEach((item, i) => {
    if (ready.kind === 'queue' && i > 0) cards.push(el('span', { class: 'ex-sep', 'aria-hidden': 'true', text: '→' }));
    const classes = ['ex-card'];
    if (item.id === ready.picked) classes.push(ready.ran ? 'ran' : 'picked');
    if (item.id === ready.preempted) classes.push('preempted');
    if (frame.justArrived.includes(item.id)) classes.push('new');
    const tags = [];
    if (ready.kind === 'queue' && i === 0) tags.push(el('span', { class: 'ex-tag front', text: 'FRONT' }));
    if (ready.kind === 'queue' && i === ready.items.length - 1 && i > 0) tags.push(el('span', { class: 'ex-tag back', text: 'BACK' }));
    if (frame.justArrived.includes(item.id)) tags.push(el('span', { class: 'ex-tag arrived', text: 'NEW' }));
    cards.push(
      el('div', { class: classes.join(' ') }, [
        ...tags,
        chip(item.id),
        el('span', { class: 'ex-card-value', text: `${item.label} ${item.value}` }),
        item.id === ready.picked ? el('span', { class: 'ex-arrow', text: ready.ran ? 'running' : 'picked' }) : '',
        item.id === ready.preempted ? el('span', { class: 'ex-arrow stop', text: 'preempted' }) : '',
      ]),
    );
  });
  box.replaceChildren(el('p', { class: 'ex-ready-title', text: ready.title }), el('div', { class: 'ex-cards' }, cards));
}

function buildTimeline() {
  const arrivals = new Map();
  for (const p of player.processes) arrivals.set(p.arrival, [...(arrivals.get(p.arrival) ?? []), p.id]);
  const markers = [...arrivals.entries()].map(([t, ids]) =>
    el('div', { class: 'ex-arrival', 'data-ids': ids.join(' '), style: `left:${pct(t)}` }, [el('span', { text: ids.join(', ') }), el('i')]),
  );
  $('ex-timeline').replaceChildren(
    el('div', { class: 'ex-arrivals', id: 'ex-arrivals' }, markers),
    el('div', { class: 'ex-track' }, [
      el('div', { class: 'ex-bar', id: 'ex-bar' }),
      el('div', { class: 'ex-cursor', id: 'ex-cursor' }, [el('span', { id: 'ex-cursor-label' })]),
    ]),
    el('div', { class: 'ex-ticks', id: 'ex-ticks' }),
  );
}

// How far (px) a label may stick out past the timeline: the smallest side margin of .ex-timeline.
const EDGE = 10;

/** Keeps labels inside the player and puts ones that would overlap on separate rows; returns the number of rows. */
function spreadLabels(markers, labelOf) {
  const rowEnds = [];
  for (const marker of [...markers].sort((a, b) => a.offsetLeft - b.offsetLeft)) {
    const half = labelOf(marker).offsetWidth / 2;
    const width = marker.parentElement.clientWidth;
    const center = Math.max(half - EDGE, Math.min(marker.offsetLeft, width + EDGE - half));
    let row = rowEnds.findIndex((end) => end + 2 <= center - half);
    if (row === -1) row = rowEnds.length;
    rowEnds[row] = center + half;
    marker.style.setProperty('--shift', `${center - marker.offsetLeft}px`);
    marker.style.setProperty('--row', String(row));
  }
  return Math.max(1, rowEnds.length);
}

/** Everything in the timeline that depends on its width in pixels. */
function fitTimeline() {
  const arrivals = $('ex-arrivals');
  arrivals.style.setProperty('--rows', String(spreadLabels(arrivals.children, (m) => m.firstElementChild)));
  const ticks = $('ex-ticks');
  ticks.style.setProperty('--rows', String(spreadLabels(ticks.children, (m) => m)));
  for (const block of $('ex-bar').children) block.classList.toggle('narrow', block.offsetWidth < 24);
}

function renderTimeline(frame, animate) {
  for (const marker of $('ex-arrivals').children) {
    const ids = marker.dataset.ids.split(' ');
    marker.classList.toggle('flash', ids.some((id) => frame.justArrived.includes(id)));
  }

  const blocks = frame.blocks.map((b, i) => {
    const classes = ['ex-block', b.pid === null ? 'idle' : `c${indexOf(b.pid)}`];
    if (animate && frame.newBlock && i === frame.blocks.length - 1) classes.push('grow');
    if (frame.ctMark && b.pid === frame.ctMark.pid) classes.push('focus');
    return el('div', { class: classes.join(' '), style: `left:${pct(b.start)};width:${pct(b.end - b.start)}` }, [
      el('span', { text: b.pid ?? 'Idle' }),
    ]);
  });
  $('ex-bar').replaceChildren(...blocks);

  const times = [...new Set([0, ...frame.blocks.map((b) => b.end)])];
  $('ex-ticks').replaceChildren(
    ...times.map((t) => el('span', { class: `ex-tick ${frame.ctMark?.time === t ? 'ct' : ''}`, style: `left:${pct(t)}`, text: String(t) })),
  );

  const cursor = $('ex-cursor');
  cursor.hidden = frame.phase === 'table' || frame.phase === 'done';
  cursor.style.left = pct(frame.time);
  cursor.classList.toggle('flip', frame.time > player.total * 0.75);
  $('ex-cursor-label').textContent = `t = ${frame.time}`;
  fitTimeline();
}

// [text, text on phones, label for screen readers]
const STATUS = {
  'not-arrived': ['—', '—', 'not arrived yet'],
  waiting: ['waiting', 'wait', 'waiting'],
  running: ['running', 'run', 'running'],
  done: ['done', 'done', 'done'],
};

function renderTable(frame, previous) {
  const cols = player.columns;
  const head = el('tr', {}, [
    el('th', { 'aria-label': 'Process' }, [el('span', { class: 'long', text: 'Process' }), el('span', { class: 'short', text: 'P' })]),
    ...cols.map((c) => el('th', { class: `h-${c === 'arrival' ? 'at' : c === 'burst' ? 'bt' : 'pr'}`, text: { arrival: 'AT', burst: 'BT', priority: 'Pr' }[c] })),
    el('th', { class: 'h-bt', text: 'Left' }),
    el('th', { text: 'Status' }),
    el('th', { class: 'h-ct', text: 'CT' }),
    el('th', { class: 'h-tat', text: 'TAT' }),
    el('th', { class: 'h-wt', text: 'WT' }),
  ]);
  const rows = player.processes.map((p) => {
    const filled = frame.table[p.id] ?? {};
    const focus = frame.focus?.id === p.id ? frame.focus.fields : [];
    const changed = previous && previous.remaining[p.id] !== frame.remaining[p.id];
    const [statusText, statusShort, statusLabel] = STATUS[frame.status[p.id]];
    const cell = (field) => el('td', { class: focus.includes(field) ? `focus ${field}` : '', text: filled[field] === undefined ? '' : String(filled[field]) });
    return el('tr', { class: frame.focus?.id === p.id ? 'focus-row' : '' }, [
      el('th', {}, [chip(p.id)]),
      ...cols.map((c) => el('td', { text: String(p[c]) })),
      el('td', { class: changed ? 'changed' : '', text: String(frame.remaining[p.id]) }),
      el('td', { class: `status ${frame.status[p.id]}`, 'aria-label': statusLabel }, [
        el('span', { class: 'long', text: statusText }),
        el('span', { class: 'short', text: statusShort }),
      ]),
      cell('ct'),
      cell('tat'),
      cell('wt'),
    ]);
  });
  $('ex-table').replaceChildren(el('thead', {}, [head]), el('tbody', {}, rows));
}

const round = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));

function renderAverages(frame) {
  const { rows, averages } = player.solution;
  const n = rows.length;
  const sum = (field) => rows.reduce((s, r) => s + r[field], 0);
  const parts = [];
  if (frame.averages.tat) parts.push(el('span', { class: 'hl tat', text: `Avg TAT = ${sum('turnaround')} / ${n} = ${round(averages.turnaround)}` }));
  if (frame.averages.wt) parts.push(el('span', { class: 'hl wt', text: `Avg WT = ${sum('waiting')} / ${n} = ${round(averages.waiting)}` }));
  $('ex-avg').replaceChildren(...parts);
}

/** Scrolls the player, when it doesn't fit the screen, to what the narration is talking about. */
function followFocus(frame, cameFromTable) {
  const target = frame.averages.tat || frame.averages.wt ? $('ex-avg') : $('ex-table').querySelector('.focus-row');
  if (target) target.scrollIntoView({ block: 'nearest' });
  else if (player.index === 0 || cameFromTable) $('explainer').scrollTop = 0;
}

function render(animate, cameFromTable) {
  const frame = player.frames[player.index];
  const previous = animate ? player.frames[player.index - 1] : null;
  renderCaption(frame);
  renderReady(frame);
  renderTimeline(frame, animate);
  renderTable(frame, previous);
  renderAverages(frame);
  followFocus(frame, cameFromTable);

  const last = player.frames.length - 1;
  $('ex-progress').value = String(player.index);
  $('ex-count').textContent = `Step ${player.index + 1} / ${player.frames.length}`;
  $('ex-prev').disabled = player.index === 0;
  $('ex-next').disabled = player.index === last;
}

/* ---------- playback ---------- */

function show(index, animate) {
  const wasTable = ['table', 'done'].includes(player.frames[player.index]?.phase);
  player.index = Math.max(0, Math.min(index, player.frames.length - 1));
  render(animate, wasTable && ['run', 'decide'].includes(player.frames[player.index].phase));
}

function frameDuration() {
  const frame = player.frames[player.index];
  const chars = frame.caption.reduce((n, line) => n + line.text.length, 0);
  const speed = Number($('ex-speed').value);
  // Long enough to read the narration at 1×: a base pause plus time per character and per line.
  return (1600 + chars * 24 + frame.caption.length * 350) / speed;
}

function schedule() {
  clearTimeout(player.timer);
  if (!player.playing) return;
  player.timer = setTimeout(() => {
    if (player.index >= player.frames.length - 1) {
      pause();
      return;
    }
    show(player.index + 1, true);
    schedule();
  }, frameDuration());
}

function play() {
  if (player.index >= player.frames.length - 1) show(0, false);
  player.playing = true;
  $('ex-play').textContent = 'Pause';
  $('ex-play').setAttribute('aria-label', 'Pause');
  schedule();
}

function pause() {
  player.playing = false;
  clearTimeout(player.timer);
  $('ex-play').textContent = 'Play';
  $('ex-play').setAttribute('aria-label', 'Play');
}

const togglePlay = () => (player.playing ? pause() : play());

function step(delta) {
  pause();
  show(player.index + delta, delta > 0);
}

let wired = false;
function wireControls() {
  if (wired) return;
  wired = true;
  const dialog = $('explainer');
  $('ex-play').addEventListener('click', togglePlay);
  $('ex-prev').addEventListener('click', () => step(-1));
  $('ex-next').addEventListener('click', () => step(1));
  $('ex-restart').addEventListener('click', () => { pause(); show(0, false); });
  $('ex-progress').addEventListener('input', (e) => { pause(); show(Number(e.target.value), false); });
  $('ex-speed').addEventListener('change', (e) => {
    dialog.style.setProperty('--ex-speed', e.target.value);
    schedule();
  });
  window.addEventListener('resize', () => { if (dialog.open) fitTimeline(); });
  $('ex-close').addEventListener('click', () => dialog.close());
  // The close event is queued, so it can arrive after the dialog was already reopened.
  dialog.addEventListener('close', () => { if (!dialog.open) pause(); });
  dialog.addEventListener('keydown', (e) => {
    const tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT') return;
    if (e.key === ' ' && tag !== 'BUTTON') { e.preventDefault(); togglePlay(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  });
}

/** Opens the player for the problem currently on the page and starts playing. */
export function openExplainer({ algorithmKey, processes, solution, quantum, columns }) {
  wireControls();
  player.processes = processes.map((p) => ({ ...p }));
  player.solution = solution;
  player.columns = columns;
  player.total = solution.segments[solution.segments.length - 1].end;
  player.frames = buildFrames(algorithmKey, player.processes, solution, quantum);

  const algo = ALGORITHMS[algorithmKey];
  $('explainer-title').textContent = `Explain: ${algo.label}${algo.usesQuantum ? ` (q = ${quantum})` : ''}`;
  $('ex-progress').max = String(player.frames.length - 1);
  buildTimeline();

  const dialog = $('explainer');
  dialog.style.setProperty('--ex-speed', $('ex-speed').value);
  dialog.showModal();
  show(0, false);
  $('ex-play').focus();
  play();
}
