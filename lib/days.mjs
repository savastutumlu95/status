// Whole days out of the record. days.json can be thrown away and built again from the text files.
import { allDays, dayOf, nextDay, readDay } from './record.mjs';
import { tally } from './figures.mjs';

const DAY = 86400000;

// The day's own looks, and the nearest recorded day before and after it: a look speaks past midnight,
// and a fault can last over days when nobody looked. On the very first day the hours before the first look
// are time that nobody measured, and they are counted as that.
export function dayFigures(dir, day, ids, now, days = allDays(dir)) {
  const near = [days.filter((d) => d < day).at(-1), day, days.find((d) => d > day)].filter(Boolean);
  const looks = near.flatMap((d) => readDay(dir, d)).sort((a, b) => a.t - b.t);
  const from = Date.parse(day), to = Math.min(Date.parse(day) + DAY, now + 1); // + 1: the newest look counts at once, above all a failed one
  return Object.fromEntries(ids.map((id) => [id, tally(looks.filter((l) => l.id === id), from, to)]));
}

// Finished days. Yesterday is always counted again, because its last look is only bounded by today's first.
export function finishDays(dir, known, ids, since, now, again = false) {
  const today = dayOf(now), yesterday = dayOf(Date.parse(today) - DAY), days = allDays(dir);
  const out = {};
  for (let d = dayOf(since); d < today; d = nextDay(d)) {
    out[d] = !again && known[d] && d !== yesterday ? known[d] : dayFigures(dir, d, ids, now, days);
  }
  return out;
}
