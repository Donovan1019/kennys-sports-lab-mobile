const screen=require('./trend-screen'),assert=require('node:assert/strict');
const generated='2026-12-19T18:00Z';
const games=Array.from({length:10},(_,i)=>({date:'2026-12-'+(18-i).toString().padStart(2,'0')+'T14:00Z',id:i,teams:[
 {name:'A',players:[{id:'1',pos:'G',stats:[i<5?5:20,0,0]},{id:'2',name:'Mate',...i<5?{out:true}:{stats:[10,0,0]}}]},
 {name:'B',players:[{id:'3',pos:'G',stats:[15,0,0]}]}]}));
const r={league:'NBA',team:'A',id:'nba/1',market:'Points',opponent:'B',line:10.5,side:'Over',rotation:['Mate · Out · role unverified'],officialAt:generated,official:'https://ak-static.cms.nba.com/report'};
const run=()=>screen({generated,legs:[r]},{generated,games}).legs[0];
assert.match(run().splitFlag,/Lower hit rate/);
assert.equal(screen({generated,legs:[r]},{generated:'2026-12-20',games}),null);
games[0].teams[0].players.pop();
assert.equal(run().splitFlag,undefined);
