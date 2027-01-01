// Direct-file mode keeps its own workspace in browser storage.
// The desktop launcher uses the SQLite service instead.
const LocalStore = (() => {
  const key = 'stockroom.workspace.v2';
  const enabled = location.protocol === 'file:';
  const stamp = d => {
    const z = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`;
  };
  function read(){
    const raw=localStorage.getItem(key);
    if(raw)return JSON.parse(raw);
    const initial={products:[],sales:[],movements:[],voided_sales:[],sale_events:[]};localStorage.setItem(key,JSON.stringify(initial));return initial;
  }
  function integer(n,min=0){if(!Number.isSafeInteger(n)||n<min||n>100000000)throw Error('Enter a valid whole number.');return n}
  function text(s){if(typeof s!=='string'||!s.trim()||s.trim().length>120)throw Error('Required text must be 1–120 characters.');return s.trim()}
  function payment(v){if(!['Cash','Card','Other','Unspecified'].includes(v))throw Error('Choose a valid payment method.');return v}
  function mutate(path,f){
    const state=read(), {products,sales,movements}=state;
    let result={ok:true};
    if(path==='/api/product'){
      const sku=text(f.sku).toUpperCase(),name=text(f.name),category=text(f.category);
      const price=integer(f.price),stock=integer(f.stock),threshold=integer(f.threshold);
      if(products.some(p=>p.sku===sku&&p.id!==f.id))throw Error('SKU already exists.');
      let p=f.id?products.find(p=>p.id===f.id):null;
      if(f.id&&!p)throw Error('Product not found.');
      if(p&&f.expected_stock!==undefined&&p.stock!==f.expected_stock)throw Error('Stock changed while editing. Close and reopen the product before saving.');
      const delta=stock-(p?.stock||0);
      if(!p){p={id:Math.max(0,...products.map(p=>p.id))+1};products.push(p)}
      Object.assign(p,{sku,name,category,price,stock,threshold});
      if(delta)movements.unshift({product_id:p.id,name,delta,reason:f.id?'Product update':'Opening stock',created:stamp(new Date())});
    }else if(path==='/api/sale/edit'||path==='/api/sale/remove'){
      const sale=sales.find(s=>s.id===integer(f.id,1));
      if(!sale)throw Error('Sale not found or already removed.');
      const old=JSON.parse(JSON.stringify(sale)), previous=new Map(sale.items.map(i=>[i.product_id,i]));
      const events=state.sale_events??(state.sale_events=[]);
      if(path==='/api/sale/remove'){
        for(const [id,i] of previous){
          const p=products.find(p=>p.id===id);p.stock+=i.quantity;
          movements.unshift({product_id:id,name:p.name,delta:i.quantity,reason:'Removed sale #'+sale.id,created:stamp(new Date())});
        }
        sales.splice(sales.indexOf(sale),1);
        (state.voided_sales??(state.voided_sales=[])).push(old);
        events.push({sale_id:sale.id,action:'Removed',created:stamp(new Date()),snapshot:old});
      }else{
        if(!Array.isArray(f.items)||!f.items.length)throw Error('Add at least one item.');
        const quantities=new Map();
        for(const i of f.items){const id=integer(i.id,1);quantities.set(id,(quantities.get(id)||0)+integer(i.quantity,1))}
        const items=[];
        for(const [id,quantity] of quantities){
          const p=products.find(p=>p.id===id),prior=previous.get(id);
          if(!p||quantity>p.stock+(prior?.quantity||0))throw Error('A product has insufficient stock for this edit.');
          const price=prior?prior.price:p.price;
          if(f.items.some(i=>i.id===id&&i.expected_price!==undefined&&i.expected_price!==price))throw Error('A product price changed. Review the updated invoice.');
          const unitPrice=integer(f.items.find(i=>i.id===id).unit_price??price);
          items.push({product_id:id,name:p.name,quantity,price:unitPrice});
        }
        const customer=text(f.customer||'Walk-in customer'),method=payment(f.payment||sale.payment||'Unspecified');
        const next=new Map(items.map(i=>[i.product_id,i.quantity]));
        for(const id of new Set([...previous.keys(),...next.keys()])){
          const delta=(previous.get(id)?.quantity||0)-(next.get(id)||0);
          if(delta){const p=products.find(p=>p.id===id);p.stock+=delta;
            movements.unshift({product_id:id,name:p.name,delta,reason:'Edited sale #'+sale.id,created:stamp(new Date())})}
        }
        Object.assign(sale,{customer,payment:method,items,total:items.reduce((a,i)=>a+i.price*i.quantity,0)});
        events.push({sale_id:sale.id,action:'Edited',created:stamp(new Date()),snapshot:old});
      }
      result={sale_id:sale.id};
    }else if(path==='/api/sale'){
      if(!Array.isArray(f.items)||!f.items.length)throw Error('Add at least one item.');
      const quantities=new Map();
      for(const item of f.items){const id=integer(item.id,1);quantities.set(id,(quantities.get(id)||0)+integer(item.quantity,1))}
      const items=[];
      for(const [id,quantity] of quantities){
        const p=products.find(p=>p.id===id);
        if(!p||quantity>p.stock)throw Error('A product is unavailable or has insufficient stock.');
        if(f.items.some(i=>i.id===id&&i.expected_price!==undefined&&i.expected_price!==p.price))throw Error('A product price changed. Review the updated invoice before completing the sale.');
        items.push({product_id:id,name:p.name,quantity,price:p.price});
      }
      const customer=text(f.customer||'Walk-in customer'),method=payment(f.payment||'Unspecified');
      const id=Math.max(0,...sales.map(s=>s.id),...(state.voided_sales||[]).map(s=>s.id))+1,created=stamp(new Date());
      sales.unshift({id,created,customer,payment:method,items,total:items.reduce((a,i)=>a+i.price*i.quantity,0)});
      for(const i of items){products.find(p=>p.id===i.product_id).stock-=i.quantity;
        movements.unshift({product_id:i.product_id,name:i.name,delta:-i.quantity,reason:'Sale #'+id,created})}
      result={sale_id:id};
    }else throw Error('Unknown operation.');
    localStorage.setItem(key,JSON.stringify(state));return result;
  }
  return {enabled,read,mutate};
})();
