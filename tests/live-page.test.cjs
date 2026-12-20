const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('prices render independently and a late score cannot overwrite a new league',async()=>{
  const nodes={};
  class Item{
    constructor(){this.value='';this.children=[]}
    append(x){this.children.push(x)}
    add(x){this.append(x)}
    replaceChildren(...v){this.children=v}
  }
  const el=id=>nodes[id]??=new Item();
  const now=Date.now(),requests=[];
  let finish;
  const pending=new Promise(resolve=>finish=resolve);
  const row={label:'Points',period:'2q',at:now-110000,price:-110,book:'fanduel'};
  const feed={league:'NBA',generated:now,games:[{start:now-150000,title:'Game',lines:[row]}]};
  vm.runInNewContext(fs.readFileSync(require.resolve('../live.js'),'utf8'),{
    document:{getElementById:el,createElement:()=>new Item(),addEventListener(){}},
    Option:Item,AbortSignal,clearTimeout,setTimeout:()=>0,
    fetch:async url=>{
      requests.push(url);
      if(url.includes('espn'))return pending;
      return {ok:true,json:async()=>feed};
    }
  });
  assert.equal(requests.length,0);
  el('league').value='NBA';
  await el('check').onclick();
  assert.equal(requests.length,2);
  assert.equal(el('markets').children[1].children[2].textContent,'-110 · fanduel');
  row.at=now-125000;
  el('search').oninput();
  assert.match(el('markets').children[1].textContent,/EXPIRED/);
  el('league').value='NFL';el('league').onchange();
  finish({ok:true,json:async()=>({events:[]})});
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(el('message').textContent,/Tap Check/);
  assert.equal(requests.length,2);
});
