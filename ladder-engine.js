/* Same code ranks the publication and the mobile view as quotes expire. */
((root)=>{
  'use strict';
  const formatter = new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',
    year:'numeric',month:'2-digit',day:'2-digit'});
  const day=n=>{
    const fields=Object.fromEntries(formatter.formatToParts(n).map(v=>[v.type,v.value]));
    return [fields.year,fields.month,fields.day].join('-');
  };
  const decimal = n => n>0 ? 1+n/100 : 1-100/n;
  const targets=[100,200,300];
  const trials=20000;
  function simulate(legs){
    let seed=81319,wins=0,stress=0;
    for(let i=0;i<trials;i++){
      let hit=true,lower=true;
      for(const leg of legs){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const u=seed/4294967296;
        hit=hit && u<leg.p;
        lower=lower && u<leg.p-.03;
      }
      if(hit)wins++;
      if(lower)stress++;
    }
    return {trials,sim:wins/trials,stress:stress/trials};
  }
  const identity=r=>JSON.stringify([r.league,r.game,r.start,r.team,r.opponent,r.id,r.market,r.side,r.line]);
  const ticketKey=legs=>JSON.stringify(legs.map(identity).sort());
  function comparison(legs,all){
    const prices=[];
    for(const [book,pool] of all){
      const rows=legs.map(leg=>pool.get(identity(leg)));
      // Duplicate or mismatched quotes cannot contribute to a book estimate.
      if(!rows.every(Boolean))continue;
      const product=rows.reduce((d,r)=>d*decimal(r.price),1);
      prices.push({book,odds:Math.round(100*(product-1)),prices:rows.map(r=>r.price),
        until:Math.min(...rows.map(r=>r.until))});
    }
    return prices.sort((a,b)=>b.odds-a.odds);
  }
  function rank(data,now=Date.now(),book='',count=0){
    const result=targets.map(target=>({target}));
    const today=day(now), stamp=Date.parse(data?.generated);
    if(!Number.isFinite(stamp)||stamp>now||data?.date!==today||!Array.isArray(data.legs))return result;
    const books=new Map(),all=new Map();
    for(const r of data.legs){
      if(!r||!['draftkings','fanduel','betmgm','onyx'].includes(r.book)||
        !r.game||!r.league||typeof r.player!=='string'||!r.player||!r.id||!r.team||!r.opponent||!r.market||r.team===r.opponent||
        !['Over','Under'].includes(r.side)||!(r.line>0&&r.line%1===.5)||
        !Number.isInteger(r.price)||Math.abs(r.price)<100||Math.abs(r.price)>=100000||
        !Number.isFinite(r.observed)||!Number.isFinite(r.until)||!Number.isFinite(r.score)||r.score<=0||
        !(r.observed<=stamp && now-r.observed<900000 && r.until>now && r.start>now)||
        !Number.isFinite(r.start)||day(r.start)!==today||!Number.isFinite(r.p)||r.p<.54||r.p>=1||
        !(r.n>=8)||r.p*decimal(r.price)<=1||r.status!=='RESEARCH')continue;
      if(!all.has(r.book))all.set(r.book,new Map());
      const pool=all.get(r.book),id=identity(r);
      pool.set(id,pool.has(id)?null:r);
    }
    for(const [name,rows] of all){
      if(!book||name===book)books.set(name,[...rows.values()].filter(Boolean));
    }
    for(const pool of books.values()){
      // Shortlist per game and price band to bound work on phones.
      const groups=new Map(),buckets=new Set();
      for(const r of pool.sort((a,b)=>b.score-a.score)){
        const k=r.league+'|'+r.game,band=k+'|'+Math.floor(decimal(r.price)*20);
        if(!groups.has(k))groups.set(k,[]);
        if(groups.get(k).length>=5||buckets.has(band))continue;
        buckets.add(band);groups.get(k).push(r);
      }
      const games=[...groups.values()].slice(0,18);
      function walk(i,legs,d,p,used){
        const odds=Math.round(100*(d-1));
        if(odds>=325)return;
        if(legs.length>=2&&(!count||legs.length===count)){
          for(const row of result){
            if(100*(d-1)+1e-8<row.target||odds>=row.target+25)continue;
            const score=legs.reduce((a,l)=>a+Math.log(l.score),0);
            const same=row.legs&&score===row.score&&ticketKey(row.legs)===ticketKey(legs);
            if(!row.legs||score>row.score||(score===row.score&&(same?d>row.product:odds<row.odds))){
              Object.assign(row,{legs,score,odds,p,product:d,ev:d*p-1,book:legs[0].book,
                fair:Math.round(p>=.5?-100*p/(1-p):100*(1-p)/p)});
            }
          }
        }
        if(legs.length===(count||4))return;
        for(let j=i;j<games.length;j++)for(const r of games[j]){
          if(d*decimal(r.price)>=4.245)continue;
          const keys=[r.league+'|'+r.team,r.league+'|'+r.opponent,r.id,r.player.toLowerCase()];
          if(keys.some(x=>used.has(x)))continue;
          const next=new Set(used);
          for(const key of keys)next.add(key);
          walk(j+1,legs.concat(r),d*decimal(r.price),p*r.p,next);
        }
      }
      walk(0,[],1,1,new Set());
    }
    for(const row of result)if(row.legs){
      const lower=row.legs.reduce((p,r)=>p*(r.p-.03),1);
      Object.assign(row,simulate(row.legs),{
        comparison:comparison(row.legs,all),
        minimum:Math.max(row.target,Math.ceil(100*(1/lower-1))),
        lowerEV:lower*row.product-1,
      });
    }
    return result;
  }
  const api={rank,decimal,day,targets};
  if(typeof module!=='undefined')module.exports=api;
  else root.Ladder=api;
})(globalThis);
