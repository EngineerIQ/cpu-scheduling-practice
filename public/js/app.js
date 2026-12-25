import { ALGORITHMS, LIMITS, generateProcesses, solve, validateField } from './scheduler.js?v=5';
import { checkGantt, isAnswerCorrect, parseNumber } from './checker.js?v=5';
import { pickReason } from './explainer.js?v=5';
import { openExplainer } from './explain-player.js?v=5';
import { initPreferences, text } from './preferences.js?v=5';

const $ = (id) => document.getElementById(id);

const ANSWER_FIELDS = ['completion', 'turnaround', 'waiting'];
// Shown instead of the full names on phones, so the whole table fits without sideways scrolling.
const SHORT_LABELS = { arrival: 'AT', burst: 'BT', priority: 'Pr', completion: 'CT', turnaround: 'TAT', waiting: 'WT' };

const state = {
  algorithm: 'fcfs',
  quantum: 2,
  processes: [],
  solution: null,
  blocks: [], // { pid: '' (not chosen) | 'idle' | 'P1'…, end: string as typed }
  answers: {}, // { P1: { completion, turnaround, waiting }, avg: { turnaround, waiting } } as typed
  ganttMarks: null, // per-block true/false from the last check; cleared when the chart is edited
  solutionOpen: false,
};

/* ---------- small DOM helper (no innerHTML, so nothing typed is ever parsed as HTML) ---------- */

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

const algo = () => ALGORITHMS[state.algorithm];
const columns = () => [
  ...(algo().allArriveAtZero ? [] : ['arrival']),
  'burst',
  ...(algo().usesPriority ? ['priority'] : []),
];
const processIndex = (pid) => state.processes.findIndex((p) => p.id === pid);
const format = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));
const swatch = (index) => el('span', { class: `swatch c${index}`, 'aria-hidden': 'true' });

const columnHead = (field, className = '') => {
  const label = text().columns[field];
  return el('th', { scope: 'col', class: className, 'aria-label': label }, [
    el('span', { class: 'long', text: label }),
    el('span', { class: 'short', text: SHORT_LABELS[field] }),
  ]);
};

/* ---------- problem setup ---------- */

function init() {
  const algorithmSelect = $('algorithm');
  for (const key of Object.keys(ALGORITHMS)) algorithmSelect.append(el('option', { value: key }));
  nameAlgorithms();

  const countSelect = $('count');
  for (let n = LIMITS.count.min; n <= LIMITS.count.max; n++) countSelect.append(el('option', { value: String(n), text: String(n) }));
  countSelect.value = '5';

  const quantumInput = $('quantum');
  quantumInput.min = LIMITS.quantum.min;
  quantumInput.max = LIMITS.quantum.max;

  algorithmSelect.addEventListener('change', () => {
    const wasAllZero = Boolean(algo().allArriveAtZero);
    state.algorithm = algorithmSelect.value;
    // Switching into or out of Round Robin changes the kind of question, so start a fresh one.
    if (wasAllZero !== Boolean(algo().allArriveAtZero)) {
      newExample();
      return;
    }
    renderProblem();
    solveCurrent();
    clearAnswers();
  });
  countSelect.addEventListener('change', newExample);
  quantumInput.addEventListener('input', onQuantumEdit);
  $('new-example').addEventListener('click', newExample);
  $('explain').addEventListener('click', () =>
    openExplainer({
      algorithmKey: state.algorithm,
      processes: state.processes,
      solution: state.solution,
      quantum: state.quantum,
      columns: columns(),
    }),
  );
  $('add-block').addEventListener('click', () => addBlock());
  $('check').addEventListener('click', check);
  $('toggle-solution').addEventListener('click', () => setSolutionOpen(!state.solutionOpen));
  $('clear').addEventListener('click', clearAnswers);

  initPreferences(languageChanged);
  newExample();
}

function nameAlgorithms() {
  for (const option of $('algorithm').options) option.textContent = text().algorithms[option.value].label;
}

/** Redraws everything in the new language. The student's work and its marks stay. */
function languageChanged() {
  const wasChecked = !$('summary').hidden;
  nameAlgorithms();
  renderProblem();
  problemChanged();
  setSolutionLabel();
  if (wasChecked) check();
}

function newExample() {
  state.processes = generateProcesses(Number($('count').value), Math.random, {
    allArriveAtZero: Boolean(algo().allArriveAtZero),
  });
  if (algo().usesQuantum) {
    state.quantum = 2 + Math.floor(Math.random() * 3);
    $('quantum').value = String(state.quantum);
  }
  renderProblem();
  solveCurrent();
  clearAnswers();
}

function solveCurrent() {
  state.solution = solve(state.algorithm, state.processes, state.quantum);
}

/** The numbers changed but the student's work stays: re-solve and drop stale marks. */
function problemChanged() {
  solveCurrent();
  state.ganttMarks = null;
  hideSummary();
  renderBlocks();
  renderAnswerTable();
  if (state.solutionOpen) renderSolution();
}

function renderProblem() {
  $('rule').textContent = text().algorithms[state.algorithm].rule;
  $('quantum-field').hidden = !algo().usesQuantum;
  $('process-error').textContent = '';
  renderProcessTable();
}

function renderProcessTable() {
  const cols = columns();
  const head = el('tr', {}, [
    el('th', { scope: 'col', text: text().process }),
    ...cols.map((c) => el('th', { scope: 'col', text: text().columns[c] })),
  ]);
  const rows = state.processes.map((p) =>
    el('tr', {}, [
      el('th', { scope: 'row' }, [swatch(p.index), p.id]),
      ...cols.map((c) =>
        el('td', {}, [
          el('input', {
            type: 'number',
            inputMode: 'numeric',
            min: LIMITS[c].min,
            max: LIMITS[c].max,
            value: String(p[c]),
            'aria-label': `${p.id} ${text().columns[c]}`,
            oninput: (e) => onProcessEdit(p, c, e.target),
          }),
        ]),
      ),
    ]),
  );
  $('process-table').replaceChildren(el('thead', {}, [head]), el('tbody', {}, rows));
}

function onProcessEdit(process, field, input) {
  const value = input.value.trim() === '' ? NaN : Number(input.value);
  const error = validateField(field, value);
  input.setAttribute('aria-invalid', String(Boolean(error)));
  if (error) {
    $('process-error').textContent = text().outOfRange(`${process.id} ${text().columns[field]}`, error.min, error.max);
    return;
  }
  process[field] = value;
  const stillInvalid = $('process-table').querySelector('[aria-invalid="true"]');
  $('process-error').textContent = stillInvalid ? text().fixHighlighted : '';
  problemChanged();
}

function onQuantumEdit(e) {
  const value = e.target.value.trim() === '' ? NaN : Number(e.target.value);
  const error = validateField('quantum', value);
  e.target.setAttribute('aria-invalid', String(Boolean(error)));
  $('process-error').textContent = error ? text().outOfRange(text().quantum, error.min, error.max) : '';
  if (error) return;
  state.quantum = value;
  problemChanged();
}

/* ---------- Gantt chart drawing (shared by the preview and the solution) ---------- */

function drawable(pid, start, end, mark) {
  if (pid === null) return { label: text().idle, colorClass: 'idle', start, end, mark };
  const index = processIndex(pid);
  return index === -1
    ? { label: '?', colorClass: 'unknown', start, end, mark }
    : { label: pid, colorClass: `c${index}`, start, end, mark };
}

function renderGantt(container, segments, emptyText) {
  if (segments.length === 0) {
    container.replaceChildren(el('p', { class: 'gantt-empty', text: emptyText }));
    return;
  }
  const bar = el('div', {
    class: 'gantt-bar',
    role: 'img',
    'aria-label': segments.map((s) => text().segment(s.label, s.start, s.end)).join(text().separator),
  });
  segments.forEach((s, i) => {
    const block = el('div', { class: `gantt-block ${s.colorClass} ${s.mark ?? ''}`, style: `flex-grow:${s.end - s.start}` }, [
      el('span', { class: 'gantt-label', text: s.label }),
      el('span', { class: 'tick start', text: String(s.start) }),
    ]);
    if (i === segments.length - 1) block.append(el('span', { class: 'tick end', text: String(s.end) }));
    bar.append(block);
  });
  container.replaceChildren(bar);
}

/* ---------- student's Gantt chart ---------- */

const emptyBlock = () => ({ pid: '', end: '' });

function renderBlocks() {
  const options = [['', text().choose], ...state.processes.map((p) => [p.id, p.id]), ['idle', text().idle]];
  const rows = state.blocks.map((block, i) => {
    const select = el(
      'select',
      { 'aria-label': text().blockProcess(i + 1), onchange: (e) => { block.pid = e.target.value; blockChanged(); } },
      options.map(([value, text]) => el('option', { value, text })),
    );
    select.value = options.some(([v]) => v === block.pid) ? block.pid : '';
    const end = el('input', {
      type: 'number',
      inputMode: 'numeric',
      min: 0,
      value: block.end,
      placeholder: text().end,
      'aria-label': text().blockEnd(i + 1),
      oninput: (e) => { block.end = e.target.value; blockChanged(); },
      onkeydown: (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        if (i === state.blocks.length - 1) addBlock();
        else $('blocks').children[i + 1].querySelector('select').focus();
      },
    });
    return el('li', { class: 'block-row' }, [
      el('span', { class: 'block-num', text: String(i + 1), 'aria-hidden': 'true' }),
      el('span', { class: 'block-from' }),
      select,
      el('span', { class: 'block-to', text: text().endsAt }),
      end,
      el('span', { class: 'mark' }),
      el('button', { type: 'button', class: 'icon-btn', 'aria-label': text().removeBlock(i + 1), text: '×', onclick: () => removeBlock(i) }),
    ]);
  });
  $('blocks').replaceChildren(...rows);
  updateGanttPreview();
}

function addBlock() {
  state.blocks.push(emptyBlock());
  state.ganttMarks = null;
  renderBlocks();
  $('blocks').lastElementChild.querySelector('select').focus();
}

function removeBlock(i) {
  state.blocks.splice(i, 1);
  if (state.blocks.length === 0) state.blocks.push(emptyBlock());
  state.ganttMarks = null;
  renderBlocks();
}

function blockChanged() {
  state.ganttMarks = null;
  updateGanttPreview();
}

/** Start/end of each typed block; a block with a bad end time has end = null. */
function typedBlocks() {
  let start = 0;
  return state.blocks.map((b) => {
    const end = parseNumber(b.end);
    const valid = Number.isInteger(end) && end > start;
    const result = { pid: b.pid, start, end: valid ? end : null };
    if (valid) start = end;
    return result;
  });
}

function updateGanttPreview() {
  const typed = typedBlocks();
  const rows = $('blocks').children;
  typed.forEach((b, i) => {
    const row = rows[i];
    row.querySelector('.block-from').textContent = text().from(b.start);
    const mark = state.ganttMarks?.[i];
    row.classList.toggle('ok', mark === true);
    row.classList.toggle('bad', mark === false);
    const markEl = row.querySelector('.mark');
    markEl.textContent = mark === undefined ? '' : mark ? '✓' : '✗';
    markEl.setAttribute('aria-label', mark === undefined ? '' : mark ? text().correct : text().wrong);
  });

  const segments = [];
  for (const [i, b] of typed.entries()) {
    if (b.end === null) break;
    const pid = b.pid === 'idle' ? null : b.pid;
    const mark = state.ganttMarks?.[i];
    segments.push(drawable(pid, b.start, b.end, mark === undefined ? '' : mark ? 'ok' : 'bad'));
  }
  renderGantt($('gantt-preview'), segments, text().previewEmpty);
}

/* ---------- student's table ---------- */

function emptyAnswers() {
  const answers = { avg: { turnaround: '', waiting: '' } };
  for (const p of state.processes) answers[p.id] = { completion: '', turnaround: '', waiting: '' };
  return answers;
}

function answerInput(rowKey, field, label) {
  return el('td', {}, [
    el('input', {
      type: 'text',
      inputMode: 'decimal',
      autocomplete: 'off',
      value: state.answers[rowKey][field],
      'aria-label': label,
      'data-answer': `${rowKey}.${field}`,
      oninput: (e) => {
        state.answers[rowKey][field] = e.target.value;
        e.target.parentElement.classList.remove('ok', 'bad');
      },
    }),
  ]);
}

function renderAnswerTable() {
  const cols = columns();
  const head = el('tr', {}, [
    el('th', { scope: 'col', text: text().process }),
    ...cols.map((c) => columnHead(c, 'given')),
    ...ANSWER_FIELDS.map((f) => columnHead(f)),
  ]);
  const rows = state.processes.map((p) =>
    el('tr', {}, [
      el('th', { scope: 'row' }, [swatch(p.index), p.id]),
      ...cols.map((c) => el('td', { class: 'given', text: String(p[c]) })),
      ...ANSWER_FIELDS.map((f) => answerInput(p.id, f, `${p.id} ${text().columns[f]}`)),
    ]),
  );
  const footer = el('tr', {}, [
    el('th', { scope: 'row', colSpan: cols.length + 1, text: text().average }),
    el('td', { class: 'given' }),
    answerInput('avg', 'turnaround', text().averageOf(text().columns.turnaround)),
    answerInput('avg', 'waiting', text().averageOf(text().columns.waiting)),
  ]);
  $('answer-table').replaceChildren(el('thead', {}, [head]), el('tbody', {}, rows), el('tfoot', {}, [footer]));
}

function expectedAnswer(key) {
  const [rowKey, field] = key.split('.');
  if (rowKey === 'avg') return state.solution.averages[field];
  return state.solution.rows.find((r) => r.id === rowKey)[field];
}

/* ---------- checking ---------- */

function check() {
  // A block left completely blank at the end (just added) is not part of the answer.
  let used = state.blocks.length;
  while (used > 0 && state.blocks[used - 1].pid === '' && state.blocks[used - 1].end.trim() === '') used--;

  const blocks = state.blocks.slice(0, used).map((b) => ({
    pid: b.pid === '' ? undefined : b.pid === 'idle' ? null : b.pid,
    end: parseNumber(b.end),
  }));
  const gantt = checkGantt(blocks, state.solution.segments);
  state.ganttMarks = gantt.blocks.map((b) => b.ok);
  updateGanttPreview();

  let correct = 0;
  let empty = 0;
  const inputs = $('answer-table').querySelectorAll('[data-answer]');
  for (const input of inputs) {
    const cell = input.parentElement;
    cell.classList.remove('ok', 'bad');
    if (input.value.trim() === '') {
      empty++;
      continue;
    }
    const ok = isAnswerCorrect(input.value, expectedAnswer(input.dataset.answer));
    cell.classList.add(ok ? 'ok' : 'bad');
    if (ok) correct++;
  }

  showSummary(gantt, { correct, empty, total: inputs.length });
}

function ganttMessage(gantt) {
  const t = text();
  if (gantt.complete) return { ok: true, text: t.ganttCorrect };
  if (gantt.blocks.length === 0) return { ok: false, text: t.ganttEmpty };

  const wrong = gantt.blocks.filter((b) => !b.ok);
  if (wrong.length === 0) return { ok: false, text: t.ganttUnfinished(gantt.reached) };

  const first = gantt.blocks.findIndex((b) => !b.ok);
  const { problem, start, end } = gantt.blocks[first];
  return { ok: false, text: t.ganttMistakes(wrong.length, t.mistakes[problem](first + 1, start, end)) };
}

function showSummary(gantt, table) {
  const g = ganttMessage(gantt);
  const tableOk = table.correct === table.total;
  const tableText = text().tableScore(table.correct, table.total, table.empty);

  const allOk = g.ok && tableOk;
  const summary = $('summary');
  summary.className = `summary ${allOk ? 'success' : 'partial'}`;
  summary.replaceChildren(
    ...(allOk ? [el('p', { class: 'headline', text: text().allCorrect })] : []),
    el('p', { class: g.ok ? 'line ok' : 'line bad', text: g.text }),
    el('p', { class: tableOk ? 'line ok' : 'line bad', text: tableText }),
  );
  summary.hidden = false;
}

function hideSummary() {
  $('summary').hidden = true;
}

function clearAnswers() {
  state.blocks = [emptyBlock()];
  state.answers = emptyAnswers();
  state.ganttMarks = null;
  hideSummary();
  setSolutionOpen(false);
  renderBlocks();
  renderAnswerTable();
}

/* ---------- solution ---------- */

function setSolutionLabel() {
  $('toggle-solution').textContent = state.solutionOpen ? text().hideSolution : text().showSolution;
}

function setSolutionOpen(open) {
  state.solutionOpen = open;
  $('solution').hidden = !open;
  setSolutionLabel();
  $('toggle-solution').setAttribute('aria-expanded', String(open));
  if (open) {
    renderSolution();
    $('solution').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function renderSolution() {
  const s = state.solution;
  renderGantt($('solution-gantt'), s.segments.map((seg) => drawable(seg.pid, seg.start, seg.end)), '');

  const cols = columns();
  const n = state.processes.length;
  const withWork = (value, work) => [String(value), el('span', { class: 'work', text: work })];
  const head = el('tr', {}, [
    el('th', { scope: 'col', text: text().process }),
    ...cols.map((c) => columnHead(c, 'given')),
    ...ANSWER_FIELDS.map((f) => columnHead(f)),
  ]);
  const rows = state.processes.map((p, i) => {
    const r = s.rows[i];
    return el('tr', {}, [
      el('th', { scope: 'row' }, [swatch(p.index), p.id]),
      ...cols.map((c) => el('td', { class: 'given', text: String(p[c]) })),
      el('td', { text: String(r.completion) }),
      el('td', {}, withWork(r.turnaround, `${r.completion} − ${p.arrival}`)),
      el('td', {}, withWork(r.waiting, `${r.turnaround} − ${p.burst}`)),
    ]);
  });
  const sum = (field) => s.rows.reduce((total, r) => total + r[field], 0);
  const footer = el('tr', {}, [
    el('th', { scope: 'row', colSpan: cols.length + 1, text: text().average }),
    el('td', { class: 'given' }),
    el('td', {}, withWork(format(s.averages.turnaround), `${sum('turnaround')} / ${n}`)),
    el('td', {}, withWork(format(s.averages.waiting), `${sum('waiting')} / ${n}`)),
  ]);
  $('solution-table').replaceChildren(el('thead', {}, [head]), el('tbody', {}, rows), el('tfoot', {}, [footer]));

  $('steps').replaceChildren(
    ...s.steps.map((step) =>
      el('li', {}, [el('span', { class: 'step-time', text: `t = ${step.time}` }), el('span', { text: describeStep(step) })]),
    ),
  );
}

function describeStep(step) {
  const say = text().steps;
  if (step.type === 'idle') return say.idle(step.end);

  if (algo().usesQuantum) {
    const queue = step.queue.join(text().separator);
    return [
      say.queue(queue, step.chosen, step.end - step.time),
      step.remainingAfter === 0 ? say.queueFinished : say.queueLeft(step.remainingAfter),
      say.range(step.time, step.end),
    ].join(' ');
  }

  const { valueLabel } = text().algorithms[state.algorithm];
  const ready = step.ready.map((r) => `${r.id} (${valueLabel} ${r.value})`).join(text().separator);
  const parts = [say.pick(ready, step.chosen, pickReason(step, state.algorithm, text()))];
  if (algo().preemptive && step.previous) {
    parts.push(
      step.previous.id === step.chosen ? say.keeps(step.chosen) : say.preempted(step.previous.id, step.previous.remaining),
    );
  }
  if (!algo().preemptive) parts.push(say.toCompletion(step.time, step.end));
  else if (step.remainingAfter === 0) parts.push(say.finishes(step.time, step.end));
  else parts.push(say.untilArrival(step.time, step.end, step.remainingAfter));
  return parts.join(' ');
}

init();
