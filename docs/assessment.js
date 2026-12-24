import {isHint} from './policy.js';
export function metrics(runs) {
  const totals = {runs:runs.length,passed:0,events:0,matched:0,missed:0,extra:0,afterClose:0,errors:0,wrongLevel:0,
    byMode:{adaptive:{events:0,automatic:0,requested:0},request:{events:0,automatic:0,requested:0}}};
  for (const run of runs) {
    let ok = run.events.length > 0 && run.complete !== false;
    for (const event of run.events) {
      totals.events++;
      const a = event.actual, e = event.expected;
      if (!a) { totals.errors++; ok=false; continue; }
      const group=totals.byMode[run.mode];
      group.events++;
      if(a.decision==='repeat_hint')group.automatic++;
      if(a.decision==='requested_hint')group.requested++;
      if(e.level!==a.level)totals.wrongLevel++;
      if (e.decision === a.decision && e.level === a.level) totals.matched++;
      else ok=false;
      if (isHint(e.decision) && !isHint(a.decision)) totals.missed++;
      if (!isHint(e.decision) && isHint(a.decision)) totals.extra++;
      if (e.decision === 'closed' && isHint(a.decision)) totals.afterClose++;
    }
    if (ok) totals.passed++;
  }
  return totals;
}
