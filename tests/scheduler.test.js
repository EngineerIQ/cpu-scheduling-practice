import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solve, generateProcesses, validateField } from '../public/js/scheduler.js';
import { checkGantt, parseNumber, isAnswerCorrect } from '../public/js/checker.js';
import { buildFrames } from '../public/js/explainer.js';
import { TEXTS } from '../public/js/texts.js';

const make = (rows) =>
  rows.map(([arrival, burst, priority = 0], index) => ({ id: `P${index + 1}`, index, arrival, burst, priority }));

const chart = (solution) => solution.segments.map((s) => `${s.pid ?? 'idle'} ${s.start}-${s.end}`);

// Lecture example: P1 0/7, P2 2/4, P3 4/1, P4 5/4
const lecture = make([[0, 7], [2, 4], [4, 1], [5, 4]]);

test('FCFS runs in arrival order', () => {
  const s = solve('fcfs', make([[0, 24], [0, 3], [0, 3]]));
  assert.deepEqual(chart(s), ['P1 0-24', 'P2 24-27', 'P3 27-30']);
  assert.equal(s.averages.waiting, 17);
});

test('non-preemptive SJF matches the lecture Gantt chart', () => {
  const s = solve('sjf', lecture);
  assert.deepEqual(chart(s), ['P1 0-7', 'P3 7-8', 'P2 8-12', 'P4 12-16']);
  assert.deepEqual(s.rows.map((r) => r.waiting), [0, 6, 3, 7]);
  assert.equal(s.averages.waiting, 4);
});

test('non-preemptive SJF idles before the first arrival and breaks burst ties by arrival', () => {
  const s = solve('sjf', make([[1, 5], [2, 3], [3, 1], [4, 3], [8, 2]]));
  assert.deepEqual(chart(s), ['idle 0-1', 'P1 1-6', 'P3 6-7', 'P2 7-10', 'P5 10-12', 'P4 12-15']);
  assert.equal(s.averages.turnaround, 6.4);
  assert.equal(s.averages.waiting, 3.6);
});

test('preemptive SJF (SRTF) preempts on a strictly shorter arrival', () => {
  const s = solve('srtf', lecture);
  assert.deepEqual(chart(s), ['P1 0-2', 'P2 2-4', 'P3 4-5', 'P2 5-7', 'P4 7-11', 'P1 11-16']);
  assert.equal(s.averages.waiting, 3);
});

test('SRTF keeps the running process on an equal remaining time', () => {
  const s = solve('srtf', make([[0, 4], [1, 3]]));
  // At t=1, P1 has 3 left and P2 needs 3: tie → P1 arrived earlier, keeps running.
  assert.deepEqual(chart(s), ['P1 0-4', 'P2 4-7']);
});

test('non-preemptive priority (smaller number = higher priority)', () => {
  const s = solve('priority', make([[0, 10, 3], [0, 1, 1], [0, 2, 4], [0, 1, 5], [0, 5, 2]]));
  assert.deepEqual(chart(s), ['P2 0-1', 'P5 1-6', 'P1 6-16', 'P3 16-18', 'P4 18-19']);
  assert.equal(s.averages.waiting, 8.2);
});

test('preemptive priority preempts on a higher-priority arrival', () => {
  const s = solve('ppriority', make([[0, 4, 3], [1, 2, 1], [2, 3, 2]]));
  assert.deepEqual(chart(s), ['P1 0-1', 'P2 1-3', 'P3 3-6', 'P1 6-9']);
});

test('round robin with quantum 4 merges back-to-back slices', () => {
  const s = solve('rr', make([[0, 24], [0, 3], [0, 3]]), 4);
  assert.deepEqual(chart(s), ['P1 0-4', 'P2 4-7', 'P3 7-10', 'P1 10-30']);
  assert.equal(s.averages.waiting, 17 / 3);
});

test('round robin puts a new arrival ahead of the process whose quantum just ended', () => {
  const s = solve('rr', make([[0, 3], [2, 2]]), 2);
  assert.deepEqual(chart(s), ['P1 0-2', 'P2 2-4', 'P1 4-5']);
});

test('round robin idles when the queue is empty', () => {
  const s = solve('rr', make([[0, 1], [3, 2]]), 2);
  assert.deepEqual(chart(s), ['P1 0-1', 'idle 1-3', 'P2 3-5']);
});

test('every generated problem solves to a consistent schedule', () => {
  for (const algorithm of ['fcfs', 'sjf', 'srtf', 'priority', 'ppriority', 'rr']) {
    for (let i = 0; i < 200; i++) {
      const processes = generateProcesses(3 + (i % 5));
      const s = solve(algorithm, processes, 1 + (i % 4));
      const busy = s.segments.filter((x) => x.pid).reduce((sum, x) => sum + x.end - x.start, 0);
      assert.equal(busy, processes.reduce((sum, p) => sum + p.burst, 0));
      for (const row of s.rows) assert.ok(row.waiting >= 0, `${algorithm}: negative waiting time`);
    }
  }
});

test('generateProcesses can make every process arrive at time 0 (Round Robin questions)', () => {
  for (let i = 0; i < 50; i++) {
    const processes = generateProcesses(5, Math.random, { allArriveAtZero: true });
    assert.ok(processes.every((p) => p.arrival === 0));
    assert.ok(processes.every((p) => p.burst >= 1 && p.burst <= 10));
  }
});

test('round robin with all arrivals at 0 follows process order (textbook P1 24, P2 3, P3 3, q=4)', () => {
  const s = solve('rr', make([[0, 24], [0, 3], [0, 3]]), 4);
  assert.deepEqual(s.rows.map((r) => r.completion), [30, 7, 10]);
  assert.deepEqual(s.rows.map((r) => r.waiting), [6, 4, 7]);
});

test('validateField rejects out-of-range and non-integer values', () => {
  assert.equal(validateField('burst', 3), null);
  assert.ok(validateField('burst', 0));
  assert.ok(validateField('arrival', -1));
  assert.ok(validateField('arrival', 1.5));
  assert.ok(validateField('quantum', NaN));
});

test('parseNumber accepts integers, decimals and fractions only', () => {
  assert.equal(parseNumber(' 7 '), 7);
  assert.equal(parseNumber('6.4'), 6.4);
  assert.equal(parseNumber('32/5'), 6.4);
  assert.ok(Number.isNaN(parseNumber('')));
  assert.ok(Number.isNaN(parseNumber('abc')));
  assert.ok(Number.isNaN(parseNumber('3/0')));
});

test('isAnswerCorrect allows two-decimal rounding but not one-decimal', () => {
  assert.ok(isAnswerCorrect('6.33', 19 / 3));
  assert.ok(isAnswerCorrect('19/3', 19 / 3));
  assert.ok(!isAnswerCorrect('6.3', 19 / 3));
  assert.ok(!isAnswerCorrect('', 0));
});

test('checkGantt accepts a correct chart, including a run split into two blocks', () => {
  const s = solve('sjf', lecture);
  const result = checkGantt(
    [{ pid: 'P1', end: 3 }, { pid: 'P1', end: 7 }, { pid: 'P3', end: 8 }, { pid: 'P2', end: 12 }, { pid: 'P4', end: 16 }],
    s.segments,
  );
  assert.ok(result.complete);
});

test('checkGantt flags the wrong block, bad end times and an unfinished chart', () => {
  const s = solve('sjf', lecture);
  const wrong = checkGantt([{ pid: 'P1', end: 7 }, { pid: 'P2', end: 11 }], s.segments);
  assert.deepEqual(wrong.blocks.map((b) => b.ok), [true, false]);
  assert.ok(!wrong.complete);

  const badEnd = checkGantt([{ pid: 'P1', end: 7 }, { pid: 'P3', end: 7 }], s.segments);
  assert.equal(badEnd.blocks[1].problem, 'bad-end');

  const unfinished = checkGantt([{ pid: 'P1', end: 7 }, { pid: 'P3', end: 8 }], s.segments);
  assert.ok(unfinished.blocks.every((b) => b.ok));
  assert.equal(unfinished.reached, 8);
  assert.equal(unfinished.total, 16);
  assert.ok(!unfinished.complete);

  const noProcess = checkGantt([{ pid: undefined, end: 7 }], s.segments);
  assert.equal(noProcess.blocks[0].problem, 'no-process');
});

test('checkGantt requires idle blocks where the CPU is idle', () => {
  const s = solve('rr', make([[2, 2]]), 2);
  assert.ok(!checkGantt([{ pid: 'P1', end: 4 }], s.segments).complete);
  assert.ok(checkGantt([{ pid: null, end: 2 }, { pid: 'P1', end: 4 }], s.segments).complete);
});

test('explain frames end with the same Gantt chart and table as the solution', () => {
  for (const algorithm of ['fcfs', 'sjf', 'srtf', 'priority', 'ppriority', 'rr']) {
    for (let i = 0; i < 100; i++) {
      const processes = generateProcesses(3 + (i % 5), Math.random, { allArriveAtZero: algorithm === 'rr' });
      const quantum = 1 + (i % 4);
      const s = solve(algorithm, processes, quantum);
      const frames = buildFrames(algorithm, processes, s, quantum);
      const last = frames[frames.length - 1];
      assert.equal(frames[0].phase, 'intro');
      assert.equal(last.phase, 'done');
      assert.deepEqual(last.blocks, s.segments, `${algorithm}: chart differs`);
      for (const row of s.rows) {
        assert.deepEqual(last.table[row.id], { ct: row.completion, tat: row.turnaround, wt: row.waiting });
        assert.equal(last.remaining[row.id], 0);
        assert.equal(last.status[row.id], 'done');
      }
      for (const f of frames) assert.ok(f.caption.length > 0 && f.caption.every((c) => c.text && !/\p{Extended_Pictographic}/u.test(c.text)));
    }
  }
});

test('explain frames narrate a preemption in SRTF', () => {
  const s = solve('srtf', make([[0, 7], [2, 4], [4, 1], [5, 4]]));
  const frames = buildFrames('srtf', make([[0, 7], [2, 4], [4, 1], [5, 4]]), s);
  const decideAt2 = frames.find((f) => f.phase === 'decide' && f.time === 2);
  assert.equal(decideAt2.ready.picked, 'P2');
  assert.equal(decideAt2.ready.preempted, 'P1');
  assert.ok(decideAt2.caption.some((c) => c.text.includes('preempted')));
});

test('English and Arabic have the same texts', () => {
  const shape = (value) =>
    value && typeof value === 'object'
      ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, shape(value[key])]))
      : `${typeof value}/${value.length > 0}/${typeof value === 'function' ? value.length : ''}`;
  assert.deepEqual(shape(TEXTS.ar), shape(TEXTS.en));
});

test('Arabic explain frames are complete and match the English ones', () => {
  for (const algorithm of ['fcfs', 'sjf', 'srtf', 'priority', 'ppriority', 'rr']) {
    for (let i = 0; i < 50; i++) {
      const processes = generateProcesses(3 + (i % 5), Math.random, { allArriveAtZero: algorithm === 'rr' });
      const s = solve(algorithm, processes, 2);
      const en = buildFrames(algorithm, processes, s, 2);
      const ar = buildFrames(algorithm, processes, s, 2, TEXTS.ar);
      assert.equal(ar.length, en.length);
      for (const [f, frame] of ar.entries()) {
        assert.equal(frame.caption.length, en[f].caption.length);
        assert.deepEqual(frame.blocks, en[f].blocks);
        for (const { text } of frame.caption) {
          assert.ok(!/undefined|NaN|\p{Extended_Pictographic}/u.test(text), text);
          // Only names and symbols may stay in Latin letters.
          const latin = text.replace(/\{\w+\|/g, '').match(/[A-Za-z]{2,}/g) ?? [];
          assert.deepEqual(latin.filter((w) => !['AT', 'BT', 'CT', 'TAT', 'WT', 'FCFS', 'SJF', 'SRTF', 'Round', 'Robin', 'RR'].includes(w)), [], text);
        }
      }
    }
  }
});
