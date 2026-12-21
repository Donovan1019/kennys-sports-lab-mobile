/* NCAA provisional score projections from verified historical team efficiencies. */
(function(){
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const canonical=s=>norm(String(s||'').replace(/\bSt\.?\b/gi,'State').replace(/\bUConn\b/gi,'Connecticut'));
function project(home,away){
 const pace=(home.pace+away.pace)/2;
 const h=pace*(home.off+away.def)/200;
 const a=pace*(away.off+home.def)/200;
 return {home:h,away:a,total:h+a,margin:h-a};
}
function adjustedScore(raw,audit,season,date){
 const bias=audit?.bias;
 if(!Number.isInteger(audit?.season)||audit.season!==Number(season)||!audit.training||!audit.holdout||
    !audit.through||audit.through>=date||!Number.isFinite(bias?.total)||!Number.isFinite(bias?.margin))return null;
 const total=raw.total+bias.total,margin=raw.margin+bias.margin;
 return {total,margin,home:(total+margin)/2,away:(total-margin)/2};
}
function render(data,events,date,audit){
 const coverage=data?.coverage||{};
 if(!data?.research_only||!coverage.teams)return '<div class="panel">UNAVAILABLE — NCAA research team feed has not been generated yet.</div>';
 const age=Date.now()-Date.parse(data.source_fetched_at||'');
 if(!Number.isFinite(age)||age<0||age>72*3600000)return '<div class="panel">UNAVAILABLE — historical projection feed is older than 72 hours or has no valid timestamp.</div>';
 const teams=Object.values(coverage.teams);
 const progress=Object.values(coverage.team_progress||{});
 const summary='<div class="panel"><strong>'+esc(coverage.eligible_teams??teams.length)+' / '+esc(coverage.observed_teams??progress.length)+' teams eligible</strong><p>Minimum '+esc(coverage.minimum_games||5)+' completed current-season games per team. Data collection is automatic.</p></div>';
 const match=name=>{const hits=teams.filter(t=>canonical(t.team)===canonical(name));return hits.length===1?hits[0]:null};
 const day=events.filter(e=>{const d=new Date(e.commence_time);if(!Number.isFinite(d.getTime()))return false;const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(d).split('/');return p[2]+'-'+p[0]+'-'+p[1]===date});
 return '<h2>NCAA Score Projections · Research</h2>'+summary+'<div class="panel"><strong>RESEARCH · PASS FOR BETTING</strong><p>Team identities must match exactly. Five completed games per team required. When the season matches the audit, the model corrects total and designated-home margin using earlier-season errors. Neutral-site status was unavailable in that fit.</p></div>'+(day.length?day.map(e=>{
 const home=match(e.home_team),away=match(e.away_team);
 if(!home||!away){const progressFor=name=>{const hits=progress.filter(t=>canonical(t.team)===canonical(name));return hits.length===1?esc(hits[0].games)+'/'+esc(coverage.minimum_games||5)+' completed games':'identity/history unavailable'};return '<article class="game"><strong>'+esc(e.away_team)+' @ '+esc(e.home_team)+'</strong><div class="meta">UNAVAILABLE — '+esc(e.away_team)+': '+progressFor(e.away_team)+' · '+esc(e.home_team)+': '+progressFor(e.home_team)+'</div></article>';}
 if(!home.last_game||!away.last_game||home.last_game>=date||away.last_game>=date)return '<article class="game">'+esc(e.away_team)+' @ '+esc(e.home_team)+' · Pregame team history unavailable for this date.</article>';
 const raw=project(home,away);
 const adjusted=adjustedScore(raw,audit,coverage.season,date);
 const p=adjusted||raw;
 return '<article class="game"><strong>'+esc(e.away_team)+' @ '+esc(e.home_team)+'</strong><div class="grid"><div class="stat"><small>'+esc(e.away_team)+'</small><strong>'+p.away.toFixed(1)+'</strong></div><div class="stat"><small>'+esc(e.home_team)+'</small><strong>'+p.home.toFixed(1)+'</strong></div><div class="stat"><small>Projected total</small><strong>'+p.total.toFixed(1)+'</strong></div><div class="stat"><small>Home margin</small><strong>'+p.margin.toFixed(1)+'</strong></div></div><div class="meta">'+(adjusted?'Adjusted research projection · raw total '+raw.total.toFixed(1)+' / home margin '+raw.margin.toFixed(1):'Raw research projection')+' · '+home.games+' home-team games · '+away.games+' away-team games · no probability or EV</div></article>';
 }).join(''):'<div class="panel">No sportsbook schedule available for the selected date.</div>');
}
window.NCAABProjections={render,project,adjustedScore};
})();
