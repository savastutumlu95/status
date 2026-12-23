// The page. Everything on it is written here, so it can be read without JavaScript, by people and by machines.
// The few lines of JavaScript only fetch the newest round and say so when the checks themselves are late.
//   node page.mjs --data record --out site
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { add, coverage, FIRST, MINUTE, overall, uptime } from './lib/figures.mjs';
import { dayOf, readDay } from './lib/record.mjs';
import { length } from './lib/faults.mjs';

const DAY = 86400000;
export const LATE = 20; // minutes without a round, and the page stops saying what is up «now»
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const date = (t, o = {}) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC', ...o });
const clock = (t) => new Date(t).toISOString().slice(11, 16);
const cover = (x) => { const c = coverage(x) * 100; return `${c < 10 ? c.toFixed(1) : Math.floor(c)}%`; };
const sec = (ms) => (ms === null ? '–' : `${(ms / 1000).toFixed(2)} s`);

const title = (s) => (s.name.includes('.') ? s.name : `${s.group}, ${s.name}`);
function dayWords(day, x) {
  if (!x) return `${date(day)}: nobody measured`;
  const up = uptime(x);
  return `${date(day)}: ${up === null ? 'too little measured for a figure' : `${up}% up`}, ${x.failed} of ${x.checks} checks failed, measured ${cover(x)} of the time`;
}

// One bar a day. Full height is the whole day. Dark is up, orange is down, empty is time nobody measured.
function ninety(figures, today, since) {
  const W = 90 * 8, H = 34, first = Date.parse(today) - 89 * DAY;
  let out = '';
  for (let i = 0; i < 90; i++) {
    const day = dayOf(first + i * DAY), x = Date.parse(day) + DAY > since ? figures[day] : null, X = i * 8;
    let bar = `<rect class="none" x="${X + 0.5}" y="${x ? 0.5 : H - 5.5}" width="5" height="${x ? H - 1 : 5}"/>`;
    if (x) {
      const all = x.up + x.down + x.open || 1;
      const down = x.down ? Math.max(5, (x.down / all) * H) : 0, up = x.up ? Math.min(H - down, Math.max(2, (x.up / all) * H)) : 0;
      if (up > 0) bar += `<rect class="up" x="${X}" y="${(H - up).toFixed(1)}" width="6" height="${up.toFixed(1)}"/>`;
      if (down) bar += `<rect class="down" x="${X}" y="${(H - up - down).toFixed(1)}" width="6" height="${down.toFixed(1)}"/>`;
    }
    out += `<g data-t="${esc(dayWords(day, x))}">${bar}<rect class="hit" x="${X - 1}" y="0" width="8" height="${H}"/></g>`;
  }
  return `<svg class="ninety" viewBox="0 0 ${W - 2} ${H}" preserveAspectRatio="none" role="img" aria-label="The last 90 days, one bar a day. The table below has the same figures.">${out}</svg>`;
}

// The last 24 hours, look by look: how long the answer took. Orange marks a failed look, a hole is time without a look.
function hours(looks, now, slowMs) {
  const W = 720, H = 44, from = now - DAY, x = (t) => ((t - from) / DAY) * W, top = Math.max(1000, ...looks.filter((l) => l.word !== 'down').map((l) => l.ms));
  const y = (ms) => H - 3 - (Math.min(ms, top) / top) * (H - 8);
  let path = '', last = null, dots = '';
  for (const l of looks) {
    if (l.t < from || l.word === 'void') continue;
    if (l.word === 'down') { dots += `<rect class="down" x="${(x(l.t) - 1.5).toFixed(1)}" y="0" width="3" height="${H}"/>`; last = null; continue; }
    path += `${last !== null && l.t - last <= 10 * MINUTE ? 'L' : 'M'}${x(l.t).toFixed(1)} ${y(l.ms).toFixed(1)}`;
    if (last === null || l.t - last > 10 * MINUTE) path += 'h.01';
    last = l.t;
  }
  return `<figure><svg class="hours" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Response time over the last 24 hours, highest ${sec(top)}"><line class="base" x1="0" x2="${W}" y1="${H - 1}" y2="${H - 1}"/>${dots}<path d="${path}"/></svg><figcaption><span>24 h ago</span><span>answer time, top of the picture ${sec(top)}</span><span>${clock(now)}</span></figcaption></figure>`;
}

export function render({ config, now: latest, days, state, reports, stories = {}, looks, repo, branch = 'record' }) {
  const now = Date.parse(latest.at), since = Date.parse(latest.since), today = latest.today.day;
  const all = { ...days, [today]: latest.today.figures };
  const window = Object.keys(all).filter((d) => Date.parse(d) > Date.parse(today) - 90 * DAY).sort();
  const word = Object.fromEntries(latest.results.map((r) => [r.id, r]));
  const open = Object.fromEntries(latest.faults.map((f) => [f.service, f]));
  const says = { up: 'up', slow: 'up, but slow', down: 'failed the last check', void: 'not measured just now' };
  const n = config.services.length, bad = latest.results.filter((r) => r.word === 'down').length, blind = latest.results.filter((r) => r.word === 'void').length;
  const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
  const head = bad === 1 ? `${title(config.services.find((s) => s.id === latest.results.find((r) => r.word === 'down').id))} isn’t answering properly.` : bad ? `${NUM[bad] ?? bad} of ${n} aren’t answering properly.` : blind ? `${n - blind} of ${n} are up. ${blind} couldn’t be measured.` : `All ${NUM[n]?.toLowerCase() ?? n} are up.`;
  const start = `${date(since)} ${new Date(since).getUTCFullYear()}`;

  const row = (s) => {
    const mine = Object.fromEntries(window.map((d) => [d, all[d][s.id]]).filter(([, x]) => x)), sum = add(Object.values(mine)), up = overall(sum), r = word[s.id], f = open[s.id];
    const own = looks.filter((l) => l.id === s.id), day = latest.today.figures[s.id];
    const table = Object.entries(mine).reverse().map(([d, x]) => `<tr><th scope="row">${date(d)}${d === today ? ', so far' : ''}</th><td>${uptime(x) === null ? 'too little' : `${uptime(x)}%`}</td><td>${cover(x)}</td><td>${x.failed} of ${x.checks}</td><td>${sec(x.ms)}</td><td>${sec(x.ms95)}</td></tr>`).join('');
    return `<article data-id="${s.id}" class="${f || r?.word === 'down' ? 'is-down' : r?.word === 'void' ? 'is-void' : 'is-up'}">
<header><h3><a href="${esc(s.url)}">${esc(title(s))}</a></h3><p class="now"><i aria-hidden="true"></i><b>${f ? `down since ${clock(f.from)}` : says[r?.word] ?? 'not measured yet'}</b>${r?.why ? ` <span>${esc(r.why)}</span>` : ''}</p></header>
<div class="figure"><p class="big">${up === null ? `<small class="none-yet">${sum.up + sum.down < FIRST ? 'No figure before a full day is measured' : 'Too little measured for a figure'}</small>` : `${up}<small>% up</small>`}</p><p>${cover(sum)} of the time measured<br>${sum.failed} of ${sum.checks} checks failed${sum.slow ? `, ${sum.slow} slow` : ''}</p></div>
<div class="strip">${ninety(mine, today, since)}<p class="ends"><span>90 days ago</span><span>today</span></p></div>
<details><summary>Answer times and every day<span>usually ${sec(day.ms)} today</span></summary>${hours(own, now, config.slowMs)}<div class="scroll"><table><thead><tr><th scope="col">Day (UTC)</th><th scope="col">Up</th><th scope="col">Measured</th><th scope="col">Failed</th><th scope="col">Usual answer</th><th scope="col">Slowest 5% from</th></tr></thead><tbody>${table}</tbody></table></div></details>
</article>`;
  };
  const name = (id) => { const s = config.services.find((x) => x.id === id); return s ? title(s) : id; };
  const faults = [...state.faults].reverse().map((f) => `<li><p class="when">${date(f.from)}, ${clock(f.from)} UTC</p><div><h3>${esc(name(f.service))}</h3><p>${esc(f.why)}, ${length(f, latest.at)}${f.to ? '' : ', and still'}.</p><p>${stories[f.id] ? `<a href="https://github.com/${repo}/blob/main/faults/${f.id}.md">${esc(stories[f.id])}</a>` : 'The story is not written yet.'}</p></div></li>`).join('');
  const typed = (t) => esc(t.replace(/'/g, '’'));
  const told = reports.map((r) => `<li><p class="when">${esc(r.when)}</p><div><h3>${esc(r.where)}</h3><p>${typed(r.what)}</p><p>${typed(r.long)} ${typed(r.changed)}</p><p><a href="${esc(r.link)}">The whole story</a></p></div></li>`).join('');

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark">
<title>Is it up? The public services of Savaş Tutumlu</title>
<meta name="description" content="${NUM[n] ?? n} addresses, checked from outside every five minutes since ${start}. Uptime, the time nobody measured, and every fault.">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect x='2' y='6' width='3' height='8' fill='%2386888D'/%3E%3Crect x='6.5' y='2' width='3' height='12' fill='%2386888D'/%3E%3Crect x='11' y='4' width='3' height='10' fill='%23F2421B'/%3E%3C/svg%3E">
<style>${CSS}</style></head>
<body data-at="${latest.at}" data-late="${LATE}" data-now="https://raw.githubusercontent.com/${repo}/${branch}/now.json">
<main>
<header class="top"><p class="who"><a href="https://savastutumlu.com">Savaş Tutumlu</a>, public services</p>
<h1 id="head">${head}</h1>
<p id="asof">Last looked at <time datetime="${latest.at}">${clock(now)} UTC, ${date(now)}</time>.</p>
<p id="late" hidden></p>
<p class="lead">Machines at GitHub, not mine, are asked to open these pages every five minutes. A page counts as up only if it comes with its content in it. For Sağlama that includes a company’s name and its figures.</p></header>
<section aria-label="Services"><ul class="key"><li><i class="k-up"></i>up</li><li><i class="k-down"></i>down</li><li><i class="k-none"></i>nobody measured</li><li class="from">figures since ${date(Math.max(since, Date.parse(today) - 89 * DAY))}</li></ul>
${config.services.map(row).join('\n')}</section>
<section><h2>Faults since ${start}</h2>${faults ? `<ol class="list">${faults}</ol>` : `<p>None so far. A fault is two failed checks in a row, and it appears here by itself.</p>`}</section>
<section><h2>Before ${start}</h2>
<p>The measuring began that day. There is no uptime figure for the time before it, and I won’t estimate one. Seven of the eight domains are less than a year old. The oldest, stratagem-systems.com, was registered in October 2025.</p>
<p>One thing I can read back: Vercel, the company that hosts seven of the eight, keeps its log for 36 days. From 18 November to 23 December 2026 those seven sites gave a server error 4 times. That is not an uptime figure. A visitor who never got through to Vercel isn’t in its log.</p></section>
<section><h2>Up, and right?</h2><p>A page can answer all day and show a wrong figure. No monitor sees that. Sağlama therefore keeps a <a href="https://www.saglama.com/en/method#duzeltme">public log of its own</a>: every correction, with the old figure beside the new one.</p>${told ? `<ol class="list">${told}</ol>` : ''}</section>
<section><h2>How I count</h2><ul class="rules">
<li>A check speaks for the time until the next one, and never for more than ten minutes. After that the time is «not measured». It is never counted as up.</li>
<li>GitHub sometimes starts a check late or drops it. Then the bar for that day stays partly empty.</li>
<li>There is no uptime figure before a full day is measured, and none while less than half the time is.</li>
<li>Figures are rounded down. 100% means no check failed.</li>
<li>An answer that takes longer than ten seconds counts as down. Over three seconds is «slow», and it counts as up.</li>
<li>Nobody sees the second a page breaks, so a fault has a shortest and a longest length.</li></ul>
<p><a href="https://github.com/${repo}/tree/${branch}/checks">Every single check</a>, as plain text. <a href="https://github.com/${repo}">The code</a>, with its tests. Something is down and I don’t say so? <a href="mailto:savas@savastutumlu.com">savas@savastutumlu.com</a></p></section>
</main><div id="tip" role="status" hidden></div>
<script>${JS}</script></body></html>`;
}

const CSS = `
:root{color-scheme:light;--paper:#fff;--ink:#17181a;--soft:#5b5d62;--line:#d9d9de;--bar:#3c3f45;--down:#d93a14;--none:#b9bac1}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--paper:#141517;--ink:#f0f0ee;--soft:#a3a5ab;--line:#33353a;--bar:#c6c8cc;--down:#ff6a42;--none:#5a5d64}}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:17px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;-webkit-text-size-adjust:100%}
main{max-width:820px;margin:0 auto;padding:40px 20px 72px}a{color:inherit;text-decoration-color:var(--none);text-underline-offset:3px}a:hover{text-decoration-color:currentColor}a:focus-visible,summary:focus-visible{outline:2px solid var(--down);outline-offset:3px}
h1{font-size:clamp(40px,9vw,76px);line-height:1.02;letter-spacing:-.035em;margin:20px 0 14px;font-weight:650;text-wrap:balance}h2{font-size:28px;letter-spacing:-.02em;line-height:1.15;margin:0 0 14px}h3{font-size:17px;margin:0;font-weight:600}p{margin:0 0 12px;max-width:62ch}
.who,#asof{color:var(--soft);margin:0}.lead{margin-top:22px;font-size:19px}#late{border-left:4px solid var(--down);padding:4px 0 4px 14px;margin:18px 0;font-weight:600}
section{margin-top:64px}.key{display:flex;gap:20px;list-style:none;margin:0 0 6px;padding:0;color:var(--soft);font-size:14px}.key i{display:inline-block;width:8px;height:14px;margin-right:7px;vertical-align:-2px}.from{margin-left:auto}.k-up{background:var(--bar)}.k-down{background:var(--down)}.k-none{border:1px solid var(--none)}
article{border-top:1px solid var(--line);padding:20px 0 14px;display:grid;grid-template-columns:230px minmax(0,1fr);gap:10px 28px}article header{grid-column:1/-1;display:flex;justify-content:space-between;gap:4px 20px;flex-wrap:wrap}
.now{margin:0;color:var(--soft)}.now b{color:var(--ink);font-weight:600}.now i{display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--bar);margin-right:8px}.is-down .now i{background:var(--down);border-radius:0;transform:rotate(45deg)}.stale .now b::before{content:"then: ";font-weight:400}.is-void .now i,.stale .now i{background:none;border:2px solid var(--none);border-radius:50%;transform:none}
.figure p{margin:0;font-size:14px;line-height:1.45;color:var(--soft)}.figure .big{font-size:34px;line-height:1.1;letter-spacing:-.03em;color:var(--ink);font-weight:600;margin-bottom:4px;font-variant-numeric:tabular-nums}.big small{font-size:16px;letter-spacing:0;font-weight:500}.big .none-yet{display:block;line-height:1.3;margin:4px 0 6px}
svg{display:block;width:100%;overflow:visible}.ninety{height:42px}.hours{height:60px}.up{fill:var(--bar)}.down{fill:var(--down)}.none{fill:none;stroke:var(--none);vector-effect:non-scaling-stroke}.hit{fill:transparent}g:hover .up{fill:var(--ink)}.base{stroke:var(--line);vector-effect:non-scaling-stroke}.hours path{fill:none;stroke:var(--bar);stroke-width:2;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}
.ends,figcaption{display:flex;justify-content:space-between;gap:12px;color:var(--soft);font-size:13px;margin:6px 0 0;max-width:none}figure{margin:14px 0 18px}
details{grid-column:1/-1;min-width:0;font-size:15px}summary{cursor:pointer;color:var(--soft);padding:6px 0}summary span{float:right}.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;font-size:14px}th,td{text-align:right;padding:7px 0 7px 16px;border-top:1px solid var(--line);font-weight:400;white-space:nowrap}thead th{color:var(--soft);border:0}th:first-child{text-align:left;padding-left:0}
.list,.rules{margin:18px 0 0;padding:0;list-style:none}.list li{border-top:1px solid var(--line);padding:18px 0 8px;display:grid;grid-template-columns:230px 1fr;gap:4px 28px}.when{color:var(--soft);font-size:15px}.list h3{margin-bottom:4px}.list p{margin-bottom:6px}.rules li{border-top:1px solid var(--line);padding:12px 0}.rules{margin-bottom:26px}
#tip{position:fixed;z-index:9;background:var(--ink);color:var(--paper);font-size:13px;line-height:1.35;padding:7px 10px;max-width:250px;pointer-events:none}
@media(max-width:640px){main{padding:26px 16px 56px}article,.list li{grid-template-columns:minmax(0,1fr)}.key{flex-wrap:wrap;gap:4px 18px}section{margin-top:52px}.lead{font-size:17px}summary span{float:none;display:block}.now{width:100%}}
`;

const JS = `
(()=>{const b=document.body,$=i=>document.getElementById(i),says={up:'up',slow:'up, but slow',down:'failed the last check',void:'not measured just now'};
let at=Date.parse(b.dataset.at);const clock=t=>new Date(t).toISOString().slice(11,16);
function age(){const m=Math.floor((Date.now()-at)/60000),late=m>+b.dataset.late;b.classList.toggle('stale',late);$('late').hidden=!late;
if(late){$('head').textContent='I can’t say right now.';$('late').textContent='The checks themselves are late. The last one was '+(m<120?m+' minutes':Math.floor(m/60)+' hours')+' ago. What you see below was true then.'}}
async function fresh(){try{const r=await fetch(b.dataset.now,{cache:'no-store'});if(!r.ok)throw 0;const n=await r.json(),t=Date.parse(n.at);if(t>at){at=t;
let bad=0,blind=0;for(const x of n.results){const a=document.querySelector('[data-id="'+x.id+'"]');if(x.word==='down')bad++;if(x.word==='void')blind++;if(!a)continue;const f=n.faults.find(q=>q.service===x.id);
a.className=f||x.word==='down'?'is-down':x.word==='void'?'is-void':'is-up';a.querySelector('.now b').textContent=f?'down since '+clock(f.from):says[x.word];const w=a.querySelector('.now span');if(w)w.textContent=x.why;}
const k=n.results.length;const one=n.results.find(x=>x.word==='down');$('head').textContent=bad===1?document.querySelector('[data-id="'+one.id+'"] h3').textContent+' isn’t answering properly.':bad?bad+' of '+k+' aren’t answering properly.':blind?(k-blind)+' of '+k+' are up. '+blind+' couldn’t be measured.':'All '+(['ten','eleven','twelve'][k-10]||k)+' are up.';
$('asof').textContent='Last looked at '+clock(t)+' UTC, '+new Date(t).toLocaleDateString('en-GB',{day:'numeric',month:'long',timeZone:'UTC'})+'.';}}catch{}age()}
fresh();setInterval(fresh,150000);
const tip=$('tip');addEventListener('pointerover',e=>{const g=e.target.closest&&e.target.closest('[data-t]');tip.hidden=!g;if(!g)return;tip.textContent=g.dataset.t;const r=g.getBoundingClientRect();tip.style.left=Math.max(8,Math.min(innerWidth-tip.offsetWidth-8,r.left-tip.offsetWidth/2))+'px';tip.style.top=(r.top-tip.offsetHeight-8)+'px'})})()
`;

if (import.meta.main) {
  const { values: o } = parseArgs({ options: { data: { type: 'string', default: 'record' }, out: { type: 'string', default: 'site' }, repo: { type: 'string', default: process.env.GITHUB_REPOSITORY ?? 'savastutumlu95/status' } } });
  const here = import.meta.dirname, json = (f) => JSON.parse(readFileSync(f, 'utf8'));
  const now = json(join(o.data, 'now.json')), day = now.today.day;
  const stories = Object.fromEntries(readdirSync(join(here, 'faults')).filter((f) => /^\d.*\.md$/.test(f)).map((f) => [f.slice(0, -3), readFileSync(join(here, 'faults', f), 'utf8').split('\n')[0].replace(/^#\s*/, '')]));
  mkdirSync(o.out, { recursive: true });
  writeFileSync(join(o.out, 'index.html'), render({
    config: json(join(here, 'services.json')), now, days: existsSync(join(o.data, 'days.json')) ? json(join(o.data, 'days.json')) : {}, state: json(join(o.data, 'state.json')),
    reports: json(join(here, 'reports.json')), stories, looks: [...readDay(o.data, dayOf(Date.parse(day) - DAY)), ...readDay(o.data, day)], repo: o.repo,
  }));
}
