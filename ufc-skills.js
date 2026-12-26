'use strict';
(async function () {
  const get = id => document.getElementById(id);
  const element = (tag, value) => Object.assign(document.createElement(tag), {textContent:value});
  const options = (id, values) => get(id).replaceChildren(...values.map(v=>new Option(v,v)));
  const response = await fetch('./feed/ufc_skill_ratings.json');
  if (!response.ok) throw Error('ratings feed unavailable');
  const data = await response.json();
  const units = ['attempts','opponent attempts','attempts','seconds','opponent attempts','seconds','landed strikes','late minutes'];
  const rateUnits = ['%','%','%',' / 15 min','%','%',' / 100',' attempts/min'];
  const aged = end => (Date.now()-Date.parse(end))/86400000 > 365 ? ' · last observed over a year ago' : '';
  let division;
  function compare() {
    const own = get('mode').selectedIndex===2;
    const left = division.find(x=>x.name===get('left').value);
    const right = own ? left : division.find(x=>x.name===get('right').value);
    get('right').disabled=own;
    const profiles=[get('mode').selectedIndex===1?left.prime:left.current,get('mode').selectedIndex===0?right.current:right.prime];
    get('a').textContent=left.name;
    get('b').textContent=right.name+(own?' · prime':'');
    get('period').textContent=profiles.map((p,i)=> (i?right:left).name+' · '+(p?p.start+' to '+p.end+' · '+p.bouts+' bouts'+aged(p.end):'insufficient prime history')).join(' | ');
    get('rows').replaceChildren(...data.skills.map((skill,i)=>{
      const row=document.createElement('tr');
      row.append(element('th',skill));
      for(const profile of profiles){
        const m=profile?.metrics[i];
        const cell=element('td',m?.[0]!=null?m[0]+' / 100':'Unrated');
        if(m)cell.append(element('small',m[1]+rateUnits[i]+' · '+m[3]+' '+units[i]));
        row.append(cell);
      }
      return row;
    }));
    const attack=profiles[0]?.metrics[3], defense=profiles[1]?.metrics[4];
    get('matchup').textContent=!own&&attack&&defense?left.name+' landed '+attack[1]+' takedowns per 15 minutes. '+right.name+' defended '+defense[1]+'% of '+defense[3]+' opponent attempts.':'';
  }
  function rank() {
    const i=get('skill').selectedIndex, mode=get('order').selectedIndex;
    const rows=division.flatMap(f=>{
      const p=mode===1?f.prime:f.current;
      const score=p?.metrics[i]?.[0], peak=f.prime?.metrics[i]?.[0];
      if(p?.bouts<3||score==null||(mode===2&&(peak==null||peak<=score)))return [];
      return [{name:f.name,end:p.end,value:mode===2?peak-score:score}];
    }).sort((a,b)=>b.value-a.value||a.name.localeCompare(b.name)).slice(0,20);
    get('leaders').replaceChildren(...rows.map(x=>element('li',x.name+' · '+x.value+(mode===2?' points down':' / 100')+' · '+x.end)));
    if(!rows.length)get('leaders').append(element('li','No qualifying ratings'));
  }
  function selectDivision() {
    division=data.fighters.filter(x=>x.division===get('division').value).sort((a,b)=>a.name.localeCompare(b.name));
    const names=division.map(x=>x.name);
    options('left',names);options('right',names);
    const recent=[...division].sort((a,b)=>b.current.end.localeCompare(a.current.end)||b.current.bouts-a.current.bouts);
    get('left').value=recent[0].name;get('right').value=(recent[1]||recent[0]).name;
    compare();rank();
  }
  options('division',[...new Set(data.fighters.map(x=>x.division))].sort());
  options('skill',data.skills);
  get('division').value='Lightweight';
  get('division').onchange=selectDivision;
  for(const id of ['mode','left','right'])get(id).onchange=compare;
  for(const id of ['skill','order'])get(id).onchange=rank;
  selectDivision();
  for(const v of data.validation)get('validation').append(element('p',v.skill+' · rating error '+v.mae+' · division baseline '+v.division_mae+' · career-rate baseline '+v.career_mae+' · '+v.n+' fighter performances'));
  get('status').textContent=data.fighters.length.toLocaleString()+' fighter–division profiles · completed fight data through '+data.through;
  get('ratings').hidden=false;
})().catch(()=>{document.getElementById('status').textContent='Fighter ratings unavailable. Try again after the next data refresh.'});
