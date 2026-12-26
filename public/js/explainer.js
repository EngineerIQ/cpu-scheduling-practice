/**
 * Turns a solved problem into "video" frames for the Explain player. Pure, no DOM.
 *
 * Each frame is a full snapshot of what the player shows (Gantt blocks so far, ready list or
 * queue, remaining times, table cells, captions), so the player can jump to any frame.
 *
 * Caption mini-markup (rendered by the player): [P1] = process chip, {at|5} = coloured
 * highlight (at, bt, pr, ct, tat, wt), **text** = bold.
 */
import { ALGORITHMS } from './scheduler.js?v=8';
import { TEXTS, ltr } from './texts.js?v=8';

// Label on the ready cards and highlight colour of the value each algorithm compares.
const KEY = {
  fcfs: { short: 'AT', cls: 'at' },
  sjf: { short: 'BT', cls: 'bt' },
  srtf: { short: null, cls: 'bt' }, // null = the word for "left"
  priority: { short: 'Pr', cls: 'pr' },
  ppriority: { short: 'Pr', cls: 'pr' },
};

const format = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));

export function buildFrames(algorithmKey, processes, solution, quantum, text = TEXTS.en) {
  const say = text.explain;
  const words = text.algorithms[algorithmKey];
  const join = (items) => items.join(text.separator);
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
      { text: `**${words.label}**` },
      { text: words.rule },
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
          { text: say.time(t) },
          { text: say.idle(t, step.end) },
        ],
      });
      continue;
    }

    /* ---------- decision frame ---------- */
    const arrivalLine = arrivals.length
      ? {
          text: say.arrived(
            join(arrivals.map((p) => `[${p.id}] ${ltr(`(AT {at|${p.arrival}})`)}`)),
            arrivals.length,
            isRR,
          ),
        }
      : null;

    const caption = [];
    let ready;
    if (isRR) {
      ready = {
        kind: 'queue',
        title: say.queueTitle(t),
        items: step.queue.map((id) => ({ id, value: view.remaining[id], label: say.cardLeft })),
        picked: step.chosen,
        preempted: null,
      };
      caption.push({ text: say.freeQueue(t) });
      if (arrivalLine) caption.push(arrivalLine);
      caption.push({ text: say.queue(step.queue.map((id) => `[${id}]`).join(` ${text.arrow} `)) });
      caption.push({ text: say.front(step.chosen, quantum) });
    } else {
      const decidingAgain = algo.preemptive && step.previous;
      ready = {
        kind: 'list',
        title: say.listTitle(t, words.word),
        items: step.ready.map((r) => ({ id: r.id, value: r.value, label: key.short ?? say.cardLeft })),
        picked: step.chosen,
        preempted: decidingAgain && step.previous.id !== step.chosen ? step.previous.id : null,
      };
      caption.push({
        text: decidingAgain
          ? say.decideAgain(t)
          : say.freeList(t),
      });
      if (arrivalLine) caption.push(arrivalLine);
      if (step.ready.length > 1) {
        caption.push({
          text: say.compare(words.word, join(step.ready.map((r) => `[${r.id}] {${key.cls}|${r.value}}`))),
        });
      }
      caption.push({ text: say.pick(step.chosen, pickReason(step, algorithmKey, text)) });
      if (decidingAgain) {
        caption.push(
          step.previous.id === step.chosen
            ? { text: say.keeps(step.chosen) }
            : { text: say.preempted(step.previous.id, step.previous.remaining) },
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
        text: length < quantum
          ? say.runsLess(step.chosen, length, quantum, t, step.end)
          : say.runsQuantum(step.chosen, t, step.end),
      });
    } else if (!algo.preemptive) {
      run.push({ text: say.runsWhole(step.chosen, t, step.end, length) });
    } else {
      run.push({
        text: finished
          ? say.runs(step.chosen, t, step.end)
          : say.runsUntilArrival(step.chosen, t, step.end),
      });
    }
    if (finished) {
      run.push({ text: say.finishes(step.chosen, step.end) });
    } else if (isRR) {
      const during = processes.filter((p) => p.arrival > t && p.arrival <= step.end).map((p) => p.id);
      run.push({
        text: during.length
          ? say.toBackAfter(step.chosen, left, join(during.map((id) => `[${id}]`)))
          : say.toBack(step.chosen, left),
      });
    } else {
      run.push({ text: say.stillLeft(step.chosen, left) });
    }
    push({ phase: 'run', time: step.end, newBlock: true, ready: { ...ready, ran: true }, caption: run });
  }

  /* ---------- table ---------- */
  push({
    phase: 'table',
    ready: null,
    caption: [
      { text: say.chartDone },
      { text: say.fillTable },
    ],
  });

  for (const row of solution.rows) {
    const p = byId[row.id];
    view.table[p.id] = { ct: row.completion };
    push({
      focus: { id: p.id, fields: ['ct'] },
      ctMark: { pid: p.id, time: row.completion },
      caption: [{ text: say.lastBlock(p.id, row.completion) }],
    });
    view.table[p.id] = { ct: row.completion, tat: row.turnaround, wt: row.waiting };
    push({
      focus: { id: p.id, fields: ['tat', 'wt'] },
      caption: [
        { text: ltr(`{tat|TAT} = {ct|CT} − {at|AT} = ${row.completion} − ${p.arrival} = {tat|${row.turnaround}}`) },
        { text: ltr(`{wt|WT} = {tat|TAT} − {bt|BT} = ${row.turnaround} − ${p.burst} = {wt|${row.waiting}}`) },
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
    caption: [{ text: say.averageOf('{tat|TAT}', `(${listOf('turnaround')}) / ${n} = ${sumOf('turnaround')} / ${n} = **${format(solution.averages.turnaround)}**`) }],
  });
  push({
    averages: { tat: true, wt: true },
    caption: [{ text: say.averageOf('{wt|WT}', `(${listOf('waiting')}) / ${n} = ${sumOf('waiting')} / ${n} = **${format(solution.averages.waiting)}**`) }],
  });
  push({
    phase: 'done',
    caption: [
      { text: say.done },
      { text: words.tip },
    ],
  });

  return frames;
}

/** Why this process was picked from the sorted ready list. */
export function pickReason(step, algorithmKey, text) {
  const { reasons } = text;
  const { word, best } = text.algorithms[algorithmKey];
  const [first, second] = step.ready;
  if (!second) return reasons.onlyOne;
  if (first.value !== second.value) return best;
  if (algorithmKey === 'fcfs') return reasons.sameArrival;
  if (first.arrival !== second.arrival) return reasons.tieByArrival(word, first.value);
  return reasons.tieByNumber(word);
}
