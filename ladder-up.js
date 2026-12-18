(()=>{
  'use strict';
  const $=id=>document.getElementById(id),buttons=[...document.querySelectorAll('[data-goal]')];
  const books={draftkings:'DraftKings',fanduel:'FanDuel',betmgm:'BetMGM',onyx:'Onyx'};
  const pct=v=>(100*v).toFixed(1)+'%', signed=n=>(n>0?'+':'')+n;
  const time=t=>new Date(t).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:'America/New_York'})+' ET';
  const money=n=>n.toLocaleString('en-US',{style:'currency',currency:'USD'});
  const node=(tag,value,cls)=>{
    const n=document.createElement(tag);if(cls)n.className=cls;
    if(value!=null)n.textContent=value;
    return n;
  };
  function group(cls,...items){const box=node('div',null,cls);box.append(...items);return box}
  function stat(label,value){return group('',node('span',label),node('b',value))}
  let data,goal=100,timer;
  function leg(r,i,archive){
    const section=node('div',null,'leg');
    section.append(node('div',r.league+'  /  '+time(r.start)+'  /  '+books[r.book],'mini'),
      group('line',node('h3',r.player),node('span',signed(r.price),'price')),
      node('div',r.side+' '+r.line+' '+r.market,'bet'),node('small',r.event),
      node('p',r.hits+'/'+r.n+' hits · '+r.last+'/5 recent · '+r.projection.toFixed(1)+' average','lime'),
      node('small',r.available+' · Price observed '+time(r.observed)));
    if(r.official&&/^https:\/\/ak-static\.cms\.nba\.com\/referee\/injury\/Injury-Report_[0-9_APM-]+\.pdf$/.test(r.official)){
      const report=node('a','NBA report · '+time(r.officialAt)+' ↗');
      report.href=r.official;report.rel='noopener';report.target='_blank';section.append(report);
    }
    section.append(node('small',r.screenAt?'ESPN team list checked '+time(r.screenAt)+' · No matching flag.':'ESPN team list unavailable.'));
    const d=node('details');
    d.append(node('summary','Leg '+(i+1)+' evidence'),
      node('p','Estimated '+pct(r.p)+' · Break-even '+pct(r.cost)+' · No-vig market '+pct(r.marketP)),
      node('p','Estimated single-leg EV '+pct(r.p*Ladder.decimal(r.price)-1)+' · With a 3-point drop '+pct((r.p-.03)*Ladder.decimal(r.price)-1)),
      node('small','Latest results first · Green means hit through '+r.latest));
    const strip=node('div',null,'form');
    for(const v of r.values)strip.append(node('span',v,(r.side==='Over'?v>r.line:v<r.line)?'hit':''));
    d.append(strip,node('p',r.role?r.role.unit+' per game · Last five '+r.role.last.toFixed(1)+' vs '+r.role.prior.toFixed(1)+' before that.':'Workload data unavailable.'),
      node('p',r.vs?'Against '+r.opponent+' · '+r.vs.hits+'/'+r.vs.n+' hits in the sample.':'No verified head-to-head sample in these games.'),
      node('p',r.allowed?r.opponent+' allowed '+r.allowed.avg.toFixed(1)+' '+(r.league==='NHL'?'goals':'points')+' per game over '+r.allowed.n+' games.':'Opponent scoring history unavailable.'),
      node('small',r.source+' · '+r.provider));
    if(!archive){
      const a=node('a','Open matchup ↗');
      a.href='./matchup.html?'+new URLSearchParams({sport:r.sport,event:r.game,start:new Date(r.start).toISOString()});
      d.append(a);
    }
    section.append(d);return section;
  }
  function show(t,archive=false){
    const article=node('article'),head=node('div',null,'overview');
    const stake=Math.max(0,Number($('stake').value)||0);
    const factor=t.legs.reduce((v,r)=>v*Ladder.decimal(r.price),1);
    head.append(node('div',archive?'EXPIRED · SNAPSHOT ONLY':'UNVERIFIED · RESEARCH ONLY','warn'),
      group('line',node('div','+'+t.odds,'big lime'),node('b',books[t.book]+' · '+t.legs.length+' props')),
      node('small','Calculated price · Combined offer unverified'),
      group('stats',stat('Model estimate',pct(t.p)),stat('Fair odds',signed(t.fair)),stat('Est. EV',pct(t.ev))),
      node('p','20,000 trials · '+pct(t.sim)+' simulated hits · '+pct(t.stress)+' stressed','meta'));
    if(!archive)head.append(node('p',money(stake*factor)+' return · '+money(stake*(factor-1))+' profit if all hit','bet'));
    if(!archive){
      const check=node('details',null,'compare');
      check.append(node('summary','Compare exact lines · '+t.comparison.length+(t.comparison.length===1?' book':' books')));
      for(const c of t.comparison){
        check.append(group('row',node('b',books[c.book]),node('strong',signed(c.odds),'price')),
          node('small',c.prices.map(signed).join('  /  ')+' · Expires '+time(c.until)));
      }
      check.append(node('p','Minimum combined price '+signed(t.minimum)+' · Stressed EV '+pct(t.lowerEV)),
        node('small','This threshold meets the target and covers break-even after lowering each estimate by 3 percentage points. Only exact qualifying lines at a single book are included.'));
      head.append(check);
      if(t.lowerEV<0)head.append(node('p','Below stressed break-even at this price.','warn'));
    }
    head.append(node('small','Assumes independent games. Active lineups and book acceptance remain unverified.'));
    article.append(head,...t.legs.map((r,i)=>leg(r,i,archive)));return article;
  }
  function render(auto=false){
    clearTimeout(timer);
    const now=Date.now(),book=$('book').value,size=Number($('size').value);
    $('date').textContent=new Date(now).toLocaleDateString('en-US',{timeZone:'America/New_York',weekday:'long',month:'short',day:'numeric'})+' ET';
    const stamp=Date.parse(data?.generated),valid=data?.schema===1&&data.date===Ladder.day(now)&&stamp<=now&&Array.isArray(data.legs);
    const results=Ladder.rank(valid?data:null,now,book,size);
    if(auto)goal=results.find(x=>x.legs)?.target||100;
    buttons.forEach((b,i)=>{
      const t=results[i];b.setAttribute('aria-pressed',String(t.target===goal));
      b.querySelector('small').textContent=t.legs?'+'+t.odds+' · '+t.legs.length+' legs':'Pass';
    });
    $('archive').hidden=true;$('past').replaceChildren();$('coverage').replaceChildren();
    const ticket=results.find(t=>t.target===goal);
    $('update').textContent=valid?'Published '+time(stamp)+' · '+results.filter(t=>t.legs).length+' of 3 targets matched':'UNAVAILABLE · Waiting for today’s published prop research.';
    if(valid){
      if(data.legs.length&&data.legs.every(r=>r.until<=now)){
        $('update').textContent='Prices expired · Last research '+time(stamp)+' · Waiting for a fresh market batch.';
      }
      for(const row of data.coverage){
        const info=node('div');
        info.append(node('small',row.count+' quotes · '+row.qualified+' qualified · '+row.reason));
        if(row.officialAt)info.append(node('small','Official NBA report · '+time(row.officialAt)));
        if(row.count)info.append(node('small',(row.screenAt?'ESPN checked '+time(row.screenAt):'ESPN screen unavailable')+
          ' · '+(row.excluded||0)+' players excluded on status'));
        $('coverage').append(group('row',node('b',row.league),info));
      }
      $('coverage').prepend(node('p','Counts at publication · '+time(stamp)));
    }
    if(ticket.legs)$('ticket').replaceChildren(show(ticket));
    else{
      const pass=node('article',null,'box');
      pass.append(node('h2',(valid?'Pass':'Unavailable')+' · +'+goal),node('p',valid?'No current combination of '+(size||'2–4')+' eligible props at one book reached +'+goal+' to +'+(goal+24)+'.':'No current ticket can be verified.'));
      $('ticket').replaceChildren(pass);
      if(valid){
        const prior=Ladder.rank({...data,legs:data.legs.filter(r=>r.start>now)},stamp,book,size).find(t=>t.target===goal);
        if(prior.legs&&prior.legs.every(r=>r.start>now)&&prior.legs.some(r=>r.until<=now)){
          $('archive').hidden=false;$('past').append(show(prior,true));
        }
      }
    }
    const next=valid?Math.min(...data.legs.flatMap(r=>[r.start,r.until]).filter(t=>t>now)):Infinity;
    const midnight=Date.parse(Ladder.day(now)+'T00:00:00Z')+86400000;
    const roll=[4,5].map(h=>midnight+h*3600000).find(t=>t>now&&Ladder.day(t)!==Ladder.day(now));
    timer=setTimeout(()=>render(),Math.max(20,Math.min(next,roll||now+3600000)-now+5));
  }
  async function load(auto=false){
    if($('reload').disabled)return;
    $('reload').disabled=true;
    try{
      const res=await fetch('./feed/ladder_up.json?t='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(12000)});
      if(!res.ok)throw Error('Unavailable');
      const result=await res.json();
      if(!Array.isArray(result.coverage)||!Array.isArray(result.legs))throw Error('Invalid input');
      if(data?.generated===result.generated&&!auto)return;
      data=result;render(auto);
    }catch{data=null;render()}finally{$('reload').disabled=false}
  }
  buttons.forEach(b=>b.onclick=()=>{goal=Number(b.dataset.goal);render()});
  $('book').onchange=$('size').onchange=()=>render();
  $('stake').oninput=()=>render();$('reload').onclick=()=>load();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){render();load()}});
  setInterval(()=>{if(!document.hidden)load()},90000);load(true);
})();
