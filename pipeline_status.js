/* Top-of-home GitHub Actions status; read-only, no Actions jobs or paid API calls. */
(()=>{'use strict';
const repo='Donovan1019/kennys-sports-lab-mobile';
const workflows=[
  {id:'refresh-odds.yml',label:'Sportsbook Odds Refresh',schedule:'Four sports · scheduled daily; manual refresh supported'},
  {id:'publish-market-edges.yml',label:'Top 10 Scanner Publisher',schedule:'Every 15 minutes and after successful odds refresh'},
  {id:'grade-nba-nhl-forecasts.yml',label:'NBA · NHL · NFL Daily',schedule:'7:23 AM / 5:17 PM EDT · 6:23 AM / 4:17 PM EST'},
  {id:'weekly-three-sport-research.yml',label:'Historical Research',schedule:'Sunday · 6:40 AM EDT / 5:40 AM EST'}
];
function mount(){
  const main=document.querySelector('main');if(!main||document.getElementById('ksl-pipeline-status'))return;
  const section=document.createElement('section');section.id='ksl-pipeline-status';
  section.setAttribute('aria-label','Pipeline status');
  section.innerHTML='<div class="ksl-status-head"><h2>⚙ Pipeline Status</h2><button type="button" id="ksl-status-refresh">↻ Check status</button></div><p class="ksl-status-sub">GitHub Actions runs · sportsbook refresh, scanner publisher and model grading</p><div id="ksl-status-list" aria-live="polite">Loading workflow status…</div><p class="ksl-status-foot">GitHub schedules may start late. Manual runs are labeled; an older successful run does not prove today’s scheduled run completed.</p>';
  main.append(section);
  // Keep pipeline status directly after the homepage-first market scanner.
  const prioritize=()=>{if(section.parentElement===main&&section!==main.lastElementChild)main.append(section);const selected=document.getElementById('ksl-sport-select');section.hidden=!!selected&&selected.value!=='Home'};
  new MutationObserver(prioritize).observe(main,{childList:true});
  prioritize();
  const list=section.querySelector('#ksl-status-list');
  const refresh=section.querySelector('#ksl-status-refresh');
  const fmt=iso=>iso?new Date(iso).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}):'—';
  async function load(){
    refresh.disabled=true;list.textContent='Checking GitHub Actions…';
    const counts={success:0,failed:0,pending:0,unavailable:0};const cards=await Promise.all(workflows.map(async w=>{
      const card=document.createElement('div');card.className='ksl-status-card';
      const heading=document.createElement('strong');heading.textContent=w.label;card.append(heading);
      const schedule=document.createElement('small');schedule.textContent=w.schedule;card.append(schedule);
      try{
        const url='https://api.github.com/repos/'+repo+'/actions/workflows/'+w.id+'/runs?per_page=15';
        const response=await fetch(url,{headers:{Accept:'application/vnd.github+json'},cache:'no-store'});
        if(!response.ok)throw Error('GitHub status unavailable ('+response.status+')');
        const data=await response.json();const runs=Array.isArray(data.workflow_runs)?data.workflow_runs:[];
        const latest=runs[0],scheduled=runs.find(r=>r.event==='schedule');
        counts[!latest?'unavailable':latest.status!=='completed'?'pending':latest.conclusion==='success'?'success':latest.conclusion==='failure'?'failed':'unavailable']++;const state=document.createElement('p');
        const status=r=>r.status!=='completed'?'IN PROGRESS':r.conclusion==='success'?'SUCCESS':r.conclusion==='failure'?'FAILED':String(r.conclusion||'UNKNOWN').toUpperCase();
        state.className='ksl-run-state '+(latest?.conclusion==='success'?'ksl-run-ok':latest?.conclusion==='failure'?'ksl-run-fail':'');
        state.textContent=latest?status(latest)+' · '+fmt(latest.updated_at||latest.created_at):'NO RUNS FOUND';
        card.append(state);
        const meta=document.createElement('p');meta.className='ksl-status-meta';
        meta.textContent=latest?'Latest: '+(latest.event==='schedule'?'scheduled':latest.event==='workflow_dispatch'?'manual':latest.event)+' · '+fmt(latest.created_at):'Waiting for first run';
        card.append(meta);
        const sched=document.createElement('p');sched.className='ksl-status-meta';
        sched.textContent='Last scheduled: '+(scheduled?status(scheduled)+' · '+fmt(scheduled.created_at):'not yet observed');
        card.append(sched);
        if(w.id==='grade-nba-nhl-forecasts.yml'){
          const localParts=iso=>{const d=new Date(iso);const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(d);return Object.fromEntries(parts.map(p=>[p.type,p.value]))};
          const dateKey=p=>p.year+'-'+p.month+'-'+p.day;
          const today=dateKey(localParts(new Date().toISOString()));
          const todaysScheduled=runs.filter(r=>r.event==='schedule'&&dateKey(localParts(r.created_at))===today);
          for(const name of ['Morning','Afternoon']){
            const slot=todaysScheduled.find(r=>{const h=Number(localParts(r.created_at).hour);return name==='Morning'?h<12:h>=12});
            const line=document.createElement('p');line.className='ksl-status-slot';
            const label=document.createElement('strong');label.textContent=name+': ';
            const value=document.createElement('span');value.textContent=slot?status(slot)+' · '+fmt(slot.updated_at||slot.created_at):'NOT OBSERVED';
            value.className=slot?.conclusion==='success'?'ksl-run-ok':slot?.conclusion==='failure'?'ksl-run-fail':'ksl-run-pending';
            line.append(label,value);
            if(slot?.html_url){const a=document.createElement('a');a.href=slot.html_url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=' logs ↗';line.append(a)}
            card.append(line);
          }
          const caveat=document.createElement('small');caveat.textContent='Today’s scheduled runs only. A missing run may be delayed; manual runs do not count.';card.append(caveat);
        }
        const link=document.createElement('a');link.href=latest?.html_url||'https://github.com/'+repo+'/actions/workflows/'+w.id;link.target='_blank';link.rel='noopener noreferrer';link.textContent='View GitHub logs ↗';card.append(link);
      }catch(err){counts.unavailable++;const warning=document.createElement('p');warning.className='ksl-run-state';warning.textContent='STATUS UNAVAILABLE — '+err.message;card.append(warning);
        const link=document.createElement('a');link.href='https://github.com/'+repo+'/actions/workflows/'+w.id;link.textContent='Open workflow ↗';card.append(link)}
      return card;
    }));
    const summary=document.createElement('div');summary.className='ksl-health-summary';for(const [key,label] of [['success','Successful'],['failed','Failed'],['pending','In progress'],['unavailable','Other / unavailable']]){const item=document.createElement('div');item.dataset.state=key;const number=document.createElement('strong');number.textContent=String(counts[key]);const name=document.createElement('small');name.textContent=label;item.append(number,name);summary.append(item)}const note=document.createElement('p');note.className='ksl-health-note';note.textContent='Latest workflow runs only · checked '+fmt(new Date().toISOString())+' · success does not verify feed freshness or completeness.';list.replaceChildren(summary,note,...cards);refresh.disabled=false;
  }
  refresh.addEventListener('click',load);load();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
