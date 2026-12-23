# Is it up?

Eleven public addresses of mine, opened from GitHub's machines every five minutes. Every result stays in this repository, the bad ones too.

**[The page](https://savastutumlu95.github.io/status/)** · [One line a day](DAYS.md) · [Every single check](https://github.com/savastutumlu95/status/tree/record/checks) · [Faults](https://github.com/savastutumlu95/status/issues?q=label%3Afault)

Measured since 23 December 2026. There is no uptime figure for the time before it, and I won't estimate one.

## What counts as up

The right page has to come, within ten seconds, with its content in it. For Sağlama that means a company's name, three ratios in percent and an amount in lira. A page that says «200 OK» and shows nothing is down.

One address is the server behind the contact form, because a site can look fine while its form is dead.

## Time nobody measured

This is where uptime figures usually get too good. A check that never ran can't find a fault, so the gap is quietly counted as up.

Here a check speaks for the time until the next one, and never for more than ten minutes. After that the time is «not measured», and the page shows how much of it there is. There is no uptime figure before a full day is measured, and none while less than half the time is. Figures are rounded down.

I had a reason to look closely. On 23 December 2026 I read the run times of twelve public status pages that ask GitHub's own clock for a check every five minutes. Eleven of them got one about every seven and a half hours. So an outside clock starts the rounds here, and GitHub's is the spare one. If both stop, the page says «I can't say right now».

## When something falls over

Two failed checks in a row open an issue, and I get one mail. Two good ones close it, and I get the second. A single failed check sends nothing, but it is in the figures. Then I [tell it in ten lines](faults/TEMPLATE.md).

## Run it yourself

Node 24, no packages.

```
node --test                      # breaks pages on purpose and looks at what is counted
node run.mjs --data record       # one round
node page.mjs --data record      # the page, in site/
node run.mjs --data record --rebuild   # count every day again from the text files
```

`services.json` holds the addresses. Coding agents typed most of this. How it counts was my decision, and I answer for it.

Savaş Tutumlu · [savastutumlu.com](https://savastutumlu.com)
