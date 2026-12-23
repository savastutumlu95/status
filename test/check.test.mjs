// Real answers from a small server on this machine, broken on purpose.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { look, round, textOf } from '../lib/check.mjs';

const full = `<html><script>var x="35.10 %"</script><h1>BİM Birleşik Mağazalar</h1><p>1.6 % 12.40 % 0.31 % TRY 428,574,350,000 total assets</p>${'<p>words</p>'.repeat(200)}</html>`;
let server, base;
const options = { timeoutMs: 600, slowMs: 150, agent: 'test', controls: [] };
const service = (path, more = {}) => ({ id: 's', url: base + path, host: new URL(base).host, status: 200, minBytes: 1000, must: ['BİM Birleşik Mağazalar'],
  mustMatch: [{ what: 'three ratios in percent', re: '\\d{1,3}\\.\\d{1,2} ?%', times: 3 }], ...more });

before(async () => {
  const pages = {
    '/good': (q, a) => a.end(full),
    '/slow': (q, a) => setTimeout(() => a.end(full), 250),
    '/never': () => {},
    '/drip': (q, a) => { a.write(full); }, // sends the page and never finishes
    '/empty': (q, a) => a.end(''),
    '/shell': (q, a) => a.end(`<title>BİM Birleşik Mağazalar</title>${'<div></div>'.repeat(200)}`), // answers 200 without a figure
    '/broken': (q, a) => { a.statusCode = 500; a.end(full); },
    '/moved': (q, a) => { a.statusCode = 302; a.setHeader('location', base.replace('127.0.0.1', 'localhost') + '/good'); a.end(); },
    '/circle': (q, a) => { a.statusCode = 302; a.setHeader('location', '/circle'); a.end(); },
    '/refused': (q, a) => { a.statusCode = 403; a.setHeader('x-vercel-mitigated', 'challenge'); a.end('checkpoint'); },
    '/cut': (q, a) => { a.write('half'); setTimeout(() => a.destroy(), 20); },
  };
  server = createServer((q, a) => (pages[q.url] ?? ((_, r) => { r.statusCode = 404; r.end(full); }))(q, a));
  await new Promise((go) => server.listen(0, go));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); });

const cases = [
  ['a good page is up', '/good', 'up', ''],
  ['a late page is slow', '/slow', 'slow', ''],
  ['no answer in time is down', '/never', 'down', 'no full answer in 0.6 s'],
  ['a page that never ends is down', '/drip', 'down', 'no full answer in 0.6 s'],
  ['an empty page is down, although it says 200', '/empty', 'down', 'page is empty or nearly empty'],
  ['a page without its figures is down, although it says 200', '/shell', 'down', 'missing: three ratios in percent'],
  ['a server error is down', '/broken', 'down', 'answered 500, expected 200'],
  ['a wrong address on the right server is down', '/no-such-page', 'down', 'answered 404, expected 200'],
  ['a page that ends on another site is down', '/moved', 'down', /^ended at localhost/],
  ['a circle of redirects is down', '/circle', 'down', 'redirects in a circle'],
  ['a connection that breaks off is down', '/cut', 'down', 'connection broke off'],
  ['being refused as a robot says nothing about visitors', '/refused', 'void', 'the host refused the checker'],
];
for (const [name, path, word, why] of cases) test(name, async () => {
  const r = await look(service(path), options);
  assert.equal(r.word, word, r.why);
  if (why instanceof RegExp) assert.match(r.why, why); else assert.equal(r.why, why);
});
test('a wrong address is down', async () => {
  const r = await look({ id: 's', url: 'https://no-such-host.invalid/', status: 200 }, options);
  assert.deepEqual([r.word, r.why], ['down', 'address not found']);
});
test('a figure that stands only in a script does not count as shown', () => assert.ok(!textOf('<script>1.6 %</script>').includes('1.6')));

const dead = [{ id: 'a', url: 'http://127.0.0.1:1/', status: 200 }, { id: 'b', url: 'http://127.0.0.1:1/', status: 200 }];
test('everything silent, and other sites too: the checker had no network, the round is void', async () => {
  const r = await round({ ...options, services: dead, controls: ['http://127.0.0.1:1/'] });
  assert.deepEqual(r.results.map((x) => x.word), ['void', 'void']);
});
test('everything silent, but other sites answer: they really are down', async () => {
  const r = await round({ ...options, services: dead, controls: [base + '/good'] });
  assert.deepEqual(r.results.map((x) => x.word), ['down', 'down']);
});
