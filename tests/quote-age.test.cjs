const test=require('node:test'),assert=require('node:assert/strict');
const {quoteState,priceFloor}=require('../daily-props.js');
test('research changes on exact age boundaries and ends at tip',()=>{
  const r={observed:0,until:900000,start:30000000};
  assert.deepEqual([0,899999,900000,3600000,21600000].map(t=>quoteState(r,t).label),
    ['Fresh odds','Fresh odds','Recheck odds','Updated prices needed','Research only']);
  assert.equal(quoteState(r,21600000).next,r.start);
  assert.equal(priceFloor([{p:.63}]),-150);
  assert.equal(priceFloor([{p:.63},{p:.63}],1000,.05),1000);
});
