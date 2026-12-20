const grade=require('./settle-nba.cjs'),assert=require('node:assert/strict');
const box={id:'12',date:'2026-12-20T01:00Z',teams:[{name:'A',players:[{id:'44',name:'Player',stats:[9,6,2]}]},{name:'B'}]};
const leg={game:'espn-12',start:Date.parse(box.date),observed:Date.parse(box.date)-5000,id:'nba/44',team:'A',event:'A @ B',player:'Player',market:'Points + Rebounds',line:14.5,side:'Over'};
const run=changes=>{const l={...leg,...changes};grade(l,box,'2026-12-19');return l.result};
assert.equal(run({}),'W');assert.equal(run({side:'Under'}),'L');
for(const change of [{line:15},{id:'nba/9'},{event:'A @ C'},{game:'espn-13'},{market:'Threes'}])assert.equal(run(change),undefined);
box.teams[0].players[0].out=true;assert.equal(run({}),undefined);
