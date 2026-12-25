/** Compares a student's answers with a solution. Pure functions, shared by the page and the tests. */

/** Accepts "6", "6.4" or a fraction like "32/5". Returns NaN for anything else. */
export function parseNumber(text) {
  const value = String(text).trim();
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  const fraction = value.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (fraction && Number(fraction[2]) !== 0) return Number(fraction[1]) / Number(fraction[2]);
  return NaN;
}

/** Allows rounding to two decimals, so 19/3 can be written as 6.33. */
export function isAnswerCorrect(text, expected) {
  const value = parseNumber(text);
  return Number.isFinite(value) && Math.abs(value - expected) <= 0.0051;
}

/** Which process (or null for idle) owns each time unit: [P1, P1, P3, ...]. */
function unitTimeline(segments) {
  const units = [];
  for (const s of segments) {
    for (let t = s.start; t < s.end; t++) units.push(s.pid);
  }
  return units;
}

/**
 * Checks Gantt chart blocks entered one after another, starting at time 0.
 * Each block is { pid: 'P1' | null (idle) | undefined (not chosen), end: number }.
 * A block is correct when the solution runs that same process for its whole time range,
 * so splitting one run into several blocks (P1 0–3, P1 3–7) is still accepted.
 */
export function checkGantt(blocks, segments) {
  const truth = unitTimeline(segments);
  const total = truth.length;
  let start = 0;

  const results = blocks.map((block) => {
    if (block.pid === undefined) return { start, end: block.end, ok: false, problem: 'no-process' };
    if (!Number.isInteger(block.end) || block.end <= start) {
      return { start, end: block.end, ok: false, problem: 'bad-end' };
    }
    let ok = block.end <= total;
    for (let t = start; ok && t < block.end; t++) ok = truth[t] === block.pid;
    const result = { start, end: block.end, ok, problem: ok ? null : 'wrong' };
    start = block.end;
    return result;
  });

  return {
    blocks: results,
    reached: start,
    total,
    complete: results.length > 0 && results.every((r) => r.ok) && start === total,
  };
}
