// Dependency-free checks of the frontend logic with a minimal DOM double.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..','static');

function workspace(demo=true){
  const storage=new Map(), elements=new Map(), events={}, effects={prints:0,downloads:0};
  function element(key){
    if(!elements.has(key))elements.set(key,{innerHTML:'',textContent:'',value:'',style:{},dataset:{},
      classList:{toggle(){}},showModal(){this.open=true},close(){this.open=false},
      querySelector(){return {disabled:false}},click(){}});
    return elements.get(key);
  }
  const document={querySelector:element,querySelectorAll:()=>[],addEventListener:(n,f)=>events[n]=f,
    createElement:()=>element('created')};
  const ctx=vm.createContext({document,location:{protocol:'file:'},
    localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
    FormData:class{constructor(form){this.fields=form.fields}get(k){return this.fields[k]}[Symbol.iterator](){return Object.entries(this.fields)[Symbol.iterator]()}},
    setTimeout:()=>1,clearTimeout(){},Intl,Date,console,Map,Blob,
    URL:{createObjectURL(blob){effects.blob=blob;return 'blob:test'},revokeObjectURL(){}},
    window:{print(){effects.prints++}}});
  document.createElement=()=>({click(){effects.downloads++}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'fixtures.js'),'utf8'),ctx);
  for(const f of ['local-store.js','app.js']){
    let source=fs.readFileSync(path.join(root,f),'utf8');
    if(demo&&f==='local-store.js')source=source.replace('const initial={products:[],sales:[],movements:[],voided_sales:[],sale_events:[]}','const initial=seedFixture()');
    vm.runInContext(source,ctx,{filename:f});
  }
  const run=s=>vm.runInContext(s,ctx);
  async function click(dataset){await events.click({target:{closest:s=>s==='button'?{dataset,disabled:false}:null},preventDefault(){}})}
  return {run,element,click,storage,effects};
}

test('dashboard, navigation, filters and report periods render',async()=>{
  const w=workspace();await w.run('refresh().then(render)');
  assert.match(w.element('#content').innerHTML,/Business overview/);
  assert.match(w.element('#content').innerHTML,/Stock alerts/);
  await w.click({page:'inventory'});
  assert.match(w.element('#content').innerHTML,/Inventory/);
  w.element('#search').value='coffee';w.element('#category').value='All';
  w.element('#search').oninput();
  assert.match(w.element('#productTable').innerHTML,/House Coffee/);
  assert.doesNotMatch(w.element('#productTable').innerHTML,/Green Tea/);
  await w.click({page:'reports'});
  w.element('#period').value='7';w.element('#period').onchange({target:{value:'7'}});
  assert.match(w.element('#content').innerHTML,/Products by revenue/);
  assert.equal(w.run('period'),7);
});

test('product creation, edits, duplicate validation and low stock',async()=>{
  const w=workspace();await w.run('refresh().then(render)');
  await w.click({add:''});
  assert.equal(w.element('#modal').open,true);
  const form=w.element('#productForm');
  const fields={sku:'TEST-1',name:'Test item',category:'Tools',price:'2.50',stock:'2',threshold:'3'};
  await form.onsubmit({preventDefault(){},target:{fields,querySelector:()=>({disabled:false})}});
  assert.equal(w.run('data.products.length'),7);
  assert.equal(w.run('low(data.products.find(p=>p.sku==="TEST-1"))'),true);
  await w.click({add:''});
  await w.element('#productForm').onsubmit({preventDefault(){},target:{fields,querySelector:()=>({disabled:false})}});
  assert.match(w.element('#formError').textContent,/SKU already exists/);
  await w.click({edit:'7'});
  await w.element('#productForm').onsubmit({preventDefault(){},target:{fields:{...fields,stock:'9'},querySelector:()=>({disabled:false})}});
  assert.equal(w.run('data.products.find(p=>p.id===7).stock'),9);
});

test('billing, removal, checkout, history and receipt',async()=>{
  const w=workspace();await w.run('refresh().then(render)');
  await w.click({page:'billing'});
  const add=()=>w.element('#addItem').onsubmit({preventDefault(){},target:{fields:{id:'1',qty:'2'}}});
  add();assert.equal(w.run('cart[0].qty'),2);
  await w.click({remove:'1'});assert.equal(w.run('cart.length'),0);
  add();w.element('#customer').value='Test customer';
  await w.click({checkout:''});
  assert.equal(w.run('data.products.find(p=>p.id===1).stock'),40);
  assert.equal(w.run('data.sales[0].total'),2400);
  assert.match(w.element('#modal').innerHTML,/Invoice #29/);
  await w.click({close:''});
  w.element('#saleSearch').value='Test customer';w.element('#saleSearch').oninput();
  assert.match(w.element('#saleList').innerHTML,/Test customer/);
  assert.doesNotMatch(w.element('#saleList').innerHTML,/Demo customer/);
});

test('local store rejects overselling without changing data',async()=>{
  const w=workspace();await w.run('refresh().then(render)');
  assert.throws(()=>w.run('LocalStore.mutate("/api/sale",{items:[{id:1,quantity:999}]})'),/insufficient stock/);
  assert.equal(w.run('LocalStore.read().products[0].stock'),42);
  assert.equal(w.run('LocalStore.read().sales.length'),28);
});

test('receipt print action and CSV export produce output',async()=>{
  const w=workspace();await w.run('refresh().then(render)');
  await w.click({invoice:'1'});
  await w.click({print:''});
  assert.equal(w.effects.prints,1);
  w.run('exportLocal()');
  assert.equal(w.effects.downloads,1);
  const csv=await w.effects.blob.text();
  assert.match(csv,/Invoice/);
  assert.match(csv,/Demo customer/);
});

test('browser store rejects stale edits and changed prices',async()=>{
  const w=workspace();await w.run('refresh().then(render)');
  assert.throws(()=>w.run('LocalStore.mutate("/api/product",{id:1,sku:"COF-001",name:"House Coffee",category:"Beverages",price:1200,stock:42,threshold:10,expected_stock:40})'),/Stock changed/);
  assert.throws(()=>w.run('LocalStore.mutate("/api/sale",{items:[{id:1,quantity:1,expected_price:1}]})'),/price changed/);
  assert.equal(w.run('LocalStore.read().sales.length'),28);
});

test('fresh browser workspace contains no records',async()=>{
  const w=workspace(false);await w.run('refresh().then(render)');
  assert.equal(w.run('data.products.length'),0);
  assert.equal(w.run('data.sales.length'),0);
});

test('browser store edits and removes sales with stock restoration',async()=>{
  const w=workspace();await w.run('refresh().then(render)');
  w.run('var sid=LocalStore.mutate("/api/sale",{payment:"Cash",items:[{id:1,quantity:2}]}).sale_id');
  w.run('LocalStore.mutate("/api/sale/edit",{id:sid,payment:"Card",items:[{id:1,quantity:3,expected_price:1200}]})');
  assert.equal(w.run('LocalStore.read().products[0].stock'),39);
  w.run('LocalStore.mutate("/api/sale/remove",{id:sid})');
  assert.equal(w.run('LocalStore.read().products[0].stock'),42);
  assert.throws(()=>w.run('LocalStore.mutate("/api/sale/remove",{id:sid})'),/not found/);
});
