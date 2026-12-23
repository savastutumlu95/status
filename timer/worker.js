// The clock. GitHub starts scheduled runs hours late, so this presses the button every five minutes.
// It looks at nothing itself and stores nothing. If it stops, the page says the checks are late.
export async function press(env) {
  const answer = await fetch(`https://api.github.com/repos/${env.REPO}/actions/workflows/check.yml/dispatches`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2026-03-10', 'user-agent': 'status-timer', 'content-type': 'application/json' },
    body: JSON.stringify({ ref: 'main' }),
  });
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status}`);
}
export default { scheduled: (event, env) => press(env) };
