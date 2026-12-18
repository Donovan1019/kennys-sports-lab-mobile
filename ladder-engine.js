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
  function simulate(legs,trials=20000){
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
  function comparison(legs,all){
    const prices=[];
    for(const [book,pool] of all){
      const rows=legs.map(leg=>pool.get(identity(leg)));
      // Duplicate or mismatched quotes cannot contribute to a book estimate.
      if(!rows.every(Boolean))continue;
      const product=rows.reduce((d,r)=>d*decimal(r.price),1);
      prices.push({book,odds:Math.round(product>=2?100*(product-1):-100/(product-1)),prices:rows.map(r=>r.price),
        until:Math.min(...rows.map(r=>r.until))});
    }
    return prices.sort((a,b)=>b.odds-a.odds);
  }
  // Search the complete book. Ignoring conflicts in the bounds can only
  // overestimate the score range or widen the possible price range.
  function search(pool,result,count,club=false){
    const rows=pool.map(r=>({
      leg:r,price:decimal(r.price),weight:Math.log(r.score),game:r.league+'|'+r.game,
      team:r.league+'|'+r.team,opponent:r.league+'|'+r.opponent,name:r.player.toLowerCase()
    })).sort((a,b)=>b.weight-a.weight||b.price-a.price);
    const limit=Math.min(count||(club?8:4),rows.length);
    if(limit<2)return;
    const bounds=Array.from({length:limit+1},()=>({
      low:new Float64Array(rows.length+1).fill(Infinity),
      high:new Float64Array(rows.length+1),score:new Float64Array(rows.length+1)
    }));
    bounds[0].low.fill(1);bounds[0].high.fill(1);
    for(let n=1;n<=limit;n++){
      const b=bounds[n],prev=bounds[n-1];
      for(let i=rows.length-n;i>=0;i--){
        b.low[i]=Math.min(b.low[i+1],rows[i].price*prev.low[i+1]);
        b.high[i]=Math.max(b.high[i+1],rows[i].price*prev.high[i+1]);
        b.score[i]=rows[i].weight+prev.score[i+1]; // ranked best first
      }
    }
    const chosen=[];
    function conflicts(r){
      for(const x of chosen){
        if(x.game===r.game||x.leg.id===r.leg.id||x.name===r.name||
          x.team===r.team||x.team===r.opponent||x.opponent===r.team||x.opponent===r.opponent)return true;
      }
      return false;
    }
    function walk(start,left,product,score,p,row,low,high){
      const b=bounds[left],tail=bounds[left-1];
      for(let i=start;i<=rows.length-left;i++){
        // Later suffixes have fewer choices, so the bounds only tighten.
        if(product*b.low[i]>high+1e-10||product*b.high[i]<low-1e-10)return;
        if(row.legs){
          const best=score+b.score[i];
          if(best<row.score-1e-12||(Math.abs(best-row.score)<1e-12&&product*b.high[i]<=row.product+1e-12))return;
        }
        const r=rows[i],d=product*r.price;
        if(d*tail.low[i+1]>high+1e-10||d*tail.high[i+1]<low-1e-10||conflicts(r))continue;
        const s=score+r.weight,prob=p*r.leg.p;
        if(left===1){
          const odds=Math.round(100*(d-1));
          if(club && (d*prob<=1 || chosen.reduce((v,x)=>v*(x.leg.p-.03),1)*(r.leg.p-.03)*d<=1))continue;
          if(d+1e-10<low||odds>row.target+(club?200:24))continue;
          if(!row.legs||s>row.score+1e-12||(Math.abs(s-row.score)<1e-12&&d>row.product+1e-12)){
            const legs=chosen.map(x=>x.leg);legs.push(r.leg);
            Object.assign(row,{legs,score:s,odds,p:prob,product:d,ev:d*prob-1,book:r.leg.book,
              fair:Math.round(prob>=.5?-100*prob/(1-prob):100*(1-prob)/prob)});
          }
        }else{
          chosen.push(r);
          walk(i+1,left-1,d,s,prob,row,low,high);
          chosen.pop();
        }
      }
    }
    for(const row of result)for(let n=count||(club?3:2);n<=limit;n++){
      walk(0,n,1,0,1,row,1+row.target/100,1+(row.target+(club?200.5:24.5))/100);
    }
  }
  function rank(data,now=Date.now(),book='',count=0,club=false){
    const result=(club?[1000]:targets).map(target=>({target}));
    const today=day(now), stamp=Date.parse(data?.generated);
    if(!Number.isFinite(stamp)||stamp>now||data?.date!==today||!Array.isArray(data.legs))return result;
    const all=new Map(),dates=new Map();
    const onSlate=start=>{
      if(!dates.has(start))dates.set(start,day(start)===today);
      return dates.get(start);
    };
    for(const r of data.legs){
      if(!r||!['draftkings','fanduel','betmgm','onyx'].includes(r.book)||
        !r.game||!r.league||typeof r.player!=='string'||!r.player||!r.id||!r.team||!r.opponent||!r.market||r.team===r.opponent||
        !['Over','Under'].includes(r.side)||!(r.line>0&&r.line%1===.5)||
        !Number.isInteger(r.price)||Math.abs(r.price)<100||Math.abs(r.price)>=100000||
        !Number.isFinite(r.observed)||!Number.isFinite(r.until)||!Number.isFinite(r.score)||r.score<=0||
        r.until>r.observed+900000||!(r.observed<=stamp && now-r.observed<900000 && r.until>now && r.start>now)||
        !Number.isFinite(r.start)||!onSlate(r.start)||!Number.isFinite(r.p)||r.p<.54||r.p>=1||
        !(r.n>=8)||r.p*decimal(r.price)<=1||r.status!=='RESEARCH')continue;
      if(!all.has(r.book))all.set(r.book,new Map());
      const pool=all.get(r.book),id=identity(r);
      pool.set(id,pool.has(id)?null:r);
    }
    for(const [name,rows] of all){
      if(!book||name===book)search([...rows.values()].filter(Boolean),result,count,club);
    }
    for(const row of result)if(row.legs){
      const lower=row.legs.reduce((p,r)=>p*(r.p-.03),1);
      Object.assign(row,simulate(row.legs,club?100000:trials),{
        comparison:comparison(row.legs,all),
        minimum:Math.max(row.target,Math.ceil(100*(1/lower-1))),
        lowerEV:lower*row.product-1,
      });
    }
    return result;
  }
  // Scoped to one immutable snapshot. An expiry, start, clock rollback or
  // change of Eastern date invalidates every cached filter and comparison.
  function createView(data,club=false){
    const cache=new Map();
    const events=[...new Set(data.legs.flatMap(r=>r?[r.until,r.start,r.observed+900000]:[])
      .filter(Number.isFinite))].sort((a,b)=>a-b);
    const stamp=Date.parse(data.generated);
    let last=-Infinity,next=-Infinity,date;
    function get(now,book='',count=0,archive=false){
      const today=day(now);
      if(now<last||now>=next||date!==today||(last<stamp&&now>=stamp)){
        cache.clear();
        next=events.find(t=>t>now)??Infinity;
        date=today;
      }
      last=now;
      const key=[book,count,archive].join('|');
      if(!cache.has(key)){
        const source=archive?{...data,legs:data.legs.filter(r=>r&&r.start>now)}:data;
        cache.set(key,rank(source,archive?stamp:now,book,count,club));
      }
      return cache.get(key);
    }
    return {get,next:()=>next};
  }
  const api={rank,decimal,day,targets,createView};
  if(typeof module!=='undefined')module.exports=api;
  else root.Ladder=api;
})(globalThis);
