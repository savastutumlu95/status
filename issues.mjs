// Tells me, once. A fault opens one GitHub issue, and GitHub sends me one mail. When it is over, the
// issue is closed, and that is the second mail. Services that fall over together share one issue.
// GitHub writes to the mailbox of every account that is assigned or named. The notice also names my second
// account (alsoTell in services.json), so that it reaches the mailbox I read all day.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { length } from './lib/faults.mjs';

export async function sync(state, services, { api, repo, token, owner = repo.split('/')[0], alsoTell, save = () => {} }) {
  const call = async (method, path, body) => {
    const answer = await fetch(`${api}/repos/${repo}${path}`, {
      method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000),
      headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'content-type': 'application/json' },
    });
    if (!answer.ok) throw new Error(`${method} ${path}: ${answer.status}`);
    return answer.json();
  };
  const name = (f) => { const s = services.find((x) => x.id === f.service); return s ? `${s.group}, ${s.name}` : f.service; };
  const line = (f) => `**${name(f)}**\nFirst failed check: ${f.from} (${f.why})\nLast good check: ${f.lastGood ?? 'none on record'}\nRecord: \`${f.id}\``;

  const fresh = state.faults.filter((f) => !f.issue);
  if (fresh.length) {
    const open = (await call('GET', '/issues?labels=fault&state=open&per_page=1'))[0];
    const text = fresh.map(line).join('\n\n');
    let number = open?.number;
    if (number) await call('POST', `/issues/${number}/comments`, { body: `Also down:\n\n${text}` });
    else {
      const title = fresh.length === 1 ? `Down: ${name(fresh[0])}` : `Down: ${fresh.length} addresses`;
      number = (await call('POST', '/issues', { title, labels: ['fault'], assignees: [owner], body: `${text}\n\nTwo checks in a row failed. When it is over, tell it in ten lines: faults/TEMPLATE.md${alsoTell ? `\n\ncc @${alsoTell}` : ''}` })).number;
    }
    for (const f of fresh) f.issue = number;
    save();
  }
  const over = state.faults.filter((f) => f.to && !f.told);
  for (const number of new Set(over.map((f) => f.issue))) {
    const mine = over.filter((f) => f.issue === number);
    await call('POST', `/issues/${number}/comments`, { body: mine.map((f) => `**${name(f)}** is back. It was down ${length(f)}. First good check: ${f.to}`).join('\n\n') });
    if (!state.faults.some((f) => f.issue === number && !f.to)) await call('PATCH', `/issues/${number}`, { state: 'closed' });
    for (const f of mine) f.told = true;
    save();
  }
}

if (import.meta.main) {
  const file = join(process.argv[2] ?? 'record', 'state.json');
  const state = JSON.parse(readFileSync(file, 'utf8'));
  const { services, alsoTell } = JSON.parse(readFileSync(join(import.meta.dirname, 'services.json'), 'utf8'));
  await sync(state, services, {
    alsoTell,
    api: process.env.GITHUB_API_URL ?? 'https://api.github.com', repo: process.env.GITHUB_REPOSITORY, token: process.env.GITHUB_TOKEN,
    save: () => writeFileSync(file, JSON.stringify(state, null, 1) + '\n'),
  });
}
