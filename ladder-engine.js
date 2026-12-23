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
  const version='3.0';
  function recordedVersion(record){
    if(record.modelVersion)return record.modelVersion;
    if(record.generated==='2026-12-19T22:53:42.425Z')return '1.0';
    return 'Unversioned';
  }
  function pressure(r){
    const sign=r.side==='Over'?1:-1;
    const values=Array.isArray(r.values)?r.values.filter(Number.isFinite):[];
    const margins=values.map(v=>sign*(v-r.line));
    const wins=margins.filter(v=>v>0);
    const narrow=wins.filter(v=>v<=.5).length;
    const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
    const out={n:values.length,wins:wins.length,narrow,margin:mean(margins),winMargin:mean(wins)};
    if(r.league!=='NBA'||r.role?.unit!=='Minutes'||!Number.isFinite(r.projection)||r.projection<0||
      !Number.isFinite(r.role.last)||r.role.last<=5)return out;
    // Older snapshots have no paired minutes. Reconstruct the weighted mean only for display.
    const exact=Number.isFinite(r.sampleMinutes)&&r.sampleMinutes>0;
    const base=exact?r.sampleMinutes:(r.role.last*5+r.role.prior*(r.n-5))/r.n;
    if(!Number.isFinite(base)||base<=0)return out;
    const at=change=>r.projection*(r.role.last+change)/base;
    const adverse=at(-3*sign);
    return {...out,exact,minus3:at(-3),minus5:at(-5),plus3:at(3),plus5:at(5),
      fragile:sign*(adverse-r.line)<=0};
  }
  function weakest(legs){
    const min=Math.min(...legs.map(r=>r.p));
    return legs.filter(r=>r.p===min);
  }
  function easierLines(ticket,pool,club){
    return ticket.legs.map((leg,index)=>{
      const alternatives=[];
      for(const alt of pool){
        if(!alt||leg.kind==='game'||alt.book!==leg.book||identity({...alt,line:leg.line})!==identity(leg)||
          !(leg.side==='Over'?alt.line<leg.line:alt.line>leg.line))continue;
        const product=ticket.product/decimal(leg.price)*decimal(alt.price);
        const p=ticket.p/leg.p*alt.p;
        const stress=ticket.legs.reduce((v,r,i)=>v*((index===i?alt:r).p-.03),1);
        const odds=Math.round((product-1)*100);
        const roi=stress*product-1;
        const fits=product>=1+ticket.target/100&&odds<=(club?clubLimits.ceiling:ticket.target+24)&&
          stress*Math.min(product,1+odds/100)>=1+(club?clubLimits.minStressROI:0);
        alternatives.push({line:alt.line,price:alt.price,odds,p,roi,fits,until:alt.until});
      }
      return alternatives.sort((a,b)=>Number(b.fits)-Number(a.fits)||b.roi-a.roi);
    });
  }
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
  // Club-only screen. Keep the shared feed and lower Ladder rungs unchanged.
  const clubLimits={min:3,max:5,ceiling:1100,minStressROI:.05,lockMs:5*60000};
  function screenClub(r,now){
    if(r.kind==='game' && r.league==='NCAAB'){
      if(r.n<200 || !Number.isFinite(r.raw) || !Number.isFinite(r.marketP) || Math.abs(r.p-(r.raw+r.marketP)/2)>1e-8 ||
         r.p-.03<=1/decimal(r.price))return 'Game market evidence';
      return r;
    }
    const {n,hits,values,role,marketP}=r;
    const hit=v=>r.side==='Over'?v>r.line:v<r.line;
    if(!Number.isInteger(n)||n<16||n>20||!Number.isInteger(hits)||hits>n||hits/n<.70||
       !Array.isArray(values)||values.length!==10||!values.every(v=>Number.isFinite(v)&&v>=0)||
       r.last!==values.slice(0,5).filter(hit).length||r.last<4||
       !Number.isFinite(r.projection)||!hit(r.projection))return 'Form';
    const check=pressure(r);
    if(check.exact&&check.fragile&&check.wins>=8&&check.narrow*2>=check.wins)return 'Thin margin and minutes risk';
    const ten=values.filter(hit).length;
    if(ten<8||hits<ten||hits>ten+n-10)return 'Form';
    if((hits-ten)/(n-10)<.60)return 'Earlier games';
    const recent=(value,ms)=>Date.parse(value)<=now&&now-Date.parse(value)<=ms;
    if(!recent(r.historyAt,48*3600000))return 'Game logs';
    if(r.league==='NBA'){
      if(!['Reported available','Not listed on submitted report'].includes(r.available)||
         !r.official?.startsWith?.('https://ak-static.cms.nba.com/referee/injury/Injury-Report_')||
         !recent(r.officialAt,3600000))return 'NBA report';
      if(!Array.isArray(r.rotation))return 'Missing teammate check';
      if(r.rotation.length)return 'Rotation risk';
    }else if(!recent(r.screenAt,1800000))return 'Injury screen';
    const stable=x=>Number.isFinite(x?.last)&&Number.isFinite(x?.prior)&&x.prior>0&&
      Math.abs(x.last/x.prior-1)<=.20;
    if(r.league==='NHL'){
      if(!stable(r.ice))return 'Ice time';
    }else if(!stable(role))return 'Workload';
    if(r.market==='Threes'&&!stable(r.attempts))return 'Three-point attempts';
    // Limit the influence of short histories discovered by screening many players.
    // This is a conservative assumption, not a fitted or calibrated probability.
    const cost=1/decimal(r.price),history=(hits+2)/(n+4);
    if(!Number.isFinite(marketP)||marketP<=0||marketP>cost+1e-9||cost/marketP>1.2+1e-9||
       Math.abs(history-r.p)>1e-8||history-marketP>.19)return 'Market evidence';
    const p=(n*history+20*marketP)/(n+20);
    if(p-.03<=cost)return 'Price after stress';
    return {...r,historyP:history,cost,p,ten,score:(p-.03)/cost};
  }
  // Search the complete book. Ignoring conflicts in the bounds can only
  // overestimate the score range or widen the possible price range.
  function search(pool,result,count,club=false){
    const rows=pool.map(r=>({
      leg:r,price:decimal(r.price),weight:Math.log(r.score),game:r.league+'|'+r.game,
      team:r.league+'|'+r.team,opponent:r.league+'|'+r.opponent,name:r.player.toLowerCase()
    })).sort((a,b)=>b.weight-a.weight||b.price-a.price);
    const limit=Math.min(count||(club?clubLimits.max:4),rows.length);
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
        if(row.near){
          // Once a closer ticket exists, prune prices further away on either side.
          const gap=row.gap??100;
          if(product*b.low[i]>1+(clubLimits.ceiling+gap+.5)/100+1e-10||
             product*b.high[i]<1+(1000-gap-.5)/100-1e-10)return;
        }else if(row.legs){
          const best=score+b.score[i];
          if(best<row.score-1e-12||(Math.abs(best-row.score)<1e-12&&product*b.high[i]<=row.product+1e-12))return;
        }
        const r=rows[i],d=product*r.price;
        if(d*tail.low[i+1]>high+1e-10||d*tail.high[i+1]<low-1e-10||conflicts(r))continue;
        const s=score+r.weight,prob=p*r.leg.p;
        if(left===1){
          const odds=Math.round(100*(d-1));
          // Club scores add log returns. Use the quoted whole American price for the floor.
          if(club && Math.exp(s)*Math.min(1,(1+odds/100)/d)<1+clubLimits.minStressROI)continue;
          if(row.near){
            const gap=Math.max(1000-odds,odds-clubLimits.ceiling);
            if(gap<=0||gap>100||gap>(row.gap??100))continue;
            if(row.gap===undefined||gap<row.gap){row.gap=gap;row.score=-Infinity}
          }else if(d+1e-10<low||odds>(club?clubLimits.ceiling:row.target+24))continue;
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
    for(const row of result)for(let n=count||(club?clubLimits.min:2);n<=limit;n++){
      if(row.near)walk(0,n,1,0,1,row,9.995,13.005);
      else walk(0,n,1,0,1,row,1+row.target/100,1+((club?clubLimits.ceiling:row.target+24)+.5)/100);
    }
  }
  // Compare disjoint windows at this exact line, never add the split to the sample.
  function trendNote(r,now){
    const {values,n,hits,line,side,vs}=r;
    const age=now-Date.parse(r.historyAt);
    if(!(age>=0&&age<=48*3600000)||!Array.isArray(values)||values.length<5||
       values.length!==Math.min(n,10)||!Number.isInteger(n)||!Number.isInteger(hits)||
       !values.every(v=>Number.isInteger(v)&&v>=0)||!['Over','Under'].includes(side)||
       !(line>0&&line%1===.5))return '';
    const flags=values.map(v=>side==='Over'?v>line:v<line);
    const recent=flags.slice(0,5).filter(Boolean).length;
    const total=flags.filter(Boolean).length;
    if(recent!==r.last||hits<total||hits>total+n-values.length)return '';
    const run=flags.findIndex(v=>v!==flags[0]);
    const prior=n-5, earlier=hits-recent;
    const notes=[(run<0?flags.length+'+':run)+(flags[0]?' in a row hit':' in a row missed')+
      ' · '+recent+'/5 recent · '+total+'/'+flags.length+' in latest games'];
    if(prior>=5){
      const gap=recent/5-earlier/prior;
      notes.push(earlier+'/'+prior+' before the last five'+(Math.abs(gap)>=.2-1e-9?
        ' · Recent hit rate '+(gap>0?'up ':'down ')+Math.round(Math.abs(gap)*100)+' pts':''));
    }
    if(vs&&Number.isInteger(vs.n)&&vs.n>0&&vs.n<=n&&Number.isInteger(vs.hits)&&
       vs.hits>=0&&vs.hits<=Math.min(hits,vs.n)&&vs.n-vs.hits<=n-hits)
      notes.push(vs.hits+'/'+vs.n+' vs '+r.opponent+(vs.n<5?' (small sample)':''));
    const w=r.ice||r.role;
    if(w&&Number.isFinite(w.last)&&Number.isFinite(w.prior)&&w.prior>0&&w.last>=0){
      const change=Math.round(100*(w.last/w.prior-1));
      if(Math.abs(change)>=10)notes.push((r.ice?'Ice time':w.unit)+' '+(change>0?'+':'')+change+'% vs prior workload');
    }
    return notes.join(' • ');
  }
  function rank(data,now=Date.now(),book='',count=0,club=false){
    const result=(club?[1000]:targets).map(target=>({target}));
    if(club&&count!==0&&(!Number.isInteger(count)||count<clubLimits.min||count>clubLimits.max))return result;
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
        (!(r.kind==='game'&&r.league==='NCAAB') && (!['Over','Under'].includes(r.side)||!(r.line>0&&r.line%1===.5)))||
        !Number.isInteger(r.price)||Math.abs(r.price)<100||Math.abs(r.price)>=100000||
        !Number.isFinite(r.observed)||!Number.isFinite(r.until)||!Number.isFinite(r.score)||r.score<=0||
        r.until>r.observed+900000||!(r.observed<=stamp && now-r.observed<900000 && r.until>now && r.start>now+(club?clubLimits.lockMs:0))||
        !Number.isFinite(r.start)||!onSlate(r.start)||!Number.isFinite(r.p)||r.p<.54||r.p>=1||
        !(r.n>=8)||r.p*decimal(r.price)<=1||r.status!=='RESEARCH')continue;
      if(!all.has(r.book))all.set(r.book,new Map());
      const pool=all.get(r.book),id=identity(r);
      pool.set(id,pool.has(id)?null:r);
    }
    if(club){
      const audit={eligible:0,rejected:{},byLeague:{},rotation:{}};
      result[0].audit=audit;
      for(const [name,rows] of all)for(const [id,r] of rows){
        const checked=r?screenClub(r,now):'Duplicate quote';
        const ok=typeof checked!=='string';
        rows.set(id,ok?checked:null);
        if(book&&name!==book)continue;
        if(checked==='Rotation risk')audit.rotation[r.team]=r.rotation;
        if(ok){
          audit.eligible++;
          audit.byLeague[r.league]=(audit.byLeague[r.league]||0)+1;
        }else audit.rejected[checked]=(audit.rejected[checked]||0)+1;
      }
    }
    const trends=[],poolCounts=[];
    for(const [name,rows] of all){
      if(book&&name!==book)continue;
      const pool=[...rows.values()].filter(Boolean);
      poolCounts.push({book:name,games:new Set(pool.map(r=>r.game)).size,props:pool.filter(r=>r.kind!=='game').length,
        gameMarkets:pool.filter(r=>r.kind==='game').length});
      for(const r of pool){
        const note=trendNote(r,now);
        if(note&&(r.last>=4||r.last<=1))trends.push({r,note});
      }
      search(pool,result,count,club);
    }
    Object.defineProperty(result,'poolCounts',{value:poolCounts});
    Object.defineProperty(result,'trends',{value:trends.sort((a,b)=>a.r.start-b.r.start)});
    // Keep out-of-range research off the official ticket and out of paper grading.
    if(club&&!result[0].legs){
      const candidate={target:1000,near:true};
      for(const [name,rows] of all){
        if(!book||name===book)search([...rows.values()].filter(Boolean),[candidate],count,true);
      }
      if(candidate.legs){
        Object.assign(candidate,simulate(candidate.legs,100000),{lowerEV:Math.exp(candidate.score)-1});
        result[0].nearMiss=candidate;
      }
    }
    for(const row of result)if(row.legs){
      const lower=row.legs.reduce((p,r)=>p*(r.p-.03),1);
      Object.assign(row,simulate(row.legs,club?100000:trials),{
        alternatives:easierLines(row,[...all.get(row.book).values()],club),
        comparison:comparison(row.legs,all),
        minimum:Math.max(row.target,Math.ceil(100*((club?1+clubLimits.minStressROI:1)/lower-1))),
        lowerEV:lower*row.product-1,
      });
    }
    return result;
  }
  // Scoped to one immutable snapshot. An expiry, start, clock rollback or
  // change of Eastern date invalidates every cached filter and comparison.
  function createView(data,club=false){
    const cache=new Map();
    const events=[...new Set(data.legs.flatMap(r=>r?[r.until,r.start,r.observed+900000,
      ...(club?[r.start-clubLimits.lockMs,Date.parse(r.historyAt)+48*3600000+1, r.league==='NBA'?
        Date.parse(r.officialAt)+3600000+1:Date.parse(r.screenAt)+1800000+1]:[])]:[])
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
        const source=archive&&!club?{...data,legs:data.legs.filter(r=>r&&r.start>now)}:data;
        cache.set(key,rank(source,archive&&!club?stamp:now,book,count,club));
      }
      return cache.get(key);
    }
    return {get,next:()=>next};
  }
  const api={version,recordedVersion,pressure,weakest,easierLines,trendNote,rank,decimal,day,targets,createView,clubLimits,screenClub};
  if(typeof module!=='undefined')module.exports=api;
  else root.Ladder=api;
})(globalThis);
