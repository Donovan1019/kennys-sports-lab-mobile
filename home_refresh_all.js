/* Homepage one-click refresh: inspect every sport feed, bypass browser cache, and report source freshness.
   GitHub Pages cannot dispatch authenticated GitHub Actions; never claim upstream ingestion ran. */
(()=>{'use strict';
const root=document.getElementById('ksl-refresh-all');if(!root)return;
const feeds=[
 ['NFL','feed/americanfootball_nfl.json'],['NBA','feed/basketball_nba.json'],
 ['NHL','feed/icehockey_nhl.json'],['NCAAB','data/ncaab_odds.json'],
 ['WNBA',null],['UFC','feed/ufc_research.json'],
 ['PFL','data/pfl/events.json'],['PrizePicks',null]
];
const heading=document.createElement('h2');heading.textContent='Published sports feeds';
const note=document.createElement('p');note.textContent='Checks newly published feed files across sports. This does not start server-side data collection.';
const button=document.createElement('button');button.type='button';button.textContent='↻ Check Published Sports Feeds';button.style.cssText='background:#baff55;color:#090909;border:1px solid #baff55;font-weight:800;padding:12px 16px;border-radius:10px;min-height:44px';
const status=document.createElement('p');status.setAttribute('role','status');status.textContent='Ready to check source freshness.';
const results=document.createElement('div');results.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px';
root.append(heading,button,status);
const toggle=document.createElement('button');toggle.type='button';toggle.textContent='Show sport details';toggle.setAttribute('aria-expanded','false');toggle.style.cssText='display:block;margin-top:8px;background:transparent;border:0;color:#baff55;text-decoration:underline;padding:4px';results.hidden=true;results.style.display='none';note.hidden=true;toggle.addEventListener('click',()=>{const expanded=results.hidden;results.hidden=!expanded;results.style.display=expanded?'grid':'none';note.hidden=!expanded;toggle.textContent=expanded?'Hide sport details':'Show sport details';toggle.setAttribute('aria-expanded',String(expanded))});root.append(toggle,note,results);
function timestamp(data){for(const key of ['fetched_at','retrievedAt','generated_at','updated_at','checked_at','as_of','timestamp']){const value=data?.[key];if(typeof value==='string'&&Number.isFinite(Date.parse(value)))return Date.parse(value)}return null}
async function check(name,path){const card=document.createElement('div');card.style.cssText='background:#18191b;border:1px solid #303234;border-radius:9px;padding:10px';const title=document.createElement('strong');title.textContent=name;const detail=document.createElement('p');detail.style.cssText='margin:6px 0 0;font-size:12px';card.append(title,detail);results.append(card);
try{if(!path){detail.textContent='No verified shared feed path configured';detail.style.color='#e6b34a';return 'unknown'}const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),10000);let response;try{response=await fetch('./'+path+'?refresh='+Date.now(),{cache:'no-store',signal:controller.signal})}finally{clearTimeout(timeout)}if(!response.ok)throw Error('HTTP '+response.status);const data=await response.json();if(name==='UFC'||name==='PFL'){
 const age=(Date.now()-timestamp(data))/60000;
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const count=name==='UFC'?data.fights.filter(f=>f.id&&f.red&&f.blue&&Date.parse(f.start_time)>Date.now()).length:
   data.events.filter(e=>['scheduled','in_progress','live'].includes(e.status)&&e.date>=today).flatMap(e=>e.bouts||[]).filter(b=>b.status==='scheduled'&&!b.method&&!b.winnerFighterSlug).length;
 const recent=timestamp(data)&&age>=0&&age<=1440;
 detail.textContent=count+' listed fights · '+(recent?'schedule updated '+Math.round(age)+' min ago':'schedule stale or unverified')+' · prices checked separately';
 detail.style.color=recent&&count?'#baff55':'#e6b34a';
 return recent&&count?'fresh':'stale';
}
const isNcaab=name==='NCAAB';const rows=isNcaab?data?.events:data?.odds;if((isNcaab?data?.sport!=='basketball_ncaab':data?.status!=='ok')||!Array.isArray(rows)||rows.length===0){detail.textContent='Not usable · feed status or odds rows invalid';detail.style.color='#f08080';return 'missing'}const time=timestamp(data);if(!time){detail.textContent='Published file found · timestamp unverified';detail.style.color='#e6b34a';return 'unknown'}const hours=(Date.now()-time)/3600000;const future=rows.some(row=>{const kickoff=Date.parse(row.commence_time||'');return Number.isFinite(kickoff)&&kickoff>Date.now()&&(isNcaab?Array.isArray(row.bookmakers)&&row.bookmakers.some(b=>Array.isArray(b.markets)&&b.markets.some(m=>m.key==='h2h'&&m.outcomes?.length>=2)):true)});if(!future){detail.textContent='No upcoming events · '+Math.max(0,Math.round(hours))+' h since fetch';detail.style.color='#e6b34a';return 'stale'}detail.textContent=hours<0?'Future timestamp — check source':hours<=6?'Fresh · '+Math.round(hours*60)+' min old'+(isNcaab?' · '+rows.length+' games · sportsbook snapshot':''):'Stale · '+Math.round(hours)+' h old';detail.style.color=hours>=0&&hours<=6?'#52d49a':'#e6b34a';return hours>=0&&hours<=6?'fresh':'stale'}catch(e){detail.textContent='Unavailable · '+e.message;detail.style.color='#f08080';return 'missing'}}
let busy=false;async function refreshPublishedFeeds(){if(busy)return;busy=true;button.disabled=true;results.replaceChildren();status.textContent='Checking published feeds across all sports…';const counts={fresh:0,stale:0,unknown:0,missing:0};try{const states=await Promise.all(feeds.map(([name,path])=>check(name,path)));for(const s of states)counts[s]++;status.textContent='Checked: '+counts.fresh+' fresh · '+counts.stale+' stale · '+counts.unknown+' not connected · '+counts.missing+' unavailable. Published-feed check only; upstream collection runs separately.';const existing=document.getElementById('ksl-refresh-home-boards');if(existing)existing.remove();const reload=document.createElement('button');reload.id='ksl-refresh-home-boards';reload.type='button';reload.textContent='Reload published boards';reload.style.cssText='margin-top:8px';reload.addEventListener('click',()=>location.replace('./index.html?updated='+Date.now()));root.append(reload)}finally{busy=false;button.disabled=false}}
button.addEventListener('click',refreshPublishedFeeds);
refreshPublishedFeeds();
// Opening GitHub is not a dispatch. Show only a new run confirmed by GitHub on return.
const start = document.getElementById('start-master');
const direct = document.getElementById('master-direct');
const progress = document.getElementById('master-progress');
if (start && direct && progress) {
  let openedAt = 0, timer, attempt = 0;
  function beginTracking() {
    clearTimeout(timer);
    openedAt = Date.now();
    attempt = 0;
    progress.textContent = 'On GitHub, tap Run workflow, keep main selected and confirm. If the button is missing, sign in here with an account that has write access.';
  }
  start.addEventListener('click', beginTracking);
  direct.addEventListener('click', beginTracking);
  async function checkRun() {
    clearTimeout(timer);
    if (!openedAt || document.hidden) return;
    const since = openedAt;
    const request = ++attempt;
    const link = document.createElement('a');
    link.href = direct.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    try {
      const response = await fetch('https://api.github.com/repos/Donovan1019/kennys-sports-lab-mobile/actions/workflows/master-sports-refresh.yml/runs?branch=main&event=workflow_dispatch&per_page=1', {cache:'no-store'});
      if (!response.ok) throw Error();
      const run = (await response.json()).workflow_runs?.[0];
      if (since !== openedAt || request !== attempt) return;
      if (!run || !(Date.parse(run.created_at) >= Math.floor(since / 1000) * 1000)) {
        link.textContent = 'No new run yet. Open the workflow after signing in ↗';
        if (request < 3) timer = setTimeout(checkRun, 15000);
      } else {
        link.href = new URL('../runs/' + run.id, direct.href).href;
        if (run.status === 'completed') {
          openedAt = 0;
          link.textContent = run.conclusion === 'success' ? 'Refresh finished · View run ↗' : 'Refresh ' + run.conclusion + ' · View details ↗';
          refreshPublishedFeeds();
        } else {
          link.textContent = 'Master refresh ' + (run.status === 'in_progress' ? 'running' : 'queued') + ' · View run ↗';
          timer = setTimeout(checkRun, 120000);
        }
      }
    } catch {
      if (since !== openedAt || request !== attempt) return;
      link.textContent = 'Check refresh status on GitHub ↗';
    }
    progress.replaceChildren(link);
    if (!openedAt) {
      const reload = document.createElement('a');
      reload.href = './index.html?updated=' + Date.now();
      reload.textContent = 'Reload boards';
      progress.append(' · ', reload);
    }
  }
  document.addEventListener('visibilitychange', checkRun);
}
})();