const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../live-model.js'),{snapshot}=require('../scripts/live-board.cjs');
test('exact game, team and player join rejects ambiguous identities and wrong events',()=>{
  const g={start:1000,home:'A',away:'B',homeId:'ha'},r={player:'Test',playerId:'id',teamId:'ha'},p={player:'Test',team:'A'};
  assert.equal(M.join(g,g,r,[p]),p);
  assert.equal(M.join(g,g,r,[p,p]),undefined);
  assert.equal(M.join(g,g,r,[{...p,team:'B'}]),undefined);
  assert.equal(M.join(g,{...g,start:900000},r,[p]),undefined);
});
test('basketball rates require time and history, and stress the requested side',()=>{
  const c=M.clock('NBA',{period:2,clock:0,type:{shortDetail:'Halftime'}}),p={stats:{Minutes:16,Points:12}};
  assert.equal(c.remaining,24);assert.equal(c.half,true);
  assert.equal(M.project(p,'Points',c,null,[]),undefined);
  const logs=Array(12).fill({v:24,m:32}),model=M.project(p,'Points',c,logs,[]);
  assert.equal(model.finish,24);
  assert.ok(M.project(p,'Points',c,logs,['Foul trouble']).finish<24);
  const a=M.simulate(model,23.5,'over'),b=M.simulate(model,23.5,'under');
  assert.equal(a.p+b.p,1);assert.equal(a.n,20000);assert.ok(a.stress<a.p&&b.stress<b.p);
  assert.equal(M.simulate(model,11.5,'over'),undefined);
  assert.equal(M.grade(null,12.5,'under'),'Pending');
  assert.equal(M.grade(10,12.5,'under'),'Hit');
});
test('live alt lines require individual availability and timestamps and retain period totals',()=>{
  const t=Date.now(),at=new Date(t-1000).toISOString(),alt={available:true,odds:'-180',overUnder:3.5,lastUpdatedAt:at};
  const event={eventID:'1',leagueID:'NBA',status:{started:true,startsAt:new Date(t-600000).toISOString()},teams:{home:{names:{long:'A'}},away:{names:{long:'B'}}},
    players:{p:{name:'Test'}},results:{'2q':{p:{points:2}}},odds:{a:{periodID:'2q',statID:'points',statEntityID:'p',sideID:'over',betTypeID:'ou',
      byBookmaker:{draftkings:{...alt,overUnder:5.5,altLines:[alt,{...alt,available:false},{...alt,lastUpdatedAt:null}]}}}}};
  const rows=snapshot([event],'NBA',t).games[0].lines;
  assert.equal(rows.length,2);assert.equal(rows[1].actual,2);assert.equal(rows[1].alternate,true);
  assert.equal(rows[1].line,3.5);
});
test('period projection uses only matching totals and rejects finished quarters',()=>{
  const c=M.clock('NBA',{period:3,clock:360,type:{}}),model={left:12,rate:1};
  assert.equal(M.periodEstimate(c,'2q',model,9),undefined);
  assert.equal(M.periodEstimate(c,'3q',model,null),undefined);
  assert.equal(M.periodEstimate(c,'3q',model,2),6);
  assert.equal(M.periodEstimate(c,'4q',model,1),undefined);
});
test('opportunity share excludes the opponent and unknown volume',()=>{
  const p={teamId:'a',stats:{Targets:4}};
  assert.deepEqual(M.opportunities([p,{teamId:'b',stats:{Targets:6}}],p),[]);
  assert.equal(M.opportunities([p,{teamId:'a',stats:{Targets:6}}],p)[0].share,.4);
});
