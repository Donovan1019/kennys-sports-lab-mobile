/* Shared fight identity, start time and snapshot rules. No inferred start for a date-only card. */
(function (root) {
  'use strict';
  const day = time => new Intl.DateTimeFormat('en-CA', {
    timeZone:'America/New_York', year:'numeric', month:'2-digit', day:'2-digit'
  }).format(new Date(time));
  const stamp = value => typeof value === 'string' && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : NaN;
  const fresh = (value, now=Date.now(), minutes=1440) => {
    const age = now-stamp(value);
    return age >= 0 && age <= minutes*60000;
  };
  const norm = s => String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
  function upcoming(f, now=Date.now()) {
    return !!(f?.id && norm(f.red) && norm(f.blue) && norm(f.red)!==norm(f.blue) &&
      stamp(f.start_time)>now && !f.completed && !f.winner &&
      [f.status,f.state].every(s=>!s || /^(?:STATUS_)?(?:SCHEDULED|PRE|UPCOMING|NOT_STARTED)$/i.test(s)));
  }
  function same(f,p) {
    return !!(p && f && String(f.id)===String(p.fight_id) && norm(f.red)===norm(p.red) &&
      norm(f.blue)===norm(p.blue) && (!p.start_time || stamp(f.start_time)===stamp(p.start_time)));
  }
  function provider(d) {
    return d?.sport==='mma_mixed_martial_arts' && d.status==='ok' &&
      ['the-odds-api-v4','sportsgameodds-v2'].includes(d.source) && Array.isArray(d.odds);
  }
  function matches(f,q,now=Date.now()) {
    if(!upcoming(f,now) || !q?.event_id || !(stamp(q.commence_time)>now) ||
       Math.abs(stamp(f.start_time)-stamp(q.commence_time))>90*60000) return false;
    const names=String(q.event||'').split(/\s+(?:@|vs?\.?)\s+/i).map(norm);
    return names.length===2 && names.includes(norm(f.red)) && names.includes(norm(f.blue)) &&
      (q.market!=='h2h' || names.includes(norm(q.selection)));
  }
  function pflBouts(snapshot,now=Date.now()) {
    const rows=[], seen=new Set(), duplicates=new Set(), today=day(now);
    for(const e of snapshot?.events||[]) {
      if(!e?.id || !['scheduled','live','in_progress'].includes(e.status)) continue;
      const date=Number.isFinite(stamp(e.date))?day(stamp(e.date)):e.date;
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||
          new Date(date).toISOString().slice(0,10)!==date||date<today) continue;
      for(const b of e.bouts||[]) {
        if(!b?.id || b.status!=='scheduled' || b.winnerFighterSlug || b.method || b.resultRound || b.resultTime ||
          (b.eventId && String(b.eventId)!==String(e.id)) || b.fighters?.length!==2 ||
          !b.fighters.every(f=>f?.name && f.slug) || b.fighters[0].slug===b.fighters[1].slug) continue;
        if(seen.has(b.id)) duplicates.add(b.id);
        seen.add(b.id);
        if(b.startTime && !(stamp(b.startTime)>now)) continue;
        const starts = stamp(b.startTime || e.startTime || e.date);
        const alt=root.KSLCombatDisplay?.lookup({...b,date},now);
        const pre = !alt?.dataset.conflict && (!alt||stamp(alt.dataset.start)>now) && e.status==='scheduled' && fresh(snapshot.retrievedAt,now) &&
          (Number.isFinite(starts)?starts>now:date>today);
        rows.push({...b,eventId:e.id,eventName:e.name,date,pre});
      }
    }
    return rows.filter(b=>!duplicates.has(b.id));
  }
  function pflProjection(b,p,history) {
    const probs=[p?.probabilityA,p?.probabilityB];
    return !!(b.pre && p?.available===true && history?.featureReady===true &&
      [p,history].every(x=>x.boutId===b.id && x.eventId===b.eventId && x.fighters?.length===2) &&
      b.fighters.every((f,i)=>f.slug===p.fighters[i] && f.slug===history.fighters[i]?.slug &&
        history.fighters[i].verifiedFights>=3) &&
      probs.every(x=>Number.isFinite(x)&&x>=0&&x<=1) && Math.abs(probs[0]+probs[1]-1)<1e-6 &&
      p.monteCarlo?.simulationVerified===true && Number.isInteger(p.monteCarlo.iterations) &&
      p.monteCarlo.iterations>=50000);
  }
  root.KSLCombat=Object.freeze({stamp,day,fresh,upcoming,same,provider,matches,pflBouts,pflProjection});
})(globalThis);
