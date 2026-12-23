(()=>{
  'use strict';
  const $=id=>document.getElementById(id),buttons=[...document.querySelectorAll('[data-goal]')];
  const club=document.body.dataset.club==='1000', targets=club?[1000]:Ladder.targets, baseGoal=targets[0];
  const collegeOnly=new URLSearchParams(location.search).get('league')==='NCAAB';
  function marketFilter(batch){
    const choice=$('collegeMarket')?.value;
    if(!collegeOnly||!choice)return batch;
    return {...batch,legs:batch.legs.filter(r=>choice==='props'?r.kind!=='game':r.kind==='game'&&(choice==='games'||r.market===choice))};
  }
  function scopedBatch(batch){
    if(!collegeOnly)return batch;
    return {...batch,legs:[...batch.legs.filter(r=>r.league==='NCAAB'&&r.kind!=='game'),...(batch.collegeGameLegs||[]).filter(r=>r.kind==='game'&&r.league==='NCAAB')],
      coverage:(batch.coverage||[]).filter(r=>r.league==='NCAAB')};
  }
  if(collegeOnly){
    document.querySelector('h1').textContent='NCAA Men’s '+(club?'1000 Club':'Ladder Up');
    document.querySelector('header + .help, main > .help').textContent=(club?'3–5':'2–4')+' legs · Player props, moneylines, spreads, team and game totals · Separate games';
    const label=document.createElement('label'),select=document.createElement('select');
    label.textContent='Markets';select.id='collegeMarket';
    for(const [value,title] of [['','All markets'],['props','Player props'],['games','All game markets'],['Moneyline','Moneylines'],['Spread','Spreads'],['Team total','Team totals'],['Game total','Game totals']]){
      select.add(new Option(title,value));
    }
    label.append(select);document.querySelector('.options').append(label);
    select.onchange=()=>{if(data){rebuild();render()}};
    document.title=document.querySelector('h1').textContent;
    document.querySelector('nav').hidden=true;
    document.querySelector('nav').style.display='none';
    for(const panel of [$('splitMode').closest('details'),$('auditPanel'),$('club-record')]){
      if(panel)panel.style.display='none';
    }
  }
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
  let source,data,view,goal=baseGoal,timer,deadline=0,shown;
  function payout(t){
    const stake=Number($('stake').value);
    if(!Number.isFinite(stake)||stake<0||!Number.isFinite(stake*t.product))return 'Check your stake.';
    return money(stake*t.product)+' return · '+money(stake*(t.product-1))+' profit if all hit';
  }
  function showChecks(section,c,side){
    if(!c?.n)return;
    section.append(node('small',c.n+' games · '+c.wins+' hits · '+c.narrow+' won by 0.5 or less · Average margin '+(c.margin>0?'+':'')+c.margin.toFixed(2)+' including misses'));
    if(c.winMargin!=null)section.append(node('small','Average winning cushion '+c.winMargin.toFixed(2)));
    if(c.minus3!=null){
      section.append(node('p',(c.exact?'Minutes test':'Estimated minutes test')+' · −3 min → '+c.minus3.toFixed(2)+' · −5 min → '+c.minus5.toFixed(2)));
      if(side==='Under')section.append(node('small','Extra minutes · +3 → '+c.plus3.toFixed(2)+' · +5 → '+c.plus5.toFixed(2)));
      if(c.fragile)section.append(node('small','Three adverse minutes erase the projected margin.','warn'));
    }
  }
  function showAlternates(head,t){
    const box=node('details');
    box.append(node('summary','Easier lines · '+books[t.book]),node('small','One change at a time. Lower overs and higher unders from the same eligible pool, sorted by target fit then stressed return.'));
    t.legs.forEach((r,i)=>{
      const offers=t.alternatives[i];
      box.append(node('p',r.player+' · '+r.market));
      if(!offers.length)box.append(node('small','No easier qualifying quote at this book.'));
      offers.forEach((a,j)=>box.append(node('small',(a.fits?(j===0?'Best fit':'Fits'):'Outside target or return floor')+' · '+r.side+' '+a.line+' at '+signed(a.price)+' · Ticket '+signed(a.odds)+' · Model '+pct(a.p)+' · Stress EV '+pct(a.roi)+' · Expires '+time(a.until))));
    });
    head.append(box);
  }
  function badge(r){
    const state=quoteState(r),el=node('p',state.label);
    el.style.color=state.color;return el;
  }
  function leg(r,i,archive){
    const section=node('div',null,'leg');
    if(r.kind==='game'){
      section.append(node('small',r.event+' · '+time(r.start)+' · '+books[r.book]),node('h3',r.player+' ('+signed(r.price)+')'),
        node('p',r.market+' · Model estimate '+pct(r.p)+' · Break-even '+pct(r.cost)),
        node('small',r.n+' historical score errors · Lineups unverified · Observed '+time(r.observed)));
      return section;
    }
    section.append(node('div',r.league+'  /  '+time(r.start)+'  /  '+books[r.book],'mini'),
      group('line',node('h3',r.player),node('span',signed(r.price),'price')),
      node('div',r.side+' '+r.line+' '+r.market,'bet'),node('small',r.event),
      node('p',r.hits+'/'+r.n+' hits · '+r.last+'/5 recent · '+r.projection.toFixed(1)+' average','lime'),
      node('small',r.available+' · Price observed '+time(r.observed)));
    section.append(badge(r),node('small',reportNote(r),'warn'));
    showChecks(section,Ladder.pressure(r),r.side);
    if(r.league==='NBA'&&r.market.includes('Rebounds')){
      const x=r.opportunity;
      section.append(node('small',x?'NBA tracking · '+x.chances+' chances and '+x.reb+' rebounds per game · '+x.n+' games · '+Ladder.day(x.asOf):'Rebound chances unavailable · No verified tracking sample.'));
    }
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
    head.append(node('div',archive?'LAST RECORDED · RESEARCH ONLY':'UNVERIFIED · RESEARCH ONLY','warn'),
      group('line',node('div','+'+t.odds,'big lime'),node('b',books[t.book]+' · '+t.legs.length+' legs')),
      node('small','Calculated price · Combined offer unverified'),
      group('stats',stat('Model estimate',pct(t.p)),stat('Fair odds',signed(t.fair)),stat('Est. EV',pct(t.ev))),
      node('p',t.trials.toLocaleString()+' trials · '+pct(t.sim)+' simulated hits · '+pct(t.stress)+' stressed','meta'));
    head.append(badge(t.legs.reduce((a,b)=>a.observed<b.observed?a:b)));
    if(!club)head.append(node('p','Minimum combined price '+signed(t.minimum??priceFloor(t.legs,t.target,Ladder.clubLimits.minStressROI))));
    if(t.near)head.append(node('p','Outside Club range · Excluded from Club results','warn'));
    if(club){
      head.append(group('stats',stat('Min. price',signed(t.minimum??priceFloor(t.legs,t.target,Ladder.clubLimits.minStressROI))),stat('Break-even',pct(1/t.product)),stat('Stress EV',pct(t.lowerEV))));
      const expiry=Math.min(...t.legs.map(r=>r.until));
      head.append(node('p',books[t.book]+(archive?' · Original cutoff ':' only · Quotes expire by ')+time(expiry)+'.','lime'),
        node('small','Adding a leg or changing a line invalidates this estimate.'+(t.book!=='onyx'?' This is not an Onyx quote.':'')));
    }
    head.append(node('small','Model '+Ladder.version+' · '+( $('splitMode').value?'Matchup exclusions on':'Standard selection')));
    for(const weak of Ladder.weakest(t.legs)){
      head.append(node('p','Highest estimated miss risk · '+weak.player+' · '+pct(1-weak.p),'warn'),
        node('small','Chance this is the only miss if legs are independent · '+pct((1-weak.p)*t.p/weak.p)));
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
      check.append(node('p','Minimum combined price '+signed(t.minimum??priceFloor(t.legs,t.target,Ladder.clubLimits.minStressROI))+' · Stressed EV '+pct(t.lowerEV)),
        node('small',club?'Minimum for a 5% estimated return after subtracting three percentage points from every leg. Verify all lines at the same book.':'This threshold meets the target and covers break-even after lowering each estimate by 3 percentage points. Only exact qualifying lines at a single book are included.'));
      head.append(check);showAlternates(head,t);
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
  let historyKey,earlier;
  function recover(book,size){
    const key=[data.generated,goal,book,size,$('collegeMarket')?.value,$('splitMode').value].join('|');
    if(historyKey===key)return earlier;
    historyKey=key;earlier=null;
    const batch=data,target=goal;
    earlierResearch(batch).then(list=>{
      if(historyKey!==key||data!==batch)return;
      for(const old of list){
        const row=Ladder.rank(marketFilter(scopedBatch(old)),Date.parse(old.generated),book,size,club).find(t=>t.target===target);
        const t=row?.legs?row:row?.nearMiss;
        if(t&&t.legs.every(r=>r.start>Date.now())){
          earlier=t;render();return;
        }
      }
    }).catch(()=>{});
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
        info.append(node('small',row.count+' quotes · '+row.qualified+' qualified player props at publication · '+row.reason+(collegeOnly?' · '+(data.collegeGameLegs||[]).length+' qualifying game-market quotes':'')));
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
      pass.append(node('h2',(valid?'Pass':'Unavailable')+' · +'+goal),node('p',valid?'No current combination of '+(size||(club?'3–5':'2–4'))+' eligible legs at one book reached +'+goal+' to +'+(club?Ladder.clubLimits.ceiling:goal+24)+'.':'No current ticket can be verified.'));
      if(collegeOnly&&valid){
        const counts=results.poolCounts||[],min=size||(club?3:2);
        for(const c of counts.filter(c=>c.games))pass.append(node('p',books[c.book]+' · '+c.games+' distinct games · '+c.props+' player props · '+c.gameMarkets+' game-market quotes'));
        const max=Math.max(0,...counts.map(c=>c.games));
        pass.append(node('small',max===0?'No eligible legs remain for these market and book filters.':max<min?'At least '+min+' different games at one book are needed. The most available at one book is '+max+'.':'Enough games are available. No combination passed all price, target and risk checks.'));
      }
      if(!collegeOnly&&club&&valid&&book==='onyx'&&!data.legs.some(r=>r.book==='onyx'&&r.until>now&&r.start>now+Ladder.clubLimits.lockMs))
        pass.append(node('p','No current Onyx props in this feed. Other books cannot verify an Onyx ticket.','warn'));
      const close=ticket.nearMiss;
      if(club&&valid&&close){
        const end=Math.min(...close.legs.map(l=>Math.min(l.until,l.start-Ladder.clubLimits.lockMs)));
        const card=node('article',null,'box');
        card.append(node('small','OUTSIDE CLUB RANGE · RESEARCH ONLY','warn'),
          node('h2','Closest ticket · +'+close.odds,'lime'),
          node('p',books[close.book]+' · '+close.legs.length+' legs · '+close.gap+' points '+(close.odds<1000?'below +1000':'above +1100')),
          node('small','Calculated from single prices · Check by '+time(end)+' · Combined offer unverified'),
          node('p','Model '+pct(close.p)+' · Stressed simulation '+pct(close.stress)+' · Stress EV '+pct(close.lowerEV)),
          node('small','100,000 trials assume independent games. Excluded from Club results.'));
        card.append(badge(close.legs.reduce((a,b)=>a.observed<b.observed?a:b)),node('p','Minimum Club price '+signed(priceFloor(close.legs,1000,Ladder.clubLimits.minStressROI))));
        close.legs.forEach((r,i)=>card.append(leg(r,i,false)));
        $('ticket').replaceChildren(pass,card);
      }else{
        if(club&&valid){
          const selected=data.legs.filter(r=>!book||r.book===book);
          if(selected.length&&selected.every(r=>r.until<=now)){
            pass.append(node('p','All selected prices expired. Check for a newer market batch.','warn'));
          }else if(audit&&!collegeOnly){
            const counts={};
            for(const {r} of results.trends||[]){
              if(!counts[r.book])counts[r.book]=new Set();
              counts[r.book].add(r.game);
            }
            const games=Object.entries(counts).map(([b,set])=>books[b]+' · '+set.size+' distinct games');
            pass.append(node('p',games.join(' / ')||'No eligible quotes remain for this filter.'),
              node('small','No qualifying near miss within 100 odds points. The same player, game, price and risk checks apply.'));
          }
        }
        $('ticket').replaceChildren(pass);
      }
    }
    let next=valid?view.next():Infinity;
    if(valid&&!ticket.legs&&!ticket.nearMiss){
      const row=Ladder.rank(source,stamp,book,size,club).find(t=>t.target===goal);
      let prior=row?.legs?row:row?.nearMiss;
      if(!prior&&club&&!$('splitMode').value&&data.modelVersion===Ladder.version)prior=recover(book,size);
      if(prior&&prior.legs.every(r=>r.start>now)){
        $('archive').hidden=false;$('archive').open=true;
        if(prior===earlier)$('past').append(node('p','Earlier batch · No current match. Recheck every line and injury report.','warn'));
        $('past').append(show(prior,true));
        for(const r of prior.legs)next=Math.min(next,quoteState(r,now).next);
      }
    }
    for(const r of enriched?.legs||[])if(r.splitFlag&&r.until>now)next=Math.min(next,r.until);
    const midnight=Date.parse(Ladder.day(now)+'T00:00:00Z')+86400000;
    const roll=[4,5].map(h=>midnight+h*3600000).find(t=>t>now&&Ladder.day(t)!==Ladder.day(now));
    deadline=Math.min(next,roll||now+3600000);
    timer=setTimeout(()=>render(),Math.max(20,deadline-now+5));
  }
  async function showRecord(){
    const summary=$('club-stats'),list=$('club-days');
    try{
      let rows,local=false;
      try{rows=await publishedJSON('club1000_history',true)}
      catch{rows=await publishedJSON('club1000_history',false);local=true}
      if(!Array.isArray(rows)||rows.some(r=>!['W','L','PENDING'].includes(r.result)||
        !Number.isInteger(r.odds)||!Array.isArray(r.legs)||!books[r.book]))throw Error();
      list.replaceChildren();
      summary.textContent='Current model '+Ladder.version+' · One unit per graded ticket';
      const versions=new Set([Ladder.version,...rows.map(Ladder.recordedVersion)]);
      for(const version of versions){
        const sample=rows.filter(r=>Ladder.recordedVersion(r)===version);
        const graded=sample.filter(r=>r.result!=='PENDING');
        const wins=graded.filter(r=>r.result==='W').length;
        const units=graded.reduce((n,r)=>n+(r.result==='W'?r.odds/100:-1),0);
        list.append(node('p','Model '+version+' · '+(graded.length?wins+' W · '+(graded.length-wins)+' L · '+units.toFixed(2)+' units · '+pct(units/graded.length)+' paper ROI':'No settled tickets')+' · '+(sample.length-graded.length)+' pending'));
      }
      if(local)list.append(node('small','Site copy · Newer grades may be pending.'));
      for(const r of rows.slice(-14).reverse()){
        const entry=node('details');
        entry.append(node('summary','Model '+Ladder.recordedVersion(r)+' · '+r.date+' · '+books[r.book]+' '+signed(r.odds)+' · '+r.result));
        const weakest=Ladder.weakest(r.legs);
        for(const l of r.legs){
          entry.append(node('p',(Number.isFinite(l.start)?time(l.start)+' · ':'')+l.player+' · '+l.side+' '+l.line+' '+l.market+' · '+l.result+
          (Number.isFinite(l.actual)?' ('+l.actual+')':'')));
          if(weakest.includes(l)&&Number.isFinite(l.p))entry.append(node('small','Highest pregame miss risk · '+pct(1-l.p)));
          showChecks(entry,l.checks,l.side);
        }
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
    source=marketFilter({...data,legs:strict?legs.filter(r=>!r.splitFlag):legs});
    view=Ladder.createView(source,club);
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
      const result=scopedBatch(await dailyProps(data,collegeOnly?"NCAAB":null)),stamp=Date.parse(result.generated);
      if(result.schema!==1||!Number.isFinite(stamp)||stamp>Date.now()||stamp<Date.parse(data?.generated)||
        !Array.isArray(result.coverage)||!result.coverage.every(r=>r&&typeof r.league==='string')||
        !Array.isArray(result.legs)||result.date!==Ladder.day(stamp)||
        !result.legs.every(r=>r&&Array.isArray(r.values)&&r.values.every(Number.isFinite)&&
          Number.isFinite(r.projection)&&Number.isFinite(r.marketP)&&Number.isFinite(r.cost)&&
          (!r.role||(Number.isFinite(r.role.last)&&Number.isFinite(r.role.prior)))&&
          (!r.allowed||Number.isFinite(r.allowed.avg))))throw Error('Invalid publication');

      $('notice').hidden=true;
      if(data?.generated===result.generated){
        if(Date.now()>=deadline||data.date!==Ladder.day(Date.now()))render();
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
      $('notice').textContent=data?'Refresh failed. Showing the last download with original expiry times.':'Could not load the latest lines. Tap Refresh published lines.';
      if(!data||Date.now()>=deadline)render();
    }finally{$('reload').disabled=false}
  }
  buttons.forEach(b=>b.onclick=()=>{goal=Number(b.dataset.goal);render()});
  $('book').onchange=$('size').onchange=()=>render();
  $('stake').oninput=()=>{
    if(Date.now()>=deadline)render();
    if(shown)$('payout').textContent=payout(shown);
  };
  $('reload').onclick=async()=>{const prev=injuryReport;await Promise.all([load(),collegeOnly?null:checkReport()]);if(data&&prev!==injuryReport){shown=null;render()}};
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
  load(true);
  if(!collegeOnly)checkReport().then(()=>{if(data){shown=null;render()}});
})();
