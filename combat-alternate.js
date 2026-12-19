/* The static site receives rendered matchup panels only. Validate again at display time. */
(()=>{
 'use strict';
 const C=window.KSLCombat;
 const clock=t=>new Date(t).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:'America/New_York'})+' ET';
 const norm=s=>String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 function lookup(f,now=Date.now()){
   const template=document.getElementById('combat-source');
   if(!template||!C.fresh(template.dataset.checked,now))return null;
   const names=f.fighters?.map(x=>x.name)||[f.red,f.blue];
   const day=f.date||C.day(C.stamp(f.start_time));
   const row=[...template.content.children].find(x=>x.dataset.bout===String(f.id));
   if(!row||row.dataset.day!==day||row.dataset.left!==norm(names[0])||row.dataset.right!==norm(names[1]))return null;
   if(row.dataset.conflict)return row;
   const t=C.stamp(row.dataset.start);
   if(!Number.isFinite(t)||f.start_time&&Math.abs(C.stamp(f.start_time)-t)>90*60000)return null;
   return row;
 }
 function view(f,market='all',now=Date.now()){
   const row=lookup(f,now);
   if(!row)return null;
   const panel=row.cloneNode(true);
   if(panel.dataset.conflict)return panel;
   const t=C.stamp(panel.dataset.start), upcoming=t>now;
   if(!upcoming)panel.querySelector('.fight-model')?.remove();
   const caption=panel.querySelector('.fight-segment');
   caption.textContent='FighterAPI · '+clock(t)+(upcoming?' segment start':' · segment started, fight status unconfirmed');
   for(const quote of panel.querySelectorAll('.fight-price')){
     const at=C.stamp(quote.dataset.at);
     if(!upcoming||!C.fresh(quote.dataset.at,now)||at>=t||market!=='all'&&market!==quote.dataset.kind){
       quote.remove();continue;
     }
     const recent=C.fresh(quote.dataset.at,now,15);
     quote.classList.toggle('is-recent',recent);
     quote.querySelector('.fight-stamp').textContent=(recent?'Recent reference · ':'Saved · stale · ')+clock(at);
   }
   if(upcoming&&!panel.querySelector('.fight-price'))caption.textContent+=' · no matching price';
   return panel;
 }
 function summary(fights){
   const el=document.getElementById('fight-sources');
   if(!el)return;
   let matched=0,conflicts=0,ml=0,totals=0,recent=0,models=0;
   const now=Date.now();
   for(const f of fights){
     const panel=view(f,'all',now);
     if(!panel)continue;
     if(panel.dataset.conflict){conflicts++;continue}
     matched++;if(panel.querySelector('.fight-model'))models++;
     ml+=panel.querySelectorAll('[data-kind="ml"]').length;
     totals+=panel.querySelectorAll('[data-kind="total"]').length;
     recent+=panel.querySelectorAll('.is-recent').length;
   }
   const tpl=document.getElementById('combat-source');
   const header=document.createElement('strong'),counts=document.createElement('span'),text=document.createElement('small');
   header.textContent='FighterAPI · '+matched+'/'+fights.length+' matched'+(conflicts?' · '+conflicts+' conflicts':'');
   counts.textContent=(models?models+' model comparisons · ':'')+ml+' moneyline pairs · '+totals+' totals · '+recent+' under 15 min';
   text.textContent=matched?'Checked '+clock(tpl.dataset.checked)+' · Reference only. No-vig percentages reflect the market. Saved prices are excluded from picks.':'No matching alternate data in the last 24 hours. Primary coverage is shown below.';
   el.replaceChildren(header,counts,text);
 }
 window.KSLCombatDisplay={lookup,view,summary};
})();
