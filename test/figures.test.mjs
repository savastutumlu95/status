import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { coverage, MINUTE as M, overall, percentUp, tally, uptime } from '../lib/figures.mjs';
import { step, length } from '../lib/faults.mjs';
import { append } from '../lib/record.mjs';
import { dayFigures, finishDays } from '../lib/days.mjs';

const looks = (...list) => list.map(([min, word, ms = 100]) => ({ t: min * M, word, ms }));
const every5 = (from, to, word = 'up') => { const out = []; for (let m = from; m < to; m += 5) out.push([m, word]); return out; };
const minutes = (x) => [x.up / M, x.down / M, x.open / M];

test('an hour of good checks is an hour up', () => assert.deepEqual(minutes(tally(looks(...every5(0, 60)), 0, 60 * M)), [60, 0, 0]));

test('a check that comes three hours late: ten minutes up, the rest not measured', () => {
  const x = tally(looks([0, 'up'], [180, 'up']), 0, 190 * M);
  assert.deepEqual(minutes(x), [20, 0, 170]);
  assert.equal(uptime(x), null, 'no uptime figure out of 11% of the time');
});
test('the figure Upptime would give for that day is 100%. Here it is none', () => {
  const x = tally(looks([0, 'up'], [450, 'up'], [900, 'up']), 0, 1440 * M);
  assert.equal(coverage(x) < 0.03, true);
  assert.equal(uptime(x), null);
});
test('down before a gap and down after it: the gap was down', () =>
  assert.deepEqual(minutes(tally(looks([0, 'down'], [180, 'down'], [185, 'up']), 0, 190 * M)), [5, 185, 0]));
test('down, then nothing for hours, then up: only ten minutes are known to be down', () =>
  assert.deepEqual(minutes(tally(looks([0, 'down'], [180, 'up']), 0, 185 * M)), [5, 10, 170]));
test('a void check counts neither way', () => {
  const x = tally(looks([0, 'up'], [5, 'void'], [10, 'up']), 0, 15 * M);
  assert.deepEqual([...minutes(x), x.checks, x.voids], [10, 0, 5, 2, 1]);
});
test('a void check between two failed ones does not make the time good', () =>
  assert.deepEqual(minutes(tally(looks([0, 'down'], [5, 'void'], [10, 'down'], [15, 'up']), 0, 20 * M)), [5, 15, 0]));
test('one failed check is in the figure, although nobody gets a mail', () => {
  const x = tally(looks(...every5(0, 30), [30, 'down'], ...every5(35, 60)), 0, 60 * M);
  assert.deepEqual([...minutes(x), x.failed, uptime(x)], [55, 5, 0, 1, '91.66']);
});
test('never rounded up to 100', () => {
  assert.equal(percentUp({ up: 999999, down: 1 }), '99.99');
  assert.equal(percentUp({ up: 5, down: 0 }), '100');
  assert.equal(percentUp({ up: 0, down: 0 }), null);
});
test('no figure for a service before a full day is measured', () => {
  assert.equal(overall(tally(looks([0, 'up'], [5, 'up']), 0, 10 * M)), null);
  assert.equal(overall(tally(looks(...every5(0, 1440)), 0, 1440 * M)), '100');
});
test('nothing before the first check and nothing after the last ten minutes', () =>
  assert.deepEqual(minutes(tally(looks([0, 'up']), 0, 60 * M)), [10, 0, 50]));
test('answer times come from good checks only', () => {
  const x = tally(looks([0, 'up', 100], [5, 'slow', 4000], [10, 'down', 10000]), 0, 15 * M);
  assert.deepEqual([x.ms, x.ms95, x.slow], [100, 4000, 1]);
});

const run = (list) => { const state = { seen: {}, faults: [] }, log = [];
  for (const [min, word] of list) { const n = step(state, { at: new Date(min * M).toISOString().replace('.000', ''), results: [{ id: 'a', word, why: 'x' }] }); log.push(n.opened.length ? 'open' : n.closed.length ? 'close' : '-'); }
  return { state, log }; };
test('one failed check opens nothing', () => assert.deepEqual(run([[0, 'up'], [5, 'down'], [10, 'up'], [15, 'down'], [20, 'up']]).log, ['-', '-', '-', '-', '-']));
test('two in a row open a fault, two good ones close it, once each', () => {
  const { log, state } = run([[0, 'up'], [5, 'down'], [10, 'down'], [15, 'down'], [20, 'up'], [25, 'up'], [30, 'up']]);
  assert.deepEqual(log, ['-', '-', 'open', '-', '-', 'close', '-']);
  assert.equal(length(state.faults[0]), 'between 10 min and 20 min');
  assert.equal(state.faults[0].from.slice(11, 16) + state.faults[0].to.slice(11, 16), '00:0500:20');
});
test('a service that flickers is one fault, not ten mails', () =>
  assert.deepEqual(run([[0, 'down'], [5, 'down'], [10, 'up'], [15, 'down'], [20, 'up'], [25, 'down'], [30, 'up'], [35, 'up']]).log.filter((x) => x !== '-'), ['open', 'close']));
test('a void check opens nothing and closes nothing', () =>
  assert.deepEqual(run([[0, 'down'], [5, 'void'], [10, 'down'], [15, 'up'], [20, 'void'], [25, 'up']]).log, ['-', '-', 'open', '-', '-', 'close']));

test('days: midnight, a day nobody looked at, and counting again gives the same', () => {
  const dir = mkdtempSync(join(tmpdir(), 'status-'));
  const put = (at, word) => append(dir, { at, results: [{ id: 'a', word, ms: 1, code: 200, why: '' }] });
  put('2026-12-24T23:50:00Z', 'up'); put('2026-12-24T23:56:00Z', 'down');
  put('2026-12-25T00:01:00Z', 'down'); put('2026-12-25T00:06:00Z', 'up');
  put('2026-12-27T12:00:00Z', 'up');
  const since = Date.parse('2026-12-24T23:50:00Z'), now = Date.parse('2026-12-27T12:00:00Z');
  const days = finishDays(dir, {}, ['a'], since, now);
  assert.deepEqual(minutes(days['2026-12-24'].a), [6, 4, 1430]);
  assert.deepEqual(minutes(days['2026-12-25'].a), [10, 6, 1424]);
  assert.deepEqual(minutes(days['2026-12-26'].a), [0, 0, 1440]);
  assert.deepEqual(finishDays(dir, days, ['a'], since, now, true), days);
  assert.equal(uptime(dayFigures(dir, '2026-12-27', ['a'], now).a), null);
  rmSync(dir, { recursive: true });
});
