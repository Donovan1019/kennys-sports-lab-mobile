(()=>{
  'use strict';
  const $=id=>document.getElementById(id),buttons=[...document.querySelectorAll('[data-goal]')];
  const club=document.body.dataset.club==='1000', targets=club?[1000]:Ladder.targets, baseGoal=targets[0];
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
  let data,view,goal=baseGoal,timer,deadline=0,etag,modified,shown;
  function payout(t){
    const stake=Number($('stake').value);
    if(!Number.isFinite(stake)||stake<0||!Number.isFinite(stake*t.product))return 'Check your stake.';
    return money(stake*t.product)+' return · '+money(stake*(t.product-1))+' profit if all hit';
  }
  function leg(r,i,archive){
    const section=node('div',null,'leg');
    section.append(node('div',r.league+'  /  '+time(r.start)+'  /  '+books[r.book],'mini'),
      group('line',node('h3',r.player),node('span',signed(r.price),'price')),
      node('div',r.side+' '+r.line+' '+r.market,'bet'),node('small',r.event),
      node('p',r.hits+'/'+r.n+' hits · '+r.last+'/5 recent · '+r.projection.toFixed(1)+' average','lime'),
      node('small',r.available+' · Price observed '+time(r.observed)));
    if(!archive&&r.splitNote)section.append(node('p',r.splitNote),node('small',r.splitFlag||'No historical conflict flagged'));
    if(!archive&&Ladder.trendNote){
      const note=Ladder.trendNote(r,Date.now());
      if(note)section.append(node('p','Trend Notes · '+note));
    }
    if(club){
      const workload=r.ice||r.role;
      section.append(node('small',r.ten+'/10 recent · '+(r.hits-r.ten)+'/'+(r.n-10)+' earlier · '+(r.ice?'Ice time':workload.unit)+' '+workload.last.toFixed(1)+' vs '+workload.prior.toFixed(1)+' prior'));
      if(r.attempts)section.append(node('small','Three-point attempts · '+r.attempts.last.toFixed(1)+' vs '+r.attempts.prior.toFixed(1)+' prior'));
    }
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
    if(club)d.append(node('p','Smoothed history '+pct(r.historyP)+' · Market-adjusted '+pct(r.p)+' · Stressed '+pct(r.p-.03)));
    const strip=node('div',null,'form');
    for(const v of r.values)strip.append(node('span',v,(r.side==='Over'?v>r.line:v<r.line)?'hit':''));
    d.append(strip,node('p',club&&r.ice?'Ice time in minutes · Last five vs previous five.':r.role?r.role.unit+' per game · Last five '+r.role.last.toFixed(1)+' vs '+r.role.prior.toFixed(1)+' before that.':'Workload data unavailable.'),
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
    head.append(node('div',archive?'EXPIRED · SNAPSHOT ONLY':'UNVERIFIED · RESEARCH ONLY','warn'),
      group('line',node('div','+'+t.odds,'big lime'),node('b',books[t.book]+' · '+t.legs.length+' props')),
      node('small','Calculated price · Combined offer unverified'),
      group('stats',stat('Model estimate',pct(t.p)),stat('Fair odds',signed(t.fair)),stat('Est. EV',pct(t.ev))),
      node('p',t.trials.toLocaleString()+' trials · '+pct(t.sim)+' simulated hits · '+pct(t.stress)+' stressed','meta'));
    if(club){
      head.append(group('stats',stat('Min. price',signed(t.minimum)),stat('Break-even',pct(1/t.product)),stat('Stress EV',pct(t.lowerEV))));
      const expiry=Math.min(...t.legs.map(r=>r.until));
      head.append(node('p',books[t.book]+' only · Quotes expire by '+time(expiry)+'.','lime'),
        node('small','Adding a leg or changing a line invalidates this estimate.'+(t.book!=='onyx'?' This is not an Onyx quote.':'')));
    }
    if(!archive){
      const amount=node('p',payout(t),'bet');
      amount.id='payout';head.append(amount);
    }
    if(!archive){
      const check=node('details',null,'compare');
      check.append(node('summary','Compare exact lines · '+t.comparison.length+(t.comparison.length===1?' book':' books')));
      for(const c of t.comparison){
        check.append(group('row',node('b',books[c.book]),node('strong',signed(c.odds),'price')),
          node('small',c.prices.map(signed).join('  /  ')+' · Expires '+time(c.until)));
      }
      check.append(node('p','Minimum combined price '+signed(t.minimum)+' · Stressed EV '+pct(t.lowerEV)),
        node('small',club?'Minimum for a 5% estimated return after subtracting three percentage points from every leg. Verify all lines at the same book.':'This threshold meets the target and covers break-even after lowering each estimate by 3 percentage points. Only exact qualifying lines at a single book are included.'));
      head.append(check);
      if(t.lowerEV<0)head.append(node('p','Below stressed break-even at this price.','warn'));
    }
    head.append(node('small','Assumes independent games. Active lineups and book acceptance remain unverified.'));
    article.append(head,...t.legs.map((r,i)=>leg(r,i,archive)));return article;
  }
  const board=node('details');
  $('ticket').before(board);
  function showNotes(rows=[]){
    board.replaceChildren(node('summary','Trend Notes · '+rows.length+' prop lines'));
    board.append(node('p','4–5 hits or 0–1 hits in the last five at today’s line. Includes singles outside tickets. Historical results only.'));
    if(!rows.length)board.append(node('small','No qualifying current lines with verified recent logs for this book filter.'));
    for(const {r,note} of rows){
      const item=node('div',null,'leg');
      item.append(node('small',r.league+' · '+time(r.start)+' · '+books[r.book]+' · Observed '+time(r.observed)),
        node('h3',r.player+' · '+r.side+' '+r.line+' '+r.market+' ('+signed(r.price)+')'),
        node('small',r.event),node('p',note),node('small',r.available+' · Break-even '+pct(1/Ladder.decimal(r.price))));
      board.append(item);
    }
  }
  function render(auto=false){
    clearTimeout(timer);
    const now=Date.now(),book=$('book').value,size=Number($('size').value);
    $('date').textContent=new Date(now).toLocaleDateString('en-US',{timeZone:'America/New_York',weekday:'long',month:'short',day:'numeric'})+' ET';
    const stamp=Date.parse(data?.generated),valid=data?.schema===1&&data.date===Ladder.day(now)&&stamp<=now&&Array.isArray(data.legs);
    const results=valid?view.get(now,book,size):targets.map(target=>({target}));
    splitPanel(now,book);showNotes(results.trends);
    if(auto)goal=results.find(x=>x.legs)?.target||baseGoal;
    buttons.forEach((b,i)=>{
      const t=results[i];b.setAttribute('aria-pressed',String(t.target===goal));
      b.querySelector('small').textContent=t.legs?'+'+t.odds+' · '+t.legs.length+' legs':'Pass';
    });
    $('archive').hidden=true;$('past').replaceChildren();$('coverage').replaceChildren();
    const ticket=results.find(t=>t.target===goal);
    $('update').textContent=valid?'Published '+time(stamp)+' · '+results.filter(t=>t.legs).length+' of '+targets.length+' targets matched':'UNAVAILABLE · Waiting for today’s published prop research.';
    const audit=ticket.audit;
    if(club){
      const panel=$('club-screen');
      panel.replaceChildren();
      if(audit){
        const reasons=Object.entries(audit.rejected).sort((a,b)=>b[1]-a[1]);
        const label=(book?books[book]:'All books')+' · '+audit.eligible+' eligible quotes';
        if(reasons.length){
          const filters=node('details');
          filters.append(node('summary',label+' · Why others missed'),
            node('p',reasons.map(([reason,count])=>reason+' '+count).join(' · ')));
          for(const [team,risks] of Object.entries(audit.rotation||{}))
            filters.append(node('p',team+' · '+risks.join(' / ')));
          panel.append(filters);
        }else panel.append(node('small',label));
      }
    }
    if(valid){
      if(data.legs.length&&data.legs.every(r=>r.until<=now)){
        $('update').textContent='Prices expired · Last research '+time(stamp)+' · Waiting for a fresh market batch.';
      }
      for(const row of data.coverage){
        const info=node('div');
        info.append(node('small',row.count+' quotes · '+(club?(audit?.byLeague[row.league]||0):row.qualified)+' qualified · '+row.reason));
        if(row.officialAt)info.append(node('small','Official NBA report · '+time(row.officialAt)));
        if(row.count)info.append(node('small',(row.screenAt?'ESPN checked '+time(row.screenAt):'ESPN screen unavailable')+
          ' · '+(row.excluded||0)+' players excluded on status'));
        $('coverage').append(group('row',node('b',row.league),info));
      }
      $('coverage').prepend(node('p',club?'Quotes at publication · Qualified now for selected books':'Counts at publication · '+time(stamp)));
    }
    if(club&&valid){
      const closed=data.legs.filter(r=>r.start<=now+Ladder.clubLimits.lockMs);
      if(closed.length)$('club-screen').append(node('small',
        'Games excluded '+new Set(closed.map(r=>r.game)).size+' · Started or within 5 minutes of start.'));
    }
    if(ticket.legs){
      const keep=shown&&shown.legs.length===ticket.legs.length&&shown.legs.every((leg,i)=>leg===ticket.legs[i]);
      const opened=keep?[...$('ticket').querySelectorAll('details')].map(d=>d.open):[];
      if(shown!==ticket){
        $('ticket').replaceChildren(show(ticket));
        $('ticket').querySelectorAll('details').forEach((d,i)=>d.open=!!opened[i]);
      }
      shown=ticket;
    }
    else{
      shown=null;
      const pass=node('article',null,'box');
      pass.append(node('h2',(valid?'Pass':'Unavailable')+' · +'+goal),node('p',valid?'No current combination of '+(size||(club?'3–5':'2–4'))+' eligible props at one book reached +'+goal+' to +'+(club?Ladder.clubLimits.ceiling:goal+24)+'.':'No current ticket can be verified.'));
      if(club&&valid&&book==='onyx'&&!data.legs.some(r=>r.book==='onyx'&&r.until>now&&r.start>now+Ladder.clubLimits.lockMs))
        pass.append(node('p','No current Onyx props in this feed. Other books cannot verify an Onyx ticket.','warn'));
      $('ticket').replaceChildren(pass);
      if(valid&&!club){
        const prior=view.get(now,book,size,true).find(t=>t.target===goal);
        if(prior.legs&&prior.legs.every(r=>r.start>now)&&prior.legs.some(r=>r.until<=now)){
          $('archive').hidden=false;$('past').append(show(prior,true));
        }
      }
    }
    let next=valid?view.next():Infinity;
    for(const r of enriched?.legs||[])if(r.splitFlag&&r.until>now)next=Math.min(next,r.until);
    const midnight=Date.parse(Ladder.day(now)+'T00:00:00Z')+86400000;
    const roll=[4,5].map(h=>midnight+h*3600000).find(t=>t>now&&Ladder.day(t)!==Ladder.day(now));
    deadline=Math.min(next,roll||now+3600000);
    timer=setTimeout(()=>render(),Math.max(20,deadline-now+5));
  }
  async function showRecord(){
    const summary=$('club-stats'),list=$('club-days');
    try{
      const res=await fetch('./feed/club1000_history.json',{cache:'no-cache',signal:AbortSignal.timeout(12000)});
      if(!res.ok)throw Error();
      const rows=await res.json();
      if(!Array.isArray(rows)||rows.some(r=>!['W','L','PENDING'].includes(r.result)||
        !Number.isInteger(r.odds)||!Array.isArray(r.legs)||!books[r.book]))throw Error();
      const graded=rows.filter(r=>r.result!=='PENDING');
      const wins=graded.filter(r=>r.result==='W').length;
      const units=graded.reduce((n,r)=>n+(r.result==='W'?r.odds/100:-1),0);
      summary.textContent=(graded.length?wins+' W · '+(graded.length-wins)+' L · '+units.toFixed(2)+' units · '+pct(units/graded.length)+' paper ROI':'No settled tickets yet')+' · '+(rows.length-graded.length)+' pending';
      list.replaceChildren();
      for(const r of rows.slice(-14).reverse()){
        const entry=node('details');
        entry.append(node('summary','History only · '+r.date+' · '+books[r.book]+' '+signed(r.odds)+' · '+r.result));
        for(const l of r.legs)entry.append(node('p',(Number.isFinite(l.start)?time(l.start)+' · ':'')+l.player+' · '+l.side+' '+l.line+' '+l.market+' · '+l.result+
          (Number.isFinite(l.actual)?' ('+l.actual+')':'')));
        list.append(entry);
      }
    }catch{
      summary.textContent='Paper record unavailable. No results inferred.';
      list.replaceChildren();
    }
  }
  if(club)$('club-record').addEventListener('toggle',()=>{if($('club-record').open)showRecord()});
  let enriched;
  function rebuild(){
    const legs=enriched?.legs||data.legs;
    const strict=$('splitMode').value==='strict';
    view=Ladder.createView({...data,legs:strict?legs.filter(r=>!r.splitFlag):legs},club);
  }
  $('splitMode').onchange=()=>{if(data){rebuild();render()}};
  function splitPanel(now,book){
    const live=(enriched?.legs||[]).filter(r=>r.splitNote&&(!book||r.book===book)&&r.start>now+(club?300000:0)&&r.until>now&&r.observed<=now&&now-r.observed<900000);
    const flags=live.filter(r=>r.splitFlag);
    $('splitStatus').textContent=live.length?live.length+' quotes matched · '+flags.length+($('splitMode').value?' excluded':' flagged')+' before ticket checks · Latest game '+Ladder.day(enriched.latest):'No current matched evidence. Original checks apply.';
    $('splitRows').replaceChildren(...flags.map(r=>node('p',r.player+' · '+books[r.book]+' · '+r.side+' '+r.line+' '+r.market+' · '+r.splitFlag+' · '+r.splitNote)));
  }
  async function load(auto=false){
    if($('reload').disabled)return;
    $('reload').disabled=true;
    try{
      // Keep the URL stable so unchanged publications can return HTTP 304.
      const headers={};
      if(etag)headers['If-None-Match']=etag;
      else if(modified)headers['If-Modified-Since']=modified;
      const res=await fetch('./feed/ladder_up.json',{cache:'no-cache',headers,signal:AbortSignal.timeout(12000)});
      if(res.status===304&&data){
        $('notice').hidden=true;
        if(Date.now()>=deadline)render();
        return;
      }
      if(!res.ok)throw Error('Unavailable');
      const result=await res.json(),stamp=Date.parse(result.generated);
      if(result.schema!==1||!Number.isFinite(stamp)||stamp>Date.now()||stamp<Date.parse(data?.generated)||
        !Array.isArray(result.coverage)||!result.coverage.every(r=>r&&typeof r.league==='string')||
        !Array.isArray(result.legs)||result.date!==Ladder.day(stamp)||
        !result.legs.every(r=>r&&Array.isArray(r.values)&&r.values.every(Number.isFinite)&&
          Number.isFinite(r.projection)&&Number.isFinite(r.marketP)&&Number.isFinite(r.cost)&&
          (!r.role||(Number.isFinite(r.role.last)&&Number.isFinite(r.role.prior)))&&
          (!r.allowed||Number.isFinite(r.allowed.avg))))throw Error('Invalid publication');
      etag=res.headers.get('ETag');modified=res.headers.get('Last-Modified');
      $('notice').hidden=true;
      if(data?.generated===result.generated){
        if(Date.now()>=deadline)render();
        return;
      }
      const initial=!data;
      enriched=null;
      if(result.legs.some(r=>r.league==='NBA'&&r.until>Date.now())){
        for(const url of ['https://raw.githubusercontent.com/Donovan1019/kennys-sports-lab-mobile/main/data/nba-splits.json','./data/nba-splits.json']){
          try{
            const response=await fetch(url,{cache:'default',signal:AbortSignal.timeout(2500)});
            if(response.ok)enriched=screenHistory(result,await response.json());
            if(enriched)break;
          }catch{}
        }
      }
      data=result;rebuild();render(auto||initial);
    }catch{
      // A connection error never changes the expiry of a prior quote.
      $('notice').hidden=false;
      $('notice').textContent=data?'Refresh failed. Showing the last download with original expiry times.':'Could not load the latest lines. Retrying automatically.';
      if(!data||Date.now()>=deadline)render();
    }finally{$('reload').disabled=false}
  }
  buttons.forEach(b=>b.onclick=()=>{goal=Number(b.dataset.goal);render()});
  $('book').onchange=$('size').onchange=()=>render();
  $('stake').oninput=()=>{
    if(Date.now()>=deadline)render();
    if(shown)$('payout').textContent=payout(shown);
  };
  $('reload').onclick=()=>load();
  function resume(){
    if(document.hidden)return;
    render();
    load();
  }
  document.addEventListener('visibilitychange',resume);
  if(club){
    window.addEventListener('pagehide',()=>{
      clearTimeout(timer);
      shown=null;board.replaceChildren();
      $('ticket').replaceChildren();
      buttons.forEach(b=>b.querySelector('small').textContent='Checking');
    });
    window.addEventListener('pageshow',e=>{if(e.persisted)resume()});
    window.addEventListener('focus',()=>{if(!document.hidden&&Date.now()>=deadline)render()});
  }
  setInterval(()=>{if(!document.hidden)load()},90000);load(true);
})();
