const {test}=require('node:test');
const assert=require('node:assert/strict');
const {rank,createView,day}=require('../ladder-engine.js');
const now=Date.parse('2026-12-18T17:00:00Z');
const leg=(i,price,score=.7)=>({league:'NBA',game:'game'+i,player:'Name '+i,id:'p'+i,
  team:'H'+i,opponent:'A'+i,line:17.5,market:'Points',side:'Over',price,
  book:'fanduel',start:now+3600000,until:now+900000,observed:now,p:.85,n:20,score,status:'RESEARCH'});
const sample=legs=>({schema:1,date:day(now),generated:new Date(now).toISOString(),legs});

// Independent enumeration for eligible feeds. The only price shortcut is
// stopping when the next (and every more expensive) product is already too high.
function enumerate(legs){
  const best=new Map();
  const price=r=>r.price>0?(100+r.price)/100:(100-r.price)/-r.price;
  const rows=[...legs].sort((x,y)=>price(x)-price(y));
  let tested=0;
  function visit(first,selected,d,score){
    for(let i=first;i<rows.length;i++){
      const r=rows[i],factor=d*price(r);
      if(factor>4.25)break;
      if(selected.some(x=>x.id===r.id||x.player.toLowerCase()===r.player.toLowerCase()||
        (x.league===r.league&&(x.game===r.game||[x.team,x.opponent].some(t=>t===r.team||t===r.opponent)))))continue;
      const n=selected.length+1,weight=score*r.score;
      if(n>=2){
        tested++;
        const american=100*(factor-1),target=Math.floor((american+1e-8)/100)*100;
        if([100,200,300].includes(target)&&Math.round(american)<target+25){
          for(const count of [n,0]){
            const k=count+'-'+target,prev=best.get(k);
            if(!prev||weight>prev.weight+1e-12||(Math.abs(weight-prev.weight)<1e-12&&factor>prev.factor))
              best.set(k,{weight,factor});
          }
        }
      }
      if(n<4)visit(i+1,selected.concat(r),factor,weight);
    }
  }
  visit(0,[],1,1);
  return {best,tested};
}
function verify(data,clock){
  let tested=0;
  for(const book of new Set(data.legs.map(r=>r.book))){
    const eligible=data.legs.filter(r=>r.book===book&&r.until>clock&&r.start>clock);
    const scan=enumerate(eligible);tested+=scan.tested;
    for(const size of [0,2,3,4]){
      for(const ticket of rank(data,clock,book,size)){
        const expected=scan.best.get(size+'-'+ticket.target);
        assert.equal(!!ticket.legs,!!expected);
        if(!expected)continue;
        assert.ok(Math.abs(expected.weight-Math.exp(ticket.score))<1e-10);
        assert.ok(Math.abs(expected.factor-ticket.product)<1e-10);
      }
    }
  }
  return tested;
}
test('includes a nineteenth game and a sixth price band when required',()=>{
  const rows=Array.from({length:18},(_,i)=>leg(i,-100,.75));
  rows[0]=leg(0,-240,.77);
  const view=rank(sample(rows.concat(leg(19,-240,.60))),now);
  assert.equal(view[0].odds,101);
  const wide=[-100,-110,-125,-140,-160,-240].map((p,i)=>({...leg(2,p,.8-i*.01),line:i+.5}));
  assert.equal(rank(sample(wide.concat(leg(3,-240))),now)[0].odds,101);
});
test('ranking matches independent enumeration for each target, size and book',()=>{
  let seed=291;
  const rnd=n=>((seed=Math.imul(seed,1664525)+1013904223>>>0)%n);
  const inputs=Array.from({length:45},(_,i)=>({...leg(i,-100-rnd(370),.48+rnd(30)/100),
    game:'game'+rnd(12),team:'team'+rnd(15),book:i%3?'draftkings':'fanduel'}));
  assert.ok(verify(sample(inputs),now)>100);
});
test('cache expires with lines, games and ET date, including clock rollback',()=>{
  const a=leg(1,-240),b=leg(2,-240),c=leg(3,-235,.6);
  a.until=a.start=now+2000;
  const v=createView(sample([a,b,c]));
  const initial=v.get(now);
  assert.equal(initial[0].odds,101);
  assert.strictEqual(initial,v.get(now+1999));
  assert.equal(v.get(now+2000)[0].odds,102);
  assert.ok(!v.get(now+2000)[0].legs.some(r=>r.id===a.id));
  assert.equal(v.get(now+900000).some(t=>t.legs),false);
  assert.ok(v.get(now+900000,'',0,true)[0].legs);
  assert.equal(v.get(now+900000,'',0,true)[0].legs.some(r=>r.id===a.id),false);
  assert.equal(v.get(now+86400000).some(t=>t.legs),false);
  assert.deepEqual(v.get(now),initial);
});
test('real published feed replay when present',()=>{
  const fs=require('node:fs');
  if(!fs.existsSync('feed/ladder_up.json'))return;
  const data=JSON.parse(fs.readFileSync('feed/ladder_up.json'));
  const stamp=Date.parse(data.generated);
  const tested=verify(data,stamp);
  console.log('Exhaustive replay',data.legs.length,'lines,',tested,'combinations');
});
