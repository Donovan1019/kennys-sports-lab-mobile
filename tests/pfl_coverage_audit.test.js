const assert=require('node:assert/strict');const {audit}=require('../scripts/pfl_coverage_audit');const b={id:'b1',status:'scheduled',scheduledRounds:3,fighters:[{slug:'a',name:'A'},{slug:'b',name:'B'}]};const r=audit({events:[{id:'e1',name:'Event',date:'2026-11-14',bouts:[b]}]},{events:[{id:'u1',date:'2026-11-14T00:00:00Z',name:'Event'}]});assert.equal(r.totalBouts,1);assert.equal(r.cross[0].ufcalendarMatches.length,1);assert.equal(r.bettingReady,false);assert.equal(r.issues.length,0);console.log('PFL coverage audit passed');
const past={...b,id:'past',status:'completed',resultTime:null};
const split=audit({events:[{bouts:[past,b]}]}, {events:[]});
assert.equal(split.historyWarnings.length,1);
assert.equal(split.issues.length,0);
assert.equal(split.bettingReady,false);
assert.equal(audit({events:[{bouts:[b,b]}]}, {events:[]}).issues.length,1);
