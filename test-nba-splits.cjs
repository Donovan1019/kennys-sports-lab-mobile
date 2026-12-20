const assert=require('node:assert/strict'),{parseBox}=require('./nba-splits.cjs');
const sides=['1','2'].map(id=>({team:{id,displayName:'Team '+id},score:'100',statistics:[{labels:['REB','AST','PTS'],athletes:Array.from({length:6},(_,i)=>({athlete:{id:id+i,displayName:'Player '+i,position:{abbreviation:'G'}},active:false,didNotPlay:i===5,stats:i===5?[]:['4','3','20']}))}]}));
const c={id:'11',date:'2026-12-01T12:00Z',competitors:sides,status:{type:{name:'STATUS_FINAL',completed:true}}};
const d={header:{competitions:[c]},boxscore:{players:sides}};
assert.deepEqual(parseBox(d,'11').teams[0].players[0].stats,[20,4,3]);
assert.equal(parseBox(d,'11').teams[0].players[5].out,true);
assert.equal(parseBox(d,'12'),undefined);
sides[0].score='98';assert.equal(parseBox(d,'11'),undefined);
