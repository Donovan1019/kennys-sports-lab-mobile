const assert=require('node:assert/strict');
global.Ladder=require('./ladder-engine');
const {dailyProps,auditSummary}=require('./daily-props');
const now=Date.now(),make=t=>({schema:1,date:Ladder.day(t),generated:new Date(t).toISOString(),coverage:[],legs:[]});
const today=make(now),old=make(now-86400000);
(async()=>{
 global.fetch=async path=>({ok:true,json:async()=>path.startsWith('.')?old:today});
 assert.equal(await dailyProps(),today);
 global.fetch=async()=>({ok:true,json:async()=>make(now+86400000)});
 assert.equal(await dailyProps(today),today);
 await assert.rejects(dailyProps());
 assert.match(auditSummary(['hit','miss','pending','DNP','push'].map(result=>({result})),false),/1\/2 hits.*1 pending.*2 DNP/);
})().catch(e=>{console.error(e);process.exitCode=1});
