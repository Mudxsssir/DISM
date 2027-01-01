const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let data={products:[],sales:[],movements:[]},page='dashboard',cart=[],period=30,customerDraft='';
let paymentDraft='Cash',saleEdit=null;
const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
const date=s=>new Date(s).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
const low=p=>p.stock<=p.threshold;
const status=p=>p.stock===0?'<span class="tag out">Out of stock</span>':low(p)?'<span class="tag low">Low stock</span>':'<span class="tag">In stock</span>';
const titles={dashboard:'Dashboard',inventory:'Inventory',billing:'New sale',sales:'Sales history',reports:'Reports'};
const paths={
 dashboard:'<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="10" width="8" height="11" rx="2"/>',
 box:'<path d="m3 7 9-4 9 4v10l-9 4-9-4V7Zm0 0 9 4 9-4M12 11v10M7.5 5l9 4"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 history:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5M12 7v5l3 2"/>',
 chart:'<path d="M4 20h16M7 16v-5m5 5V5m5 11V8"/>',
 wallet:'<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 9h18m-6 5h3"/>',
 receipt:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h6"/>',
 alert:'<path d="m12 3 10 18H2L12 3Zm0 6v5m0 3h.01"/>',
 arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>'
};
function icon(name){return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]||''}</svg>`}
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
let timer;
function toast(msg){let e=$('#toast');e.textContent=msg;e.style.display='block';clearTimeout(timer);timer=setTimeout(()=>e.style.display='none',3500)}
async function refresh(){if(LocalStore.enabled){data=LocalStore.read();return}let r=await fetch('/api/state');if(!r.ok)throw Error('Could not load workspace.');data=await r.json()}
async function post(url,body){if(LocalStore.enabled)return LocalStore.mutate(url,body);let r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),j=await r.json();if(!r.ok)throw Error(j.error);return j}
function go(p){if(page==='billing'&&$('#customer'))customerDraft=$('#customer').value;page=p;document.querySelectorAll('nav button').forEach(b=>{b.classList.toggle('selected',b.dataset.page===p);if(b.dataset.page===p)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});$('#crumb').textContent=titles[p];render()}
function heading(t,d,a=''){return `<div class="heading"><div><h1>${t}</h1><p class="muted">${d}</p></div>${a}</div>`}
function card(l,v,d){let name=({"Today's revenue":'wallet','Sales today':'receipt','Products':'box','Low stock':'alert','Revenue':'wallet','Invoices':'receipt','Average order':'chart','Units sold':'box'})[l]||'chart';return `<div class="card"><div class="metric-top"><div class="label">${l}</div><span class="metric-icon ${name}">${icon(name)}</span></div><div class="value">${v}</div><small>${d}</small></div>`}
function recent(n){let d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-n+1);return data.sales.filter(s=>new Date(s.created)>=d)}
const sum=s=>s.reduce((a,b)=>a+b.total,0);
function chart(days){let vals=[];for(let i=Math.min(days,30)-1;i>=0;i--){let d=new Date();d.setDate(d.getDate()-i);vals.push({d,v:sum(data.sales.filter(s=>new Date(s.created).toDateString()===d.toDateString()))})}
 if(!vals.some(x=>x.v>0))return `<div class="chart-empty">${icon('chart')}<strong>No revenue yet</strong><small>Completed sales will appear here.</small></div>`;
 let max=Math.max(1,...vals.map(x=>x.v)),points=vals.map((x,i)=>[i*600/(vals.length-1),150-x.v/max*132]),line=points.map(p=>p.join(',')).join(' ');
 return `<div class="chart" role="img" aria-label="Daily revenue chart"><div class="chartscale"><span>${money(max)}</span><span>${money(Math.round(max/2))}</span><span>$0</span></div><div class="plot"><svg viewBox="0 0 600 160" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#0d9488" stop-opacity=".25"/><stop offset="1" stop-color="#0d9488" stop-opacity=".02"/></linearGradient></defs><path d="M0 18H600 M0 84H600 M0 150H600" stroke="#dce5e9" stroke-dasharray="4 5" fill="none"/><polygon points="0,150 ${line} 600,150" fill="url(#fill)"/><polyline points="${line}" stroke="#087f73" stroke-width="3" vector-effect="non-scaling-stroke" fill="none" stroke-linejoin="round"/></svg><div class="chartlabels"><span>${date(vals[0].d)}</span><span>Today</span></div></div></div>`}
function saleTable(s){return s.length?`<div class="tablewrap"><table><thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th>Payment</th><th>Total</th><th>Actions</th></tr></thead><tbody>${s.map(x=>`<tr><td>#${x.id}</td><td>${date(x.created)}</td><td>${esc(x.customer)}</td><td>${esc(x.payment||'Unspecified')}</td><td>${money(x.total)}</td><td><div class="row-actions"><button class="secondary mini" data-invoice="${x.id}">View</button><button class="secondary mini" data-edit-sale="${x.id}">Edit</button><button class="remove mini" data-remove-sale="${x.id}">Remove</button></div></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">No sales yet. Complete a sale to see it here.</div>'}
function dashboard(){let t=recent(1),alerts=data.products.filter(low);return heading('Business overview','Your inventory and sales at a glance.','<button data-go="billing">+ New sale</button>')+
 `${data.products.length?'':'<div class="welcome"><div><strong>Set up your workspace</strong><p>Add your first product to start tracking stock and recording sales.</p></div><button data-add>+ Add product</button></div>'}`+
 `<div class="cards">${card("Today's revenue",money(sum(t)),"Today’s invoices")}${card('Sales today',t.length,'Completed invoices')}${card('Products',data.products.length,'Active inventory items')}${card('Low stock',alerts.length,'At or below threshold')}</div>
 <div class="grid"><div class="panel"><h2>Revenue trend</h2><p class="muted">Last 30 days · ${money(sum(recent(30)))}</p>${chart(30)}</div>
 <div class="panel"><h2>Stock alerts</h2>${alerts.length?alerts.map(p=>`<div class="alertrow"><div><strong>${esc(p.name)}</strong><br><small>${p.stock} left · threshold ${p.threshold}</small></div><button class="secondary mini" data-edit="${p.id}">Restock</button></div>`).join(''):'<div class="empty">All products are above their thresholds.</div>'}</div></div>
 <div class="panel"><h2>Recent sales</h2>${saleTable(data.sales.slice(0,6))}<div class="actions"><button class="secondary" data-go="sales">All sales</button></div></div>`}
function inventory(){let cats=[...new Set(data.products.map(p=>p.category))].sort();return heading('Inventory','Manage products, prices and stock levels.','<button data-add>+ Add product</button>')+
 `<div class="panel"><div class="toolbar"><input id="search" aria-label="Search products" placeholder="Search name or SKU"><select id="category" aria-label="Filter category"><option>All</option>${cats.map(c=>`<option>${esc(c)}</option>`).join('')}</select></div><div id="productTable">${productTable('', 'All')}</div></div>`}
function productTable(search='',cat='All'){let q=search.toLowerCase(),list=data.products.filter(p=>(cat==='All'||p.category===cat)&&[p.name,p.sku].some(v=>v.toLowerCase().includes(q)));
 return list.length?`<div class="tablewrap"><table><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th></th></tr></thead><tbody>${list.map(p=>`<tr><td><strong>${esc(p.name)}</strong><br><small>${esc(p.sku)}</small></td><td>${esc(p.category)}</td><td>${money(p.price)}</td><td>${p.stock}</td><td>${status(p)}</td><td><button class="secondary mini" data-edit="${p.id}">Edit</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">No matching products.</div>'}
function productModal(id){let p=data.products.find(x=>x.id===id)||{sku:'',name:'',category:'',price:0,stock:0,threshold:5},m=$('#modal');m.innerHTML=`<h2>${id?'Edit product':'Add product'}</h2><form id="productForm"><div class="formgrid">
 <label>SKU<input name="sku" required maxlength="120" value="${esc(p.sku)}"></label><label>Product name<input name="name" required maxlength="120" value="${esc(p.name)}"></label>
 <label>Category<input name="category" required maxlength="120" value="${esc(p.category)}"></label><label>Unit price (USD)<input name="price" type="number" min="0" max="1000000" step="0.01" required value="${(p.price/100).toFixed(2)}"></label>
 <label>Stock quantity<input name="stock" type="number" min="0" max="100000000" step="1" required value="${p.stock}"></label><label>Low-stock threshold<input name="threshold" type="number" min="0" max="100000000" step="1" required value="${p.threshold}"></label></div>
 <p id="formError" role="alert"></p><div class="actions"><button type="button" class="secondary" data-close>Cancel</button><button>Save product</button></div></form>`;m.showModal();
 $('#productForm').onsubmit=async e=>{e.preventDefault();let f=Object.fromEntries(new FormData(e.target)),submit=e.target.querySelector('button:not([type])');submit.disabled=true;try{await post('/api/product',{...f,id,expected_stock:id?p.stock:undefined,price:Math.round(Number(f.price)*100),stock:Number(f.stock),threshold:Number(f.threshold)});m.close();await refresh();render();toast('Product saved.')}catch(err){$('#formError').textContent=err.message;try{await refresh()}catch{}}finally{submit.disabled=false}}}
function billing(){return heading('New sale','Create an invoice and update stock automatically.')+
 `<div class="grid"><div class="panel"><h2>Add items</h2><form id="addItem"><label>Find product<input id="productSearch" placeholder="Search name or SKU"></label><label class="spaced">Product<select name="id" required>${saleProductOptions('')}</select></label>
 ${data.products.length?'':'<p class="empty">Add products to inventory before creating a sale. <button type="button" class="secondary mini" data-go="inventory">Open inventory</button></p>'}
 <label style="margin-top:12px">Quantity<input name="qty" type="number" min="1" step="1" value="1" required></label><div class="actions"><button>Add to sale</button></div></form></div>
 <div class="panel"><h2>Invoice draft</h2><label>Customer name (optional)<input id="customer" maxlength="120" placeholder="Walk-in customer" value="${esc(customerDraft)}"></label><label class="spaced">Payment method<select id="payment">${paymentOptions(paymentDraft)}</select></label><div id="cartLines"></div></div></div>`}
function paymentOptions(value){return ['Cash','Card','Other','Unspecified'].map(p=>`<option ${p===value?'selected':''}>${p}</option>`).join('')}
function saleProductOptions(query){let q=query.trim().toLowerCase();return '<option value="">Select product</option>'+data.products.filter(p=>p.stock>0&&[p.name,p.sku].some(v=>v.toLowerCase().includes(q))).map(p=>`<option value="${p.id}">${esc(p.name)} · ${money(p.price)} · ${p.stock} available</option>`).join('')}
function drawCart(){let el=$('#cartLines');if(!el)return;let total=0;el.innerHTML=cart.length?cart.map(c=>{let p=data.products.find(x=>x.id===c.id);total+=p.price*c.qty;return `<div class="cartrow"><div><strong>${esc(p.name)}</strong><br><small>${money(p.price)} each</small></div><label>Qty<input type="number" min="1" max="${p.stock}" step="1" value="${c.qty}" data-cart-qty="${c.id}"></label><span>${money(p.price*c.qty)}</span><button class="secondary mini" aria-label="Remove ${esc(p.name)}" data-remove="${c.id}">×</button></div>`}).join('')+`<div class="total">Total ${money(total)}</div><div class="actions"><button data-checkout>Complete sale</button></div>`:'<div class="empty">Add products to start an invoice.</div>'}
function sales(){return heading('Sales history','Review completed invoices and print receipts.','<a class="button secondary" href="/api/export" download="sales.csv">Export CSV</a>')+
 `<div class="panel"><div class="toolbar"><input id="saleSearch" aria-label="Search sales" placeholder="Search invoice or customer"><select id="paymentFilter" aria-label="Filter payment method"><option value="">All payments</option>${['Cash','Card','Other','Unspecified'].map(p=>`<option>${p}</option>`).join('')}</select></div><div id="saleList">${saleTable(data.sales)}</div></div>`}
function reports(){let s=recent(period),counts=new Map();s.forEach(x=>x.items.forEach(i=>{let a=counts.get(i.product_id)||{name:i.name,qty:0,revenue:0};a.qty+=i.quantity;a.revenue+=i.quantity*i.price;counts.set(i.product_id,a)}));let ranked=[...counts.values()].sort((a,b)=>b.revenue-a.revenue);
 return heading('Sales reports','Analyze revenue and product performance.','<a class="button secondary" href="/api/export" download="sales.csv">Export all sales</a>')+
 `<div class="toolbar"><select id="period">${[7,30,90].map(d=>`<option value="${d}" ${period===d?'selected':''}>Last ${d} days</option>`).join('')}</select></div><div class="cards">${card('Revenue',money(sum(s)),'Selected period')}${card('Invoices',s.length,'Completed sales')}${card('Average order',money(s.length?Math.round(sum(s)/s.length):0),'Per invoice')}${card('Units sold',s.reduce((a,x)=>a+x.items.reduce((b,i)=>b+i.quantity,0),0),'Across all products')}</div>
 <div class="panel"><h2>Daily revenue</h2><p class="muted">Most recent ${Math.min(period,30)} days</p>${chart(period)}</div><div class="panel"><h2>Products by revenue</h2><div class="tablewrap"><table><thead><tr><th>Product</th><th>Units</th><th>Revenue</th></tr></thead><tbody>${ranked.map(p=>`<tr><td>${esc(p.name)}</td><td>${p.qty}</td><td>${money(p.revenue)}</td></tr>`).join('')}</tbody></table></div></div>`}
function invoice(id){let s=data.sales.find(x=>x.id===id);if(!s)return;let m=$('#modal');m.innerHTML=`<div id="receipt"><h2>Stockroom · Invoice #${s.id}</h2><p class="muted">${new Date(s.created).toLocaleString()}<br>${esc(s.customer)}<br>Payment · ${esc(s.payment||'Unspecified')}</p><table><thead><tr><th>Item</th><th>Qty</th><th>Amount</th></tr></thead><tbody>${s.items.map(i=>`<tr><td>${esc(i.name)}</td><td>${i.quantity}</td><td>${money(i.quantity*i.price)}</td></tr>`).join('')}</tbody></table><div class="total">Total ${money(s.total)}</div></div><div class="actions"><button class="secondary" data-close>Close</button><button data-print>Print receipt</button></div>`;m.showModal()}
function editSale(id){
 const s=data.sales.find(x=>x.id===id);if(!s)return;
 saleEdit={id,original:new Map(s.items.map(i=>[i.product_id,i])),lines:s.items.map(i=>({id:i.product_id,qty:i.quantity,price:i.price,basePrice:i.price,name:i.name}))};
 const m=$('#modal');m.innerHTML=`<h2>Edit sale #${id}</h2><form id="saleEditForm">
 <label>Customer<input id="editCustomer" maxlength="120" value="${esc(s.customer)}"></label>
 <label class="spaced">Payment method<select id="editPayment">${paymentOptions(s.payment||'Unspecified')}</select></label>
 <div id="editLines"></div><div id="editTotal" class="total"></div><label class="spaced">Add product<select id="editProduct"></select></label>
 <button type="button" class="secondary spaced" data-line-add>Add product</button>
 <p id="saleEditError" role="alert"></p><div class="actions"><button type="button" class="secondary" data-close>Cancel</button><button>Save changes</button></div></form>`;
 drawEditLines();m.showModal();
 $('#saleEditForm').onsubmit=async e=>{
  e.preventDefault();syncEditLines();const submit=e.target.querySelector('button:not([type])');submit.disabled=true;
  try{
   if(!saleEdit.lines.length)throw Error('Add at least one product.');
   await post('/api/sale/edit',{id,customer:$('#editCustomer').value,payment:$('#editPayment').value,
     items:saleEdit.lines.map(l=>({id:l.id,quantity:l.qty,expected_price:l.basePrice,unit_price:l.price}))});
   m.close();saleEdit=null;await refresh();render();toast('Sale updated.');
  }catch(err){$('#saleEditError').textContent=err.message}finally{submit.disabled=false}
 };
}
function syncEditLines(){
 document.querySelectorAll('[data-line-qty]').forEach(el=>{
  const l=saleEdit.lines.find(x=>x.id===Number(el.dataset.lineQty));if(l)l.qty=Number(el.value);
 });
 document.querySelectorAll('[data-line-price]').forEach(el=>{
  const l=saleEdit.lines.find(x=>x.id===Number(el.dataset.linePrice));if(l)l.price=Math.round(Number(el.value)*100);
 });
}
function drawEditLines(){
 const available=id=>(data.products.find(p=>p.id===id)?.stock||0)+(saleEdit.original.get(id)?.quantity||0);
 $('#editLines').innerHTML=saleEdit.lines.map(l=>`<div class="edit-line"><div><strong>${esc(l.name)}</strong></div>
 <label>Qty<input type="number" min="1" max="${available(l.id)}" step="1" required data-line-qty="${l.id}" value="${l.qty}"></label>
 <label>Unit price<input type="number" min="0" max="1000000" step="0.01" required data-line-price="${l.id}" value="${(l.price/100).toFixed(2)}"></label>
 <button type="button" class="secondary mini" data-line-remove="${l.id}">Remove</button></div>`).join('');
 const options=data.products.filter(p=>available(p.id)>0&&!saleEdit.lines.some(l=>l.id===p.id));
 $('#editProduct').innerHTML='<option value="">Select product</option>'+options.map(p=>`<option value="${p.id}">${esc(p.name)} · ${money(p.price)}</option>`).join('');
 updateEditTotal();
}
function updateEditTotal(){
 $('#editTotal').textContent='Total '+money(saleEdit.lines.reduce((sum,l)=>sum+l.qty*l.price,0));
}
function removeSale(id){
 const s=data.sales.find(x=>x.id===id);if(!s)return;
 const m=$('#modal');m.innerHTML=`<h2>Remove sale #${id}?</h2><p>This removes the invoice from sales history and returns its items to stock. The change is recorded in the local audit history.</p>
 <p id="saleRemoveError" role="alert"></p><div class="actions"><button class="secondary" data-close>Cancel</button><button class="remove" data-confirm-remove="${id}">Remove sale</button></div>`;m.showModal();
}
async function confirmRemove(id,button){
 button.disabled=true;
 try{await post('/api/sale/remove',{id});$('#modal').close();await refresh();render();toast('Sale removed and stock restored.')}
 catch(err){$('#saleRemoveError').textContent=err.message;button.disabled=false}
}
function render(){let views={dashboard,inventory,billing,sales,reports};$('#content').innerHTML=views[page]();
 if(page==='inventory'){let update=()=>$('#productTable').innerHTML=productTable($('#search').value,$('#category').value);$('#search').oninput=update;$('#category').onchange=update}
 if(page==='billing'){drawCart();$('#productSearch').oninput=e=>$('#addItem select').innerHTML=saleProductOptions(e.target.value);$('#customer').oninput=e=>customerDraft=e.target.value;$('#payment').onchange=e=>paymentDraft=e.target.value;$('#addItem').onsubmit=e=>{e.preventDefault();let f=new FormData(e.target),id=Number(f.get('id')),qty=Number(f.get('qty')),p=data.products.find(x=>x.id===id),c=cart.find(x=>x.id===id);if(!p||!Number.isInteger(qty)||qty<1||qty+(c?.qty||0)>p.stock){toast('Insufficient stock or invalid quantity.');return}if(c)c.qty+=qty;else cart.push({id,qty});drawCart()}}
 if(page==='sales'){let filter=()=>{let q=$('#saleSearch').value.toLowerCase(),method=$('#paymentFilter').value;$('#saleList').innerHTML=saleTable(data.sales.filter(s=>(String(s.id).includes(q)||s.customer.toLowerCase().includes(q))&&(!method||(s.payment||'Unspecified')===method)))};$('#saleSearch').oninput=filter;$('#paymentFilter').onchange=filter}
 if(page==='reports')$('#period').onchange=e=>{period=Number(e.target.value);render()}}
function exportLocal(){
 const cell=v=>'"'+String(v).replace(/"/g,'""')+'"';
 const csv=[['Invoice','Date','Customer','Total','Payment'],...data.sales.map(s=>[s.id,s.created,s.customer,(s.total/100).toFixed(2),s.payment||'Unspecified'])].map(r=>r.map(cell).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');
 a.href=url;a.download='sales.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
document.addEventListener('input',e=>{
 if(saleEdit&&e.target.matches('[data-line-qty],[data-line-price]')){syncEditLines();updateEditTotal()}
});
document.addEventListener('change',e=>{
 if(!e.target.matches('[data-cart-qty]'))return;
 const id=Number(e.target.dataset.cartQty),line=cart.find(c=>c.id===id),p=data.products.find(x=>x.id===id),qty=Number(e.target.value);
 if(!line||!p)return;
 if(!Number.isInteger(qty)||qty<1||qty>p.stock)toast('Enter a quantity within available stock.');
 else line.qty=qty;
 drawCart();
});
document.addEventListener('click',async e=>{
 if(LocalStore.enabled&&e.target.closest('a[download]')){e.preventDefault();exportLocal();return}
 let b=e.target.closest('button');if(!b)return;let d=b.dataset;
 if(d.editSale){editSale(Number(d.editSale));return}
 if(d.removeSale){removeSale(Number(d.removeSale));return}
 if(d.confirmRemove){await confirmRemove(Number(d.confirmRemove),b);return}
 if('lineAdd' in d){syncEditLines();let id=Number($('#editProduct').value),p=data.products.find(x=>x.id===id);if(p&&!saleEdit.lines.some(l=>l.id===id)){let prior=saleEdit.original.get(id),price=prior?prior.price:p.price;saleEdit.lines.push({id,qty:1,price,basePrice:price,name:p.name});drawEditLines()}return}
 if(d.lineRemove){syncEditLines();saleEdit.lines=saleEdit.lines.filter(l=>l.id!==Number(d.lineRemove));drawEditLines();return}
 if(d.page)go(d.page);else if(d.go)go(d.go);else if('add' in d)productModal();else if(d.edit)productModal(Number(d.edit));else if('close' in d)$('#modal').close();else if(d.invoice)invoice(Number(d.invoice));else if(d.remove){cart=cart.filter(c=>c.id!==Number(d.remove));drawCart()}else if('print' in d)window.print();else if('checkout' in d){b.disabled=true;try{let r=await post('/api/sale',{customer:$('#customer').value,payment:$('#payment').value||'Cash',items:cart.map(c=>({id:c.id,quantity:c.qty,expected_price:data.products.find(p=>p.id===c.id).price}))});cart=[];$('#customer').value='';customerDraft='';await refresh();go('sales');invoice(r.sale_id);toast('Sale completed.')}catch(err){toast(err.message);b.disabled=false;try{await refresh();if(page==='billing')drawCart()}catch{}}}});
$('#today').textContent=new Date().toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
if(LocalStore.enabled)document.querySelector('.sidefoot small').textContent='Browser storage';
if(!LocalStore.enabled)setInterval(()=>fetch('/api/heartbeat').catch(()=>{}),15000);
refresh().then(render).catch(e=>{$('#content').textContent=e.message});
