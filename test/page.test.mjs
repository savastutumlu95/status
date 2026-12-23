import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { append } from '../lib/record.mjs';
import { readDay } from '../lib/record.mjs';
import { step } from '../lib/faults.mjs';
import { dayFigures, finishDays } from '../lib/days.mjs';
import { ledger } from '../ledger.mjs';
import { render } from '../page.mjs';

const real = JSON.parse(readFileSync(new URL('../services.json', import.meta.url), 'utf8'));
const config = { ...real, services: real.services.slice(0, 2) };
const [A, B] = config.services.map((s) => s.id);

function build(rounds) {
  const dir = mkdtempSync(join(tmpdir(), 'status-')), state = { since: rounds[0][0], seen: {}, faults: [] };
  let latest;
  for (const [at, a, b] of rounds) { latest = { at, results: [[A, a], [B, b]].map(([id, word]) => ({ id, word, ms: 200, code: 200, why: word === 'down' ? '<b>no answer</b>' : '' })) }; append(dir, latest); step(state, latest); }
  const since = Date.parse(state.since), now = Date.parse(latest.at), day = latest.at.slice(0, 10);
  const days = finishDays(dir, {}, [A, B], since, now);
  return { days, state, html: render({ config, state, days, reports: [], looks: readDay(dir, day), repo: 'me/status',
    now: { ...latest, since: state.since, today: { day, figures: dayFigures(dir, day, [A, B], now) }, faults: state.faults.filter((f) => !f.to) } }) };
}
const part = (html, id) => html.split(`data-id="${id}"`)[1].split('</article>')[0];

test('a service that is down is said first, and what a page answered cannot become code on mine', () => {
  const { html } = build([['2026-12-24T10:00:00Z', 'up', 'up'], ['2026-12-24T10:05:00Z', 'down', 'up'], ['2026-12-24T10:10:00Z', 'down', 'up']]);
  assert.match(html, /Sağlama, home page isn’t answering properly/);
  assert.match(part(html, A), /down since 10:05/);
  assert.match(part(html, B), /<b>up<\/b>/);
  assert.ok(!html.includes('<b>no answer</b>'));
});
test('a check that failed this very moment is in the figures already', () => {
  const { html } = build([['2026-12-24T10:00:00Z', 'up', 'up'], ['2026-12-24T10:05:00Z', 'down', 'up']]);
  assert.match(part(html, A), /1 of 2 checks failed/);
  assert.match(part(html, A), /failed the last check/);
});
test('checks that came hours late give no uptime figure, only what was measured', () => {
  const { html } = build([['2026-12-24T00:00:00Z', 'up', 'up'], ['2026-12-24T07:30:00Z', 'up', 'up'], ['2026-12-24T15:00:00Z', 'up', 'up']]);
  assert.match(part(html, A), /No figure before a full day is measured/);
  assert.ok(!/100<small>% up/.test(html));
  assert.match(part(html, A), /2\.2% of the time measured/);
});
test('the line of the day does not call a half-measured day a good one', () => {
  const { days } = build([['2026-12-24T00:00:00Z', 'up', 'up'], ['2026-12-25T00:00:00Z', 'up', 'up']]);
  assert.match(ledger(days, []), /\| 2026-12-24 \| 0% \| 0 of 2 \| 0 of 2 \| 0 \|/);
});
