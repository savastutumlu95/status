// One look at one address. The answer is one of four words:
//   up    the right page came, with its content, in time
//   slow  the same, but it took longer than slowMs. It counts as up, and it is shown
//   down  no answer, a wrong answer, or a page without its content
//   void  this look says nothing about the service (the checker was refused, or had no network)

export function textOf(body) {
  return body
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&nbsp;|&#160;/g, ' ')
    .replace(/\s+/g, ' ');
}

const WHY = [
  [/ENOTFOUND|EAI_AGAIN/, 'address not found'],
  [/ECONNREFUSED/, 'connection refused'],
  [/ECONNRESET|UND_ERR_SOCKET|EPIPE/, 'connection broke off'],
  [/CERT|SSL|TLS|ALTNAME/, 'certificate problem'],
  [/REDIRECT|redirect count/i, 'redirects in a circle'],
];

function reasonOf(error, timeoutMs) {
  const all = [error?.name, error?.code, error?.message, error?.cause?.code, error?.cause?.message].join(' ');
  if (/TimeoutError|aborted due to timeout|TIMEOUT/i.test(all)) return `no full answer in ${timeoutMs / 1000} s`;
  return WHY.find(([re]) => re.test(all))?.[1] ?? 'no answer';
}

export async function look(service, options) {
  const { timeoutMs, slowMs, agent } = options;
  const start = performance.now();
  const took = () => Math.round(performance.now() - start);
  try {
    const answer = await fetch(service.url, {
      headers: { 'user-agent': agent, 'cache-control': 'no-cache' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await answer.text(); // the clock runs until the last byte
    const ms = took();
    const code = answer.status;
    const say = (word, why = '') => ({ id: service.id, word, ms, code, why });

    if (answer.headers.get('x-vercel-mitigated') || answer.headers.get('cf-mitigated')) return say('void', 'the host refused the checker');
    if (code !== service.status) return say('down', `answered ${code}, expected ${service.status}`);
    if (service.host && new URL(answer.url).host !== service.host) return say('down', `ended at ${new URL(answer.url).host}`);
    if (Buffer.byteLength(body) < (service.minBytes ?? 1)) return say('down', 'page is empty or nearly empty');
    const text = textOf(body);
    for (const words of service.must ?? []) if (!text.includes(words)) return say('down', `«${words}» is missing`);
    for (const { what, re, times } of service.mustMatch ?? []) {
      if ((text.match(new RegExp(re, 'g')) ?? []).length < times) return say('down', `missing: ${what}`);
    }
    return say(ms > slowMs ? 'slow' : 'up');
  } catch (error) {
    return { id: service.id, word: 'down', ms: took(), code: 0, why: reasonOf(error, timeoutMs) };
  }
}

async function reachable(url, options) {
  try {
    const answer = await fetch(url, { signal: AbortSignal.timeout(options.timeoutMs) });
    await answer.arrayBuffer();
    return true;
  } catch { return false; }
}

// All services at once. If every one of them failed without any answer, first ask two pages that
// are not mine. If those are silent too, the checker had no network, and the round is void.
export async function round(config) {
  const at = new Date();
  let results = await Promise.all(config.services.map((s) => look(s, config)));
  if (results.every((r) => r.word === 'down' && r.code === 0)) {
    const others = await Promise.all(config.controls.map((url) => reachable(url, config)));
    if (!others.some(Boolean)) results = results.map((r) => ({ ...r, word: 'void', why: 'the checker had no network' }));
  }
  return { at: at.toISOString().replace(/\.\d+Z$/, 'Z'), results };
}
