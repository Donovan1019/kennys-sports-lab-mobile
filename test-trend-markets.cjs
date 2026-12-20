const assert=require('node:assert/strict');
const source=require('node:fs').readFileSync('trends.html','utf8');
const market={value:''};
const {risk,movements}=Function('market','stamp',source.slice(source.indexOf('function risk('),source.indexOf('function render('))+'; return {risk,movements}')(market,String);
const now=Date.UTC(2026,11,19),iso=ms=>new Date(now+ms).toISOString();
const row={event_id:'1',home:'A',away:'B',event_start:iso(60000),first_captured_at:iso(-900000),latest_captured_at:iso(-1000),bookmaker:'test',market:'totals',first_point:201,latest_point:204};
const check=(diff={},history=false,time=now)=>movements({core_market_movements:[{...row,...diff}]},time,history).length;
assert.equal(check(),1);
assert.equal(check({},true),0);
assert.equal(check({},true,now+60000),1);
for(const diff of [{latest_point:null},{latest_point:201},{latest_captured_at:iso(1)},{first_captured_at:iso(-1800000),latest_captured_at:iso(-900000)},{event_start:iso(0)}])
  assert.equal(check(diff),0);
market.value='Spread';
assert.equal(check(),0);
assert.match(risk({side:'Under',last:5,n:15,hits:10,role:{last:35,prior:30}}),/Last five.*Workload/);
