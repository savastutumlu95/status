// One round: look, write it down, see whether a fault begins or ends, bring the figures up to date.
//   node run.mjs --data record              one round
//   node run.mjs --data record --every 300 --for 3600     a round every five minutes for an hour
//   node run.mjs --data record --rebuild    no round: count every day again from the text files
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { round } from './lib/check.mjs';
import { append, dayOf } from './lib/record.mjs';
import { step } from './lib/faults.mjs';
import { dayFigures, finishDays } from './lib/days.mjs';

const read = (file, other) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : other);
const write = (file, value) => writeFileSync(file, JSON.stringify(value, null, 1) + '\n');

export async function oneRound(config, dir, { by = 'hand', rebuild = false } = {}) {
  mkdirSync(dir, { recursive: true });
  const at = (name) => join(dir, name);
  const state = read(at('state.json'), { since: null, last: null, seen: {}, faults: [], pageAt: null });
  let news = { opened: [], closed: [] }, latest = read(at('now.json'), null);
  if (!rebuild) {
    const result = await round(config);
    append(dir, result);
    state.since ??= result.at;
    news = step(state, result);
    latest = { at: result.at, before: state.last, by, results: result.results };
    state.last = result.at;
  }
  if (!state.since) throw new Error('the record is empty');
  const ids = config.services.map((s) => s.id), since = Date.parse(state.since), now = Date.parse(state.last);
  const days = finishDays(dir, read(at('days.json'), {}), ids, since, now, rebuild);
  latest.today = { day: dayOf(now), figures: dayFigures(dir, dayOf(now), ids, now) };
  latest.since = state.since;
  latest.faults = state.faults.filter((f) => !f.to);
  // The page is built again when a fault begins or ends, and otherwise about once an hour.
  const page = !rebuild && (news.opened.length + news.closed.length > 0 || !state.pageAt || now - Date.parse(state.pageAt) > 55 * 60000);
  if (page) state.pageAt = state.last;
  write(at('state.json'), state); write(at('days.json'), days); write(at('now.json'), latest);
  return { latest, news, page, tell: state.faults.some((f) => !f.issue || (f.to && !f.told)) };
}

if (import.meta.main) {
  const { values: o } = parseArgs({ options: {
    data: { type: 'string', default: 'record' }, services: { type: 'string', default: join(import.meta.dirname, 'services.json') },
    by: { type: 'string', default: 'hand' }, every: { type: 'string' }, for: { type: 'string' }, rebuild: { type: 'boolean', default: false }, gap: { type: 'string' },
  } });
  const config = JSON.parse(readFileSync(o.services, 'utf8'));
  const out = (line) => process.env.GITHUB_OUTPUT && appendFileSync(process.env.GITHUB_OUTPUT, line + '\n');
  // Two clocks can start a round. If the other one was here a moment ago, this one has nothing to do.
  const before = read(join(o.data, 'state.json'), null)?.last;
  if (o.gap && before && Date.now() - Date.parse(before) < Number(o.gap) * 1000) { console.log('looked at', before, 'already'); out('looked=false'); process.exit(0); }
  const end = Date.now() + Number(o.for ?? 0) * 1000;
  for (let next = Date.now(); ;) {
    const { latest, news, page, tell } = await oneRound(config, o.data, o);
    console.log(latest.at, latest.results.map((r) => `${r.id} ${r.word} ${r.ms}ms${r.why ? ` (${r.why})` : ''}`).join(' · '));
    for (const f of news.opened) console.log('  fault begins:', f.id, f.why);
    for (const f of news.closed) console.log('  fault ends:', f.id);
    const down = latest.results.filter((r) => r.word === 'down').map((r) => r.id), blind = latest.results.filter((r) => r.word === 'void').length;
    out(`looked=true\npage=${page}\ntell=${tell}\nline=${latest.at.slice(0, 16).replace('T', ' ')} ${down.length ? `down: ${down.join(', ')}` : blind ? `${blind} not measured` : 'all up'}`);
    if (!o.every || (next += Number(o.every) * 1000) > end) break;
    await new Promise((go) => setTimeout(go, Math.max(0, next - Date.now())));
  }
}
