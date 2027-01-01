// Test-only sample records. Never loaded by the application.
function seedFixture() {
    const stamp=d=>d.toISOString();
    const products = [
      ['COF-001','House Coffee','Beverages',1200,42,10],
      ['TEA-002','Green Tea','Beverages',850,8,10],
      ['MUG-003','Ceramic Mug','Accessories',1800,24,5],
      ['BIS-004','Butter Biscuits','Snacks',650,6,8],
      ['CHO-005','Dark Chocolate','Snacks',950,31,8],
      ['BOT-006','Water Bottle','Accessories',1500,18,5]
    ].map(([sku,name,category,price,stock,threshold],i)=>({id:i+1,sku,name,category,price,stock,threshold}));
    const sales=[], movements=products.map(p=>({id:p.id,product_id:p.id,name:p.name,delta:p.stock,reason:'Opening stock',created:stamp(new Date())}));
    for(let day=13;day>=0;day--) for(let j=0;j<2;j++){
      const d=new Date();d.setDate(d.getDate()-day);d.setHours(Math.max(0,d.getHours()-j));
      const p=products[(day+j)%6],quantity=(day+j)%3+1,id=sales.length+1;
      sales.unshift({id,created:stamp(d),customer:'Demo customer',total:p.price*quantity,
        items:[{product_id:p.id,name:p.name,quantity,price:p.price}]});
    }
    return {products,sales,movements};
  }
