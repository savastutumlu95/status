// When does a fault begin and end? Two failed looks in a row open it, two good looks in a row close it.
// One failed look opens nothing and sends nothing. It stays in the record and in the figures.
const good = (r) => r.word === 'up' || r.word === 'slow';

// state.seen[service] = { lastGood, bad: [first failed look, why, count], good: first good look after a fault }
export function step(state, { at, results }) {
  const news = { opened: [], closed: [] };
  for (const r of results) {
    if (r.word === 'void') continue;
    const s = (state.seen[r.id] ??= { lastGood: null, bad: null, good: null });
    const fault = state.faults.find((f) => f.service === r.id && !f.to);
    if (good(r)) {
      if (!fault) { s.bad = null; s.lastGood = at; continue; }
      if (!s.good) { s.good = at; continue; }
      fault.to = s.good;
      news.closed.push(fault);
      s.bad = null; s.good = null; s.lastGood = at;
      continue;
    }
    s.good = null; // one good look between failed ones does not end a fault
    s.bad ??= { from: at, why: r.why, count: 0 };
    s.bad.count += 1;
    if (fault) { fault.lastBad = at; fault.failed = s.bad.count; continue; }
    if (s.bad.count === 2) {
      const f = {
        id: `${s.bad.from.slice(0, 10)}-${s.bad.from.slice(11, 16).replace(':', '')}-${r.id}`,
        service: r.id, lastGood: s.lastGood, from: s.bad.from, lastBad: at, to: null, failed: 2, why: s.bad.why, issue: null, told: false,
      };
      state.faults.push(f);
      news.opened.push(f);
    }
  }
  return news;
}

const mins = (a, b) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60000));
export function words(minutes) {
  if (minutes < 90) return `${minutes} min`;
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
// Nobody sees the second it broke. Say the shortest and the longest it can have been.
export function length(f, now) {
  if (!f.to) return `for at least ${words(mins(f.from, now))}`;
  const short = mins(f.from, f.lastBad), long = f.lastGood ? mins(f.lastGood, f.to) : null;
  return long === null ? `at least ${words(short)}` : `between ${words(short)} and ${words(long)}`;
}
