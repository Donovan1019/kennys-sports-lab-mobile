const {nbaCompare}=require('./nba-research');
const assert=require('node:assert/strict');
const game=(id,mate)=>({id,teams:[{id:'a',players:[{id:'p',stats:[20,3,4]},mate]},{id:'b',players:[{pos:'PG',stats:[12,4,3]},{pos:'SG',stats:[7,1,0]},{pos:'C',stats:[8,5,0]}]}]});
const d=game(1,{id:'m',out:true});
const games=[d,d,game(2,{id:'m',stats:[12,1,4]}),game(3,{id:'other',out:true})];
assert.deepEqual(nbaCompare(games,'a','p','m',0,'G'),{played:[20],missed:[20],defense:[19,19,19]});
assert.deepEqual(nbaCompare(games,'a','p','m',1,'C').defense,[5,5,5]);
