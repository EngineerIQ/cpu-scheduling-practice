/**
 * CPU scheduling algorithms. Pure functions with no DOM access, shared by the page and the tests.
 *
 * Times are whole numbers. Tie-breaks are fixed so every problem has exactly one correct answer:
 * equal key → earlier arrival → lower process number.
 */

export const ALGORITHMS = {
  fcfs: {
    preemptive: false,
    key: (p) => p.arrival,
  },
  sjf: {
    preemptive: false,
    key: (p) => p.burst,
  },
  srtf: {
    preemptive: true,
    key: (p, remaining) => remaining,
  },
  priority: {
    preemptive: false,
    usesPriority: true,
    key: (p) => p.priority,
  },
  ppriority: {
    preemptive: true,
    usesPriority: true,
    key: (p) => p.priority,
  },
  rr: {
    usesQuantum: true,
    // Matches how the course poses RR questions: burst times only, everyone ready at time 0.
    allArriveAtZero: true,
  },
};

export const LIMITS = {
  count: { min: 3, max: 7 },
  arrival: { min: 0, max: 99 },
  burst: { min: 1, max: 50 },
  priority: { min: 0, max: 99 },
  quantum: { min: 1, max: 20 },
};

/** Returns the allowed { min, max } when the value is out of range, or null when it is valid. */
export function validateField(field, value) {
  const { min, max } = LIMITS[field];
  return Number.isInteger(value) && value >= min && value <= max ? null : { min, max };
}

/**
 * Random problem: arrivals in non-decreasing order, sometimes starting late so the CPU idles.
 * With `allArriveAtZero`, every process arrives at 0 and bursts are a bit longer so the
 * quantum actually splits them.
 */
export function generateProcesses(count, random = Math.random, { allArriveAtZero = false } = {}) {
  const randInt = (lo, hi) => lo + Math.floor(random() * (hi - lo + 1));
  let arrival = !allArriveAtZero && random() < 0.2 ? randInt(1, 2) : 0;
  const processes = [];
  for (let index = 0; index < count; index++) {
    if (index > 0 && !allArriveAtZero) arrival += randInt(0, 3);
    processes.push({
      id: `P${index + 1}`,
      index,
      arrival,
      burst: allArriveAtZero ? randInt(1, 10) : randInt(1, 8),
      priority: randInt(1, 5),
    });
  }
  return processes;
}

/** Joins neighbouring segments of the same process (e.g. P1 0–2 + P1 2–4 → P1 0–4). */
export function mergeSegments(segments) {
  const merged = [];
  for (const segment of segments) {
    const last = merged[merged.length - 1];
    if (last && last.pid === segment.pid && last.end === segment.start) {
      last.end = segment.end;
    } else {
      merged.push({ ...segment });
    }
  }
  return merged;
}

function simulateByKey(processes, algo) {
  const remaining = new Map(processes.map((p) => [p.id, p.burst]));
  const left = (p) => remaining.get(p.id);
  const compare = (a, b) =>
    algo.key(a, left(a)) - algo.key(b, left(b)) || a.arrival - b.arrival || a.index - b.index;

  const segments = [];
  const steps = [];
  let time = 0;
  let running = null;

  for (;;) {
    const unfinished = processes.filter((p) => left(p) > 0);
    if (unfinished.length === 0) break;

    const ready = unfinished.filter((p) => p.arrival <= time).sort(compare);
    if (ready.length === 0) {
      const next = Math.min(...unfinished.map((p) => p.arrival));
      segments.push({ pid: null, start: time, end: next });
      steps.push({ type: 'idle', time, end: next });
      time = next;
      running = null;
      continue;
    }

    const chosen = ready[0];
    let end = time + left(chosen);
    if (algo.preemptive) {
      // Only an arrival can change the decision, so run until the next one (or until done).
      const nextArrival = Math.min(...unfinished.filter((p) => p.arrival > time).map((p) => p.arrival));
      end = Math.min(end, nextArrival);
    }

    steps.push({
      type: 'run',
      time,
      end,
      chosen: chosen.id,
      ready: ready.map((p) => ({ id: p.id, value: algo.key(p, left(p)), arrival: p.arrival })),
      previous: running && left(running) > 0 ? { id: running.id, remaining: left(running) } : null,
      remainingAfter: left(chosen) - (end - time),
    });
    segments.push({ pid: chosen.id, start: time, end });
    remaining.set(chosen.id, left(chosen) - (end - time));
    time = end;
    running = chosen;
  }
  return { segments, steps };
}

function simulateRoundRobin(processes, quantum) {
  const byArrival = [...processes].sort((a, b) => a.arrival - b.arrival || a.index - b.index);
  const remaining = new Map(processes.map((p) => [p.id, p.burst]));
  const queue = [];
  const segments = [];
  const steps = [];
  let nextToArrive = 0;
  let time = 0;

  const admitUpTo = (t) => {
    while (nextToArrive < byArrival.length && byArrival[nextToArrive].arrival <= t) {
      queue.push(byArrival[nextToArrive++]);
    }
  };

  admitUpTo(0);
  while (queue.length > 0 || nextToArrive < byArrival.length) {
    if (queue.length === 0) {
      const until = byArrival[nextToArrive].arrival;
      segments.push({ pid: null, start: time, end: until });
      steps.push({ type: 'idle', time, end: until });
      time = until;
      admitUpTo(time);
      continue;
    }

    const queueBefore = queue.map((p) => p.id);
    const process = queue.shift();
    const run = Math.min(quantum, remaining.get(process.id));
    const end = time + run;
    remaining.set(process.id, remaining.get(process.id) - run);
    segments.push({ pid: process.id, start: time, end });

    // Arrivals up to `end` join before the process that was just preempted.
    admitUpTo(end);
    if (remaining.get(process.id) > 0) queue.push(process);

    steps.push({ type: 'run', time, end, chosen: process.id, queue: queueBefore, remainingAfter: remaining.get(process.id) });
    time = end;
  }
  return { segments, steps };
}

/**
 * Solves a problem. `processes` must already be valid (see validateField).
 * Returns the merged Gantt segments, per-process results, averages and step-by-step decisions.
 */
export function solve(algorithmKey, processes, quantum = 2) {
  const algo = ALGORITHMS[algorithmKey];
  if (!algo) throw new Error(`Unknown algorithm: ${algorithmKey}`);

  const { segments: raw, steps } = algo.usesQuantum
    ? simulateRoundRobin(processes, quantum)
    : simulateByKey(processes, algo);
  const segments = mergeSegments(raw);

  const rows = processes.map((p) => {
    const completion = Math.max(...segments.filter((s) => s.pid === p.id).map((s) => s.end));
    const turnaround = completion - p.arrival;
    return { id: p.id, completion, turnaround, waiting: turnaround - p.burst };
  });
  const average = (field) => rows.reduce((sum, row) => sum + row[field], 0) / rows.length;

  return {
    segments,
    steps,
    rows,
    averages: { turnaround: average('turnaround'), waiting: average('waiting') },
  };
}
