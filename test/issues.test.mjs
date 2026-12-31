import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { sync } from '../issues.mjs';

const services = [{ id: 'a', group: 'A', name: 'home' }, { id: 'b', group: 'B', name: 'home' }];
const fault = (service, more = {}) => ({ id: `x-${service}`, service, lastGood: '2026-12-24T10:00:00Z', from: '2026-12-24T10:05:00Z', lastBad: '2026-12-24T10:10:00Z', to: null, why: 'answered 500, expected 200', issue: null, told: false, ...more });

async function github(work, broken = false) {
  const issues = [], log = [], bodies = Object.defineProperty(log, 'bodies', { value: [] }).bodies;
  const server = createServer(async (q, a) => {
    let body = ''; for await (const c of q) body += c; body = body ? JSON.parse(body) : {};
    if (broken) { a.statusCode = 502; return a.end('{}'); }
    if (q.method === 'GET') return a.end(JSON.stringify(issues.filter((i) => i.state === 'open')));
    if (q.method === 'PATCH') { issues.find((i) => q.url.endsWith(`/${i.number}`)).state = body.state; log.push('close'); return a.end('{}'); }
    if (q.url.endsWith('/comments')) { log.push('comment'); return a.end('{}'); }
    issues.push({ number: issues.length + 1, state: 'open', title: body.title }); log.push(`open: ${body.title}`); bodies.push(body.body); a.end(JSON.stringify(issues.at(-1)));
  });
  await new Promise((go) => server.listen(0, go));
  try { await work({ api: `http://127.0.0.1:${server.address().port}`, repo: 'me/status', token: 't' }); } finally { server.close(); }
  return log;
}

test('one fault: one notice when it begins, one when it ends, nothing between', async () => {
  const log = await github(async (o) => {
    const state = { faults: [fault('a')] };
    await sync(state, services, o); await sync(state, services, o);
    state.faults[0].to = '2026-12-24T10:15:00Z';
    await sync(state, services, o); await sync(state, services, o);
  });
  assert.deepEqual(log, ['open: Down: A, home', 'comment', 'close']);
});
test('two services at once share one issue, and it closes when both are back', async () => {
  const log = await github(async (o) => {
    const state = { faults: [fault('a'), fault('b')] };
    await sync(state, services, o);
    state.faults[0].to = '2026-12-24T10:15:00Z'; await sync(state, services, o);
    state.faults[1].to = '2026-12-24T10:20:00Z'; await sync(state, services, o);
  });
  assert.deepEqual(log, ['open: Down: 2 addresses', 'comment', 'comment', 'close']);
});
test('the notice also names my second account, so that it reaches the mailbox I read', async () => {
  const named = await github((o) => sync({ faults: [fault('a')] }, services, { ...o, alsoTell: 'second-me' }));
  assert.match(named.bodies[0], /\n\ncc @second-me$/);
  assert.doesNotMatch((await github((o) => sync({ faults: [fault('a')] }, services, o))).bodies[0], /@/);
  const { alsoTell } = JSON.parse(readFileSync(new URL('../services.json', import.meta.url), 'utf8'));
  assert.match(alsoTell, /^[a-z0-9-]+$/);
});
test('GitHub does not answer: the fault stays untold and the next round tries again', async () => {
  const state = { faults: [fault('a')] };
  await github(async (o) => assert.rejects(sync(state, services, o)), true);
  assert.equal(state.faults[0].issue, null);
  assert.equal((await github((o) => sync(state, services, o))).length, 1);
});
