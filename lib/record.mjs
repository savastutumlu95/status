// The record: one plain text file a day (UTC), one line for each look, only ever added to.
//   time <tab> service <tab> word <tab> milliseconds <tab> HTTP code <tab> why
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const dayOf = (time) => new Date(time).toISOString().slice(0, 10);
export const fileOf = (dir, day) => join(dir, 'checks', day.slice(0, 7), `${day}.txt`);
export const nextDay = (day) => dayOf(Date.parse(day) + 86400000);

export function append(dir, { at, results }) {
  const file = fileOf(dir, dayOf(at));
  mkdirSync(dirname(file), { recursive: true });
  const clean = (s) => String(s).replace(/[\t\r\n]+/g, ' ');
  appendFileSync(file, results.map((r) => [at, r.id, r.word, r.ms, r.code, clean(r.why)].join('\t') + '\n').join(''));
}

export function readDay(dir, day) {
  const file = fileOf(dir, day);
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line, i) => {
    const [at, id, word, ms, code, why = ''] = line.split('\t');
    const t = Date.parse(at);
    if (!Number.isFinite(t) || !['up', 'slow', 'down', 'void'].includes(word)) throw new Error(`${file}:${i + 1} cannot be read`);
    return { t, id, word, ms: Number(ms), code: Number(code), why };
  });
}

export function allDays(dir) {
  const root = join(dir, 'checks');
  if (!existsSync(root)) return [];
  return readdirSync(root).filter((m) => /^\d{4}-\d{2}$/.test(m))
    .flatMap((m) => readdirSync(join(root, m))).filter((f) => /^\d{4}-\d{2}-\d{2}\.txt$/.test(f)).map((f) => f.slice(0, 10)).sort();
}
