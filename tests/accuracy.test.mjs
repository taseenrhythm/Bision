import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker,{analytics,validate} from '../dist/server/index.js';
import {localDB} from './d1.mjs';
const date=n=>new Date(Date.now()+6*3600000+n*86400000).toISOString().slice(0,10);
test('overall delivery rate uses exact counts, not rounded supplier percentages',()=>{
 const rows=[{id:'a',kind:'supplier',name:'A'},{id:'b',kind:'supplier',name:'B'}];
 for(const [supplier,onTime] of [['a',1],['b',3]])for(let i=0;i<3;i++){
  rows.push({id:supplier+i,kind:'order',supplier,product:'x',status:'received',quantity:10,price:1,date:date(-4),orderedAt:date(-4),due:date(-2),receipts:[{date:date(i<onTime?-2:-1),quantity:10,defective:0}]});
 }
 const a=analytics(rows,{budget:null});
 assert.equal(a.eligible,6);
 assert.equal(a.onTime,66.7);
 assert.deepEqual(a.supplierMetrics.map(x=>[x.onTimeCount,x.onTime]),[[1,33.3],[3,100]]);
});
test('forecast MAE uses the same expanding up-to-30-observation mean as production prediction',()=>{
 const product={id:'p',kind:'product',name:'Example',sku:'P1',stock:120,safety:30,lead:12};
 const quantities=Array.from({length:21},(_,i)=>13+(i*7)%5);
 const history=quantities.map((quantity,i)=>({id:'d'+i,kind:'demand',product:'p',date:date(i-21),quantity,stockout:'no'}));
 const a=analytics([product,...history],{budget:null}).forecast[0];
 const err=quantities.slice(7).map((q,i)=>Math.abs(q-quantities.slice(0,i+7).reduce((s,v)=>s+v,0)/(i+7)));
 const independent=Number((err.reduce((s,v)=>s+v,0)/err.length).toFixed(2));
 assert.equal(a.forecastError,independent);
 assert.equal(a.errorN,14);
 assert.equal(a.observations,21);
});
test('required numeric fields reject whitespace, booleans and invalid text; optional blanks remain unknown',()=>{
 const p={id:'p',kind:'product',name:'Product',sku:'P'};
 assert.throws(()=>validate('demand',{product:'p',date:date(-1),quantity:'   '},[p]),/nonnegative number/);
 assert.throws(()=>validate('demand',{product:'p',date:date(-1),quantity:true},[p]),/nonnegative number/);
 assert.throws(()=>validate('product',{name:'X',sku:'X',stock:0,safety:'abc'},[]),/nonnegative number/);
 assert.deepEqual(validate('product',{name:'X',sku:'X',stock:0,safety:'  '},[]).safety,null);
 assert.equal(validate('demand',{product:'p',date:date(-1),quantity:'0'},[p]).quantity,0);
});
test('quotes require explicit FX and currency and same-currency FX must be 1',()=>{
 const rows=[{id:'s',kind:'supplier'},{id:'p',kind:'product',sku:'P'}];
 const data={supplier:'s',product:'p',quantity:100,price:10,currency:'USD',date:date(0),freight:0,duty:0,other:0};
 assert.throws(()=>validate('quote',data,rows),/Exchange rate/);
 assert.throws(()=>validate('quote',{...data,fx:2,currency:'BDT'},rows),/must be 1/);
 assert.throws(()=>validate('quote',{...data,fx:1,currency:''},rows),/Currency is required/);
 assert.equal(validate('quote',{...data,fx:120},rows).fx,120);
 assert.equal(validate('quote',{...data,fx:1,currency:'USD'},rows,null,'USD').fx,1);
});
test('failed import writes no partial rows, valid preview is read-only, and valid import commits exactly once',async()=>{
 const db=localDB();const call=async(path,body)=>{const req=new Request('https://bision.test/api/'+path,{method:body===undefined?'GET':'POST',headers:{'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'owner@example.test',...(body===undefined?{}:{'content-type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});const res=await worker.fetch(req,{DB:db});return {status:res.status,body:await res.json()}};
 const w=(await call('workspaces',{name:'Testing',currency:'BDT'})).body.id;
 const path=p=>p+'?workspace='+w;
 const product=(await call(path('record'),{kind:'product',data:{name:'Widget',sku:'SKU',stock:120,safety:30,lead:12}})).body.id;
 const source=Array.from({length:14},(_,i)=>({product:'SKU',date:date(i-14),quantity:15}));
 assert.equal((await call(path('import'),{kind:'demand',rows:[source[0],{...source[1],quantity:' '}]})).status,422);
 assert.equal((await call(path('data'))).body.rows.filter(r=>r.kind==='demand').length,0);
 assert.equal((await call(path('import'),{kind:'demand',rows:source,preview:true})).body.validated,14);
 assert.equal((await call(path('data'))).body.rows.filter(r=>r.kind==='demand').length,0);
 assert.equal((await call(path('import'),{kind:'demand',rows:source})).body.imported,14);
 assert.equal((await call(path('import'),{kind:'demand',rows:source})).status,422);
 const f=(await call(path('data'))).body.analytics.forecast.find(x=>x.id===product);
 assert.equal(f.demand,15);assert.equal(f.rop,210);assert.equal(f.daysCover,8);assert.equal(f.forecastError,0);
});
