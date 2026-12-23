import { test } from 'node:test';
import assert from 'node:assert/strict';
import timer from '../timer/worker.js';

const env = { REPO: 'me/status', GITHUB_TOKEN: 't' };
async function pressed(status) {
  const real = globalThis.fetch; let seen;
  globalThis.fetch = async (url, o) => { seen = { url, ...o }; return new Response('{}', { status }); };
  try { await timer.scheduled({}, env); } finally { globalThis.fetch = real; }
  return seen;
}
test('the clock starts the check on main and nothing else', async () => {
  const { url, method, body } = await pressed(200);
  assert.deepEqual([url, method, body], ['https://api.github.com/repos/me/status/actions/workflows/check.yml/dispatches', 'POST', '{"ref":"main"}']);
});
test('a refused press is an error in the clock’s own log', () => assert.rejects(pressed(401), /401/));
