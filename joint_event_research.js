/* Joint event research: empirical aligned simulation outcomes, no independence assumption. */
(function(root){
"use strict";
function analyze(events){
 if(!Array.isArray(events)||events.length<2) return {status:"UNAVAILABLE",reason:"At least two aligned event series required"};
 const n=events[0]?.outcomes?.length;
 if(!Number.isInteger(n)||n<10000) return {status:"UNAVAILABLE",reason:"10,000 aligned simulations required"};
 const ids=new Set();
 const scenario=events[0].scenarioId;
 for(const e of events){
  if(!scenario||e.scenarioId!==scenario||!e.id||ids.has(e.id)||!Array.isArray(e.outcomes)||e.outcomes.length!==n||e.outcomes.some(x=>x!==0&&x!==1)) return {status:"UNVERIFIED",reason:"Invalid or unaligned simulation inputs"};
  ids.add(e.id);
 }
 const marginal=events.map(e=>e.outcomes.reduce((a,b)=>a+b,0)/n);
 let hits=0;
 for(let i=0;i<n;i++) if(events.every(e=>e.outcomes[i]===1)) hits++;
 const p=hits/n,z=1.96,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;
 const pairs=[];
 for(let i=0;i<events.length;i++) for(let j=i+1;j<events.length;j++){
  let both=0;for(let k=0;k<n;k++)both+=events[i].outcomes[k]*events[j].outcomes[k];
  const a=marginal[i],b=marginal[j],den=Math.sqrt(a*(1-a)*b*(1-b));
  pairs.push({a:events[i].id,b:events[j].id,correlation:den?(both/n-a*b)/den:null});
 }
 return {status:"COMPLETE",simulations:n,jointProbability:p,marginal,pairs,independenceBenchmark:marginal.reduce((a,b)=>a*b,1),monteCarloInterval:[Math.max(0,c-h),Math.min(1,c+h)],note:"Interval assumes independent simulation draws; excludes model uncertainty."};
}
function grade(records){
 const valid=records.filter(r=>Number.isFinite(r.probability)&&r.probability>=0&&r.probability<=1&&(r.outcome===0||r.outcome===1));
 return {count:valid.length,brier:valid.length?valid.reduce((s,r)=>s+(r.probability-r.outcome)**2,0)/valid.length:null};
}
const api={analyze,grade};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.JointEventResearch=api;
})(typeof globalThis!=="undefined"?globalThis:this);
