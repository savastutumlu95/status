// From looks to figures. The one rule that matters here:
// a look speaks for the time until the next look, but never for more than SPEAKS_FOR.
// Time that nobody looked at is «not measured». It is never counted as up.
export const MINUTE = 60000;
export const SPEAKS_FOR = 10 * MINUTE;

const good = (c) => c.word === 'up' || c.word === 'slow';

// Milliseconds up, down and not measured between `from` and `to`, for one service.
// `checks` are that service's looks in order of time. They may reach beyond the window on both sides.
export function tally(checks, from, to) {
  let up = 0, down = 0;
  const inside = (a, b) => Math.max(0, Math.min(b, to) - Math.max(a, from));
  checks.forEach((c, i) => {
    if (c.word === 'void' || c.t >= to) return;
    const end = checks[i + 1]?.t ?? Infinity;
    const speaks = Math.min(end, c.t + SPEAKS_FOR);
    if (good(c)) { up += inside(c.t, speaks); return; }
    // Down at this look and still down at the next one that says anything: the time between was down too,
    // also when the checks were late.
    const next = checks.slice(i + 1).find((n) => n.word !== 'void');
    down += inside(c.t, next?.word === 'down' ? next.t : speaks);
  });
  const own = checks.filter((c) => c.t >= from && c.t < to);
  const times = own.filter(good).map((c) => c.ms).sort((a, b) => a - b);
  const at = (q) => (times.length ? times[Math.min(times.length - 1, Math.ceil(q * times.length) - 1)] : null);
  return {
    up, down, open: Math.max(0, to - from - up - down),
    checks: own.filter((c) => c.word !== 'void').length,
    failed: own.filter((c) => c.word === 'down').length,
    slow: own.filter((c) => c.word === 'slow').length,
    voids: own.filter((c) => c.word === 'void').length,
    ms: at(0.5), ms95: at(0.95),
  };
}

export function add(list) {
  const sum = { up: 0, down: 0, open: 0, checks: 0, failed: 0, slow: 0, voids: 0 };
  for (const x of list) for (const k of Object.keys(sum)) sum[k] += x[k];
  return sum;
}

// Rounded down, never up: 99.999 is written 99.99, and 100 only when no look failed.
export function percentUp({ up, down }) {
  if (up + down === 0) return null;
  if (down === 0) return '100';
  return (Math.floor((up / (up + down)) * 10000) / 100).toFixed(2);
}
export function coverage({ up, down, open }) {
  const all = up + down + open;
  return all === 0 ? 0 : (up + down) / all;
}
// No uptime figure at all while less than half the time is measured. And none for a service as a whole
// before a full day of measured time: «100%» after two checks would be true and worth nothing.
export const ENOUGH = 0.5;
export const uptime = (x) => (coverage(x) >= ENOUGH ? percentUp(x) : null);
export const FIRST = 24 * 60 * MINUTE;
export const overall = (x) => (x.up + x.down >= FIRST ? uptime(x) : null);
