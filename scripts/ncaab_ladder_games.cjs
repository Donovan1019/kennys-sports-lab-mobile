// Replay earlier walk-forward score errors against the current pace/efficiency projection.
const {quotes,recent}=require('../matchup-markets.js');
const {day,decimal}=require('../ladder-engine.js');
const sport='basketball_ncaab';
function gameLegs(feed,calendar,ratings,replay,now){
  const today=day(now),legs=[];
  if(!recent(feed?.fetched_at,now)||ratings?.provider!=='espn-public'||!ratings.research_only||
    !recent(ratings.source_fetched_at,now,48*3600000)||replay?.source!=='espn-public'||
    !recent(replay.source_fetched_at,now,48*3600000))return legs;
  const season=Number(today.slice(0,4))+(today.slice(5,7)>='07'?1:0);
  if(ratings.coverage?.season!==season)return legs;
  const sample=(replay.evaluations||[]).filter(r=>r.season===season&&r.date<today&&
    ['away','home'].includes(r.a_location)&&[r.a_actual,r.a_pred,r.b_actual,r.b_pred].every(Number.isFinite));
  if(sample.length<200)return legs;
  const errors=sample.map(r=>{const a=r.a_actual-r.a_pred,b=r.b_actual-r.b_pred;return r.a_location==='home'?[a,b]:[b,a]});
  const slate=calendar?.current_slate||[];
  for(const g of slate){
    const start=Date.parse(g.event_start);
    if(!(start>now)||day(start)!==today)continue;
    const [home,away]=['home','away'].map(side=>ratings.coverage.teams?.[g.espn_team_ids?.[side]]);
    if(![home,away].every(t=>t&&t.games>=5&&t.last_game&&t.last_game<today&&[t.pace,t.off,t.def].every(Number.isFinite)))continue;
    const pace=(home.pace+away.pace)/2,h=pace*(home.off+away.def)/200,a=pace*(away.off+home.def)/200;
    const pairs=new Map();
    for(const q of quotes(slate,sport,String(g.event_id),start,feed,false,now)){
      if(!recent(q.updated_at,now)|| (q.market!=='h2h' && Math.abs(q.point)%1!==.5))continue;
      const key=JSON.stringify([q.bookmaker,q.market,q.description,Math.abs(q.point)]);
      if(!pairs.has(key))pairs.set(key,[]);
      pairs.get(key).push(q);
    }
    for(const pair of pairs.values()){
      if(pair.length!==2)continue;
      const [x,y]=pair;
      if(x.selection===y.selection || (x.market==='spreads'?x.point!==-y.point:x.point!==y.point))continue;
      const observed=Math.min(...pair.map(q=>Date.parse(q.updated_at)));
      for(const q of pair){
        const teamMarket=q.market==='spreads'||q.market==='h2h';
        const homeSide=(teamMarket?q.selection:q.description)===q.event.split(' @ ')[1];
        const team=homeSide?g.home:g.away,opponent=homeSide?g.away:g.home;
        const wins=[];
        for(const [he,ae] of errors){
          const hs=Math.round(h+he),as=Math.round(a+ae),score=homeSide?hs:as;
          const margin=(homeSide?hs-as:as-hs)+(q.point||0);
          if(q.market==='h2h'&&margin===0)continue;
          const value=q.market==='totals'?hs+as:score;
          wins.push(teamMarket?margin>0:q.selection==='Over'?value>q.point:value<q.point);
        }
        const n=wins.length;
        if(n<200)continue;
        const cost=1/decimal(q.price),marketP=cost/pair.reduce((sum,r)=>sum+1/decimal(r.price),0);
        const raw=(wins.filter(Boolean).length+1)/(n+2),p=(raw+marketP)/2;
        if(p<.54||p-.03<=cost)continue;
        const market={h2h:'Moneyline',spreads:'Spread',totals:'Game total',team_totals:'Team total'}[q.market];
        const label=teamMarket?team+(q.market==='h2h'?' ML':' '+(q.point>0?'+':'')+q.point):
          (q.market==='team_totals'?team+' ':'')+q.selection+' '+q.point;
        legs.push({kind:'game',league:'NCAAB',sport,game:g.event_id,start,event:g.away+' @ '+g.home,team,opponent,
          id:'game/'+g.event_id,player:label,market,side:q.selection,line:q.point,book:q.bookmaker,price:q.price,
          observed,until:Math.min(start,observed+900000),p,raw,marketP,cost,score:(p-.03)/cost,n,values:[],
          projection:q.market==='totals'?h+a:q.market==='team_totals'?(homeSide?h:a):(homeSide?h-a:a-h),
          historyAt:ratings.source_fetched_at,status:'RESEARCH'});
      }
    }
  }
  return legs;
}
module.exports={gameLegs};
