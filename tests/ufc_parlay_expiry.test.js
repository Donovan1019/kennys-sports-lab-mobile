'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function render(oddsAvailable) {
  let now = Date.parse('2026-12-26T18:00:00Z');
  const stamp = offset => new Date(now + offset).toISOString();
  const fights = ['1','2'].map(id => ({
    id, red: 'Red '+id, blue: 'Blue '+id, start_time: stamp(3600000)
  }));
  const card = {generated_at:stamp(0), fights};
  const feed = {sport:'mma_mixed_martial_arts', status:'ok', source:'the-odds-api-v4',
    fetched_at:stamp(0), odds:fights.flatMap(f => [f.red,f.blue].map(selection => ({
      event_id:f.id, event:f.red+' vs '+f.blue, selection, market:'h2h', bookmaker:'draftkings',
      price:-110, updated_at:stamp(-890000), commence_time:f.start_time
    })))};
  const element = () => ({children:[],style:{},value:'2',append(...x){this.children.push(...x)},
    replaceChildren(){this.children=[]},addEventListener(){},setAttribute(){}});
  const nodes = {};
  let expire;
  const context = { Date:class extends Date {static now(){return now}}, window:{addEventListener(){}},
    setTimeout(fn,delay){expire={fn,delay}},clearTimeout(){},setInterval(){},
    document:{createElement:element,addEventListener(){},getElementById(id){return nodes[id]??=element()}},
    fetch:async path => {
      const data=path.includes('ufc_research.json')?card:path.includes('mma_mixed')&&oddsAvailable?feed:null;
      return {ok:!!data,status:data?200:503,json:async()=>data};
    }
  };
  vm.runInNewContext(fs.readFileSync('combat-card.js','utf8'),context);
  vm.runInNewContext(fs.readFileSync('ufc_ml_parlays.js','utf8'),context);
  await new Promise(resolve=>setImmediate(resolve));
  return {nodes,expire:()=>{assert.equal(expire.delay,10000);now+=expire.delay;expire.fn()}};
}
test('open parlay expires when the older quote reaches fifteen minutes',async()=>{
  const result=await render(true);
  const content=()=>JSON.stringify(result.nodes['ufc-ml-results'].children);
  assert.match(content(),/Illustrative combined quoted odds/);
  result.expire();
  assert.doesNotMatch(content(),/Illustrative combined quoted odds/);
});
test('missing sportsbook snapshot reports the feed outage',async()=>{
  const result=await render(false);
  assert.match(result.nodes['ufc-ml-status'].textContent,/sportsbook feed unavailable/);
});
