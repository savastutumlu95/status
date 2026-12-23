// DAYS.md: one line a day, for people who read on GitHub.   node ledger.mjs record
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { add, coverage, uptime } from './lib/figures.mjs';

export function ledger(days, faults) {
  const rows = Object.entries(days).reverse().map(([day, byId]) => {
    const list = Object.values(byId), sum = add(list), whole = list.filter((x) => x.down === 0 && uptime(x) !== null).length;
    return `| ${day} | ${Math.floor(coverage(sum) * 100)}% | ${whole} of ${list.length} | ${sum.failed} of ${sum.checks} | ${faults.filter((f) => f.from.startsWith(day)).length} |`;
  });
  return `# One line a day\n\nWritten by the checker after each day ends (UTC). «Measured» is the share of the day that a check speaks for. An address with less than half its day measured isn't counted as up all day.\n\n| Day | Measured | Up all day, as far as measured | Failed checks | Faults |\n|---|---|---|---|---|\n${rows.join('\n')}\n`;
}

if (import.meta.main) {
  const dir = process.argv[2] ?? 'record', json = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const days = json('days.json');
  writeFileSync(join(import.meta.dirname, 'DAYS.md'), ledger(days, json('state.json').faults));
}
