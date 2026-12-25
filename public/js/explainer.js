/**
 * Turns a solved problem into "video" frames for the Explain player. Pure, no DOM.
 *
 * Each frame is a full snapshot of what the player shows (Gantt blocks so far, ready list or
 * queue, remaining times, table cells, captions), so the player can jump to any frame.
 *
 * Caption mini-markup (rendered by the player): [P1] = process chip, {at|5} = coloured
 * highlight (at, bt, pr, ct, tat, wt), **text** = bold.
 */
import { ALGORITHMS } from './scheduler.js';

const KEY = {
  fcfs: { word: 'arrival time', short: 'AT', cls: 'at', best: 'it arrived first' },
  sjf: { word: 'burst time', short: 'BT', cls: 'bt', best: 'it has the smallest burst time' },
  srtf: { word: 'remaining time', short: 'left', cls: 'bt', best: 'it has the smallest remaining time' },
  priority: { word: 'priority', short: 'Pr', cls: 'pr', best: 'it has the highest priority (smallest number)' },
  ppriority: { word: 'priority', short: 'Pr', cls: 'pr', best: 'it has the highest priority (smallest number)' },
};

const TIPS = {
  fcfs: 'FCFS only looks at arrival order. Burst time never changes the order.',
  sjf: 'Decide only when the CPU becomes free, and only among processes that have already arrived.',
  srtf: 'Decide again at every arrival. A process can be split, so CT is the end of its last block.',
  priority: 'Smaller number = higher priority. Once a process starts, it runs to the end.',
  ppriority: 'A strictly higher-priority arrival interrupts the running process. Equal priority does not.',
  rr: 'Write the queue at every step. Each process gets at most q, then goes to the back.',
};

const format = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));
const chips = (ids) => ids.map((id) => `[${id}]`).join(', ');

export function buildFrames(algorithmKey, processes, solution, quantum) {
  const algo = ALGORITHMS[algorithmKey];
  const isRR = Boolean(algo.usesQuantum);
  const key = KEY[algorithmKey];
  const byId = Object.fromEntries(processes.map((p) => [p.id, p]));

  const view = {
    phase: 'intro',
    time: 0,
    blocks: [],
    newBlock: false,
    justArrived: [],
    ready: null,
    remaining: Object.fromEntries(processes.map((p) => [p.id, p.burst])),
    status: Object.fromEntries(processes.map((p) => [p.id, 'not-arrived'])),
    table: {},
    focus: null,
    ctMark: null,
    averages: { tat: false, wt: false },
    caption: [],
  };
  const frames = [];
  const push = (changes) => {
    Object.assign(view, changes);
    frames.push(structuredClone(view));
    view.newBlock = false;
    view.justArrived = [];
  };

  push({
    caption: [
      { icon: '📘', text: `**${algo.label}**` },
      { icon: '📏', text: algo.rule },
      { icon: '🔣', text: 'Symbols: ▼ arrives · ➜ picked · ▶ runs · ⏸ preempted · ↩ back of the queue · ✓ finishes' },
    ],
  });

  let lastDecision = -1;
  for (const step of solution.steps) {
    const t = step.time;
    const arrivals = processes.filter((p) => p.arrival > lastDecision && p.arrival <= t);
    for (const p of arrivals) view.status[p.id] = 'waiting';
    lastDecision = t;

    if (step.type === 'idle') {
      view.blocks.push({ pid: null, start: t, end: step.end });
      push({
        phase: 'run',
        time: step.end,
        newBlock: true,
        ready: null,
        caption: [
          { icon: '⏱', text: `**Time ${t}**` },
          { icon: '💤', text: `No process has arrived yet, so the CPU is **Idle** from ${t} to ${step.end}.` },
        ],
      });
      continue;
    }

    /* ---------- decision frame ---------- */
    const arrivalLine = arrivals.length
      ? {
          icon: '▼',
          text: `${arrivals.map((p) => `[${p.id}] (AT {at|${p.arrival}})`).join(', ')} ${arrivals.length === 1 ? 'has' : 'have'} arrived → ${isRR ? 'join the back of the queue' : 'added to the ready list'}.`,
        }
      : null;

    const caption = [];
    let ready;
    if (isRR) {
      ready = {
        kind: 'queue',
        title: `Ready queue at t = ${t} (front → back)`,
        items: step.queue.map((id) => ({ id, value: view.remaining[id], label: 'left' })),
        picked: step.chosen,
        preempted: null,
      };
      caption.push({ icon: '⏱', text: `**Time ${t}** — the CPU is free. Look at the queue.` });
      if (arrivalLine) caption.push(arrivalLine);
      caption.push({ icon: '📋', text: `Queue: ${step.queue.map((id) => `[${id}]`).join(' → ')}` });
      caption.push({ icon: '➜', text: `[${step.chosen}] is at the **front**, so it gets the CPU for at most q = ${quantum}.` });
    } else {
      const decidingAgain = algo.preemptive && step.previous;
      ready = {
        kind: 'list',
        title: `Ready list at t = ${t}, sorted by ${key.word}`,
        items: step.ready.map((r) => ({ id: r.id, value: r.value, label: key.short })),
        picked: step.chosen,
        preempted: decidingAgain && step.previous.id !== step.chosen ? step.previous.id : null,
      };
      caption.push({
        icon: '⏱',
        text: decidingAgain
          ? `**Time ${t}** — a new process arrived, so we decide again (preemptive).`
          : `**Time ${t}** — the CPU is free. Who runs next?`,
      });
      if (arrivalLine) caption.push(arrivalLine);
      if (step.ready.length > 1) {
        caption.push({
          icon: '🔍',
          text: `Compare ${key.word}: ${step.ready.map((r) => `[${r.id}] {${key.cls}|${r.value}}`).join(', ')}`,
        });
      }
      caption.push({ icon: '➜', text: `Pick [${step.chosen}] — ${reasonFor(step, algorithmKey, key)}.` });
      if (decidingAgain) {
        caption.push(
          step.previous.id === step.chosen
            ? { icon: '▶', text: `[${step.chosen}] keeps the CPU — nobody is strictly better.` }
            : { icon: '⏸', text: `[${step.previous.id}] is **preempted** with {bt|${step.previous.remaining} left} and goes back to waiting.` },
        );
      }
    }
    if (ready.preempted) view.status[ready.preempted] = 'waiting';
    view.status[step.chosen] = 'running';
    push({ phase: 'decide', time: t, ready, justArrived: arrivals.map((p) => p.id), caption });

    /* ---------- run frame ---------- */
    const length = step.end - t;
    const last = view.blocks[view.blocks.length - 1];
    if (last && last.pid === step.chosen && last.end === t) last.end = step.end;
    else view.blocks.push({ pid: step.chosen, start: t, end: step.end });
    view.remaining[step.chosen] -= length;
    const left = view.remaining[step.chosen];
    const finished = left === 0;
    view.status[step.chosen] = finished ? 'done' : 'waiting';

    const run = [];
    if (isRR) {
      run.push({
        icon: '▶',
        text: length < quantum
          ? `[${step.chosen}] needs only ${length} (less than q = ${quantum}), so it runs ${t} → ${step.end}.`
          : `[${step.chosen}] runs one quantum: ${t} → ${step.end}.`,
      });
    } else if (!algo.preemptive) {
      run.push({ icon: '▶', text: `[${step.chosen}] runs ${t} → ${step.end} (${length} units) without interruption — non-preemptive.` });
    } else {
      run.push({
        icon: '▶',
        text: finished
          ? `[${step.chosen}] runs ${t} → ${step.end}.`
          : `[${step.chosen}] runs ${t} → ${step.end}. At ${step.end} a new process arrives, so we stop and decide again.`,
      });
    }
    if (finished) {
      run.push({ icon: '✓', text: `[${step.chosen}] **finishes** at ${step.end} → {ct|CT = ${step.end}}.` });
    } else if (isRR) {
      const during = processes.filter((p) => p.arrival > t && p.arrival <= step.end).map((p) => p.id);
      run.push({
        icon: '↩',
        text: during.length
          ? `[${step.chosen}] has {bt|${left} left}. New arrivals ${chips(during)} join first, then [${step.chosen}] goes to the **back of the queue**.`
          : `[${step.chosen}] has {bt|${left} left} → goes to the **back of the queue**.`,
      });
    } else {
      run.push({ icon: '⏳', text: `[${step.chosen}] still has {bt|${left} left}.` });
    }
    push({ phase: 'run', time: step.end, newBlock: true, ready: { ...ready, ran: true }, caption: run });
  }

  /* ---------- table ---------- */
  push({
    phase: 'table',
    ready: null,
    caption: [
      { icon: '🏁', text: '**The Gantt chart is complete.**' },
      { icon: '🧮', text: 'Now fill the table: {ct|CT} = end of the process’s last block, {tat|TAT} = {ct|CT} − {at|AT}, {wt|WT} = {tat|TAT} − {bt|BT}.' },
    ],
  });

  for (const row of solution.rows) {
    const p = byId[row.id];
    view.table[p.id] = { ct: row.completion };
    push({
      focus: { id: p.id, fields: ['ct'] },
      ctMark: { pid: p.id, time: row.completion },
      caption: [{ icon: '✓', text: `[${p.id}]’s last block ends at ${row.completion} → {ct|CT = ${row.completion}}.` }],
    });
    view.table[p.id] = { ct: row.completion, tat: row.turnaround, wt: row.waiting };
    push({
      focus: { id: p.id, fields: ['tat', 'wt'] },
      caption: [
        { icon: '⏱', text: `{tat|TAT} = {ct|CT} − {at|AT} = ${row.completion} − ${p.arrival} = {tat|${row.turnaround}}` },
        { icon: '⌛', text: `{wt|WT} = {tat|TAT} − {bt|BT} = ${row.turnaround} − ${p.burst} = {wt|${row.waiting}}` },
      ],
    });
  }

  const n = processes.length;
  const sumOf = (field) => solution.rows.reduce((s, r) => s + r[field], 0);
  const listOf = (field) => solution.rows.map((r) => r[field]).join(' + ');
  push({
    focus: null,
    ctMark: null,
    averages: { tat: true, wt: false },
    caption: [{ icon: '➗', text: `Average {tat|TAT} = (${listOf('turnaround')}) / ${n} = ${sumOf('turnaround')} / ${n} = **${format(solution.averages.turnaround)}**` }],
  });
  push({
    averages: { tat: true, wt: true },
    caption: [{ icon: '➗', text: `Average {wt|WT} = (${listOf('waiting')}) / ${n} = ${sumOf('waiting')} / ${n} = **${format(solution.averages.waiting)}**` }],
  });
  push({
    phase: 'done',
    caption: [
      { icon: '🎉', text: '**Done!** Now try it yourself: close this and build the chart.' },
      { icon: '💡', text: TIPS[algorithmKey] },
    ],
  });

  return frames;
}

function reasonFor(step, algorithmKey, key) {
  const [first, second] = step.ready;
  if (!second) return 'it is the only process ready';
  if (first.value !== second.value) return key.best;
  if (algorithmKey === 'fcfs') return 'same arrival time, so the lower process number goes first';
  if (first.arrival !== second.arrival) return `tie on ${key.word} (${first.value}), so the one that {at|arrived first} wins`;
  return `tie on ${key.word} and arrival time, so the lower process number goes first`;
}
