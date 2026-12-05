const now=()=>new Date().toISOString();
const uid=()=>crypto.randomUUID();
const day=()=>new Date(Date.now()+6*3600000).toISOString().slice(0,10);
const sum=a=>a.reduce((x,y)=>x+y,0);
const blank=x=>x===null||x===undefined||(typeof x==='string'&&x.trim()==='');
const num=x=>!blank(x)&&(typeof x==='number'||(typeof x==='string'&&/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(x.trim())))&&Number.isFinite(Number(x))?Number(x):null;
const avg=a=>a.length?sum(a)/a.length:null;
const round=(x,d=2)=>x===null?null:Number(x.toFixed(d));
const dateOk=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const addDay=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
const elapsed=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
const roles=['owner','manager','procurement','inventory','finance','viewer'];
const perms={
 supplier:['owner','manager','procurement'],
 product:['owner','manager','procurement','inventory'],
 quote:['owner','manager','procurement'],
 order:['owner','manager','procurement'],
 demand:['owner','manager','procurement','inventory'],
 movement:['owner','manager','inventory'],
 risk:['owner','manager','procurement','inventory','finance'],
 cost:['owner','manager','finance','procurement']
};
const kinds=Object.keys(perms);
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const error=(msg,status=400)=>{throw Object.assign(new Error(msg),{status})};
const str=(x,len=180)=>String(x??'').trim().slice(0,len);
const required=(x,name)=>{const v=str(x);if(!v)error(name+' is required.');return v};
const nonneg=(x,name,optional=false)=>{const n=num(x);if(blank(x)&&optional)return null;if(n===null||n<0||n>1e12)error(name+' must be a nonnegative number.');return n};
const positive=(x,name)=>{const n=nonneg(x,name);if(n<=0)error(name+' must be greater than zero.');return n};
const wholePositive=(x,name)=>{const n=positive(x,name);if(!Number.isInteger(n))error(name+' must be a whole number.');return n};
const int=(x,name,optional=false)=>{const n=nonneg(x,name,optional);if(n!==null&&!Number.isInteger(n))error(name+' must be a whole number.');return n};
const iso=(x,name,optional=false)=>{if(!x&&optional)return null;if(!dateOk(x))error(name+' must be a valid YYYY-MM-DD date.');return x};
const parseRow=r=>({...JSON.parse(r.data),id:r.id,kind:r.kind,version:r.version,created_at:r.created_at,updated_at:r.updated_at});
const q=(db,sql,...a)=>db.prepare(sql).bind(...a);
const query=async(db,sql,...a)=>(await q(db,sql,...a).all()).results;
const one=async(db,sql,...a)=>q(db,sql,...a).first();
const rec=(db,w,k,data,id=uid())=>q(db,'INSERT INTO records(id,workspace_id,kind,data,created_at,updated_at) VALUES(?,?,?,?,?,?)',id,w,k,JSON.stringify(data),now(),now());
const log=(db,w,u,action,detail)=>q(db,'INSERT INTO audit(id,workspace_id,actor,action,detail,created_at) VALUES(?,?,?,?,?,?)',uid(),w,u,action,detail,now());
function identity(req){const id=req.headers.get('oai-authenticated-user-id'),email=req.headers.get('oai-authenticated-user-email');if(!id)error('Sign in with ChatGPT to continue.',401);return {id,email:(email||id).toLowerCase(),name:req.headers.get('oai-authenticated-user-full-name')||email||'Member'}}
async function membership(db,w,u){if(!w)error('Select a workspace.',400);const x=await one(db,'SELECT w.*,m.role FROM workspaces w JOIN memberships m ON m.workspace_id=w.id WHERE w.id=? AND (m.user_id=? OR (m.user_id IS NULL AND m.email=?))',w,u.id,u.email);if(!x)error('Workspace access denied.',403);if(x.role!=='owner')await q(db,'UPDATE memberships SET user_id=? WHERE workspace_id=? AND email=? AND user_id IS NULL',u.id,w,u.email).run();return x}
async function records(db,w){return (await query(db,'SELECT * FROM records WHERE workspace_id=? ORDER BY created_at DESC LIMIT 10000',w)).map(parseRow)}
function ref(rows,id,k){const r=rows.find(x=>x.id===id&&x.kind===k);if(!r)error('Select a valid '+k+'.');return r}
function validate(k,d,rows,old=null,baseCurrency='BDT'){const note=str(d.notes,2000);switch(k){
case'supplier':return {name:required(d.name,'Supplier name'),location:str(d.location),email:str(d.email),phone:str(d.phone),payment:str(d.payment),verified:d.verified==='yes'?'yes':'no',notes:note};
case'product':{const sku=required(d.sku,'SKU');if(rows.some(x=>x.kind==='product'&&x.sku.toLowerCase()===sku.toLowerCase()&&x.id!==old?.id))error('SKU already exists.');return {name:required(d.name,'Product name'),sku,category:str(d.category),stock:int(d.stock,'Opening stock'),sale:nonneg(d.sale,'Selling price',true),safety:int(d.safety,'Safety stock',true),lead:int(d.lead,'Expected lead time',true),location:str(d.location),notes:note}}
case'quote':{ref(rows,d.supplier,'supplier');ref(rows,d.product,'product');const quantity=wholePositive(d.quantity,'Quoted quantity'),price=nonneg(d.price,'Unit price'),fx=positive(d.fx,'Exchange rate');const currency=required(d.currency,'Currency').toUpperCase();if(!/^[A-Z]{3}$/.test(currency))error('Use a three-letter currency code.');if(currency===baseCurrency&&fx!==1)error('Exchange rate must be 1 when the quote currency matches the workspace currency.');return {supplier:d.supplier,product:d.product,quantity,price,currency,fx,freight:nonneg(d.freight,'Freight',true),duty:nonneg(d.duty,'Duties and tax',true),other:nonneg(d.other,'Other costs',true),lead:int(d.lead,'Lead time',true),moq:int(d.moq,'MOQ',true),date:iso(d.date,'Quote date'),source:str(d.source),notes:note}}
case'order':{ref(rows,d.supplier,'supplier');ref(rows,d.product,'product');const due=iso(d.due,'Promised date',true),date=iso(d.date,'Request date');if(due&&due<date)error('Promised date cannot precede request date.');return {supplier:d.supplier,product:d.product,quantity:wholePositive(d.quantity,'Quantity'),price:nonneg(d.price,'Unit landed cost',true),date,due,notes:note,status:'draft',receipts:[]}}
case'demand':{ref(rows,d.product,'product');const date=iso(d.date,'Demand date');if(date>day())error('Historical demand cannot be dated in the future.');if(rows.some(x=>x.kind==='demand'&&x.product===d.product&&x.date===date&&x.id!==old?.id))error('A demand observation already exists for this product and date.');return {product:d.product,date,quantity:int(d.quantity,'Demand quantity'),stockout:d.stockout==='yes'?'yes':'no',notes:note}}
case'movement':{ref(rows,d.product,'product');const amount=num(d.amount);if(amount===null||amount===0||!Number.isInteger(amount)||Math.abs(amount)>1e9)error('Movement must be a nonzero whole number.');const date=iso(d.date,'Movement date');if(date>day())error('Movement cannot be future-dated.');return {product:d.product,date,amount,notes:required(d.notes,'Reason')}}
case'cost':{const date=iso(d.date,'Date');return {name:required(d.name,'Cost name'),date,amount:positive(d.amount,'Amount'),category:str(d.category)||'Other',notes:note}}
case'risk':return {key:required(d.key,'Risk key'),state:['acknowledged','resolved','dismissed'].includes(d.state)?d.state:'open',notes:note};
default:error('Unknown record type.');}}
function quoteCost(x){const complete=[x.freight,x.duty,x.other].every(v=>v!==null&&v!==undefined);return {value:round(x.price*x.fx+(sum([x.freight,x.duty,x.other].map(v=>v??0))/x.quantity)),complete}}
function analytics(rows,workspace){
const products=rows.filter(x=>x.kind==='product'),orders=rows.filter(x=>x.kind==='order'),suppliers=rows.filter(x=>x.kind==='supplier'),quotes=rows.filter(x=>x.kind==='quote'),movements=rows.filter(x=>x.kind==='movement'),demands=rows.filter(x=>x.kind==='demand'),costs=rows.filter(x=>x.kind==='cost');
const result=[],risks=[],spend={};const active=['ordered','partial','received'];let totalSpend=0,missingSpend=0;
for(const o of orders.filter(x=>active.includes(x.status))){if(o.price===null){missingSpend++;continue;}const amount=o.price*o.quantity;totalSpend+=amount;const m=(o.orderedAt||o.date).slice(0,7);spend[m]=(spend[m]||0)+amount;}
for(const c of costs){totalSpend+=c.amount;const m=c.date.slice(0,7);spend[m]=(spend[m]||0)+c.amount;}
const risk=(key,severity,title,why,action)=>{const state=rows.find(x=>x.kind==='risk'&&x.key===key);risks.push({key,severity,title,why,action,state:state?.state||'open',notes:state?.notes||''})};
for(const s of suppliers){const os=orders.filter(o=>o.supplier===s.id&&active.includes(o.status)),done=os.filter(o=>o.status==='received'&&o.receipts?.length),eligible=done.filter(o=>o.due),on=eligible.filter(o=>o.receipts.at(-1).date<=o.due).length,late=os.filter(o=>o.status!=='received'&&o.due&&o.due<day());
const allR=os.flatMap(o=>o.receipts||[]),inspected=sum(allR.map(r=>r.quantity)),defects=sum(allR.map(r=>r.defective));
const actualLead=avg(done.filter(o=>o.orderedAt).map(o=>elapsed(o.orderedAt,o.receipts.at(-1).date)).filter(n=>n>=0));
const metric={id:s.id,name:s.name,orders:os.length,completed:done.length,onTime:eligible.length?round(on/eligible.length*100,1):null,onTimeN:eligible.length,onTimeCount:on,quality:inspected?round((inspected-defects)/inspected*100,1):null,inspected,lead:round(actualLead,1),late:late.length};
result.push(metric);if(late.length)risk('late-'+s.id,'High',s.name+' has overdue orders',late.length+' active order(s) passed their promised dates.','Contact the supplier; update the delivery estimate or review alternative sourcing.');
if(metric.onTime!==null&&eligible.length>=3&&metric.onTime<85)risk('reliability-'+s.id,'High',s.name+' delivery reliability is low',metric.onTime+'% of '+eligible.length+' completed dated orders arrived on time.','Review supplier performance before ordering.');
if(metric.quality!==null&&inspected>=20&&metric.quality<95)risk('quality-'+s.id,'Moderate',s.name+' quality alert',metric.quality+'% accepted across '+inspected+' inspected units.','Investigate inspection failures and request corrective action.');
}
const forecast=products.map(p=>{
 const os=orders.filter(o=>o.product===p.id),qs=quotes.filter(o=>o.product===p.id);
 const receipts=os.flatMap(o=>o.receipts||[]),stock=p.stock+sum(receipts.map(r=>r.quantity-r.defective))+sum(movements.filter(m=>m.product===p.id).map(m=>m.amount));
 const inbound=sum(os.filter(o=>['ordered','partial'].includes(o.status)).map(o=>o.quantity-sum((o.receipts||[]).map(r=>r.quantity))));
 const hist=demands.filter(d=>d.product===p.id).sort((a,b)=>a.date.localeCompare(b.date));const valid=hist.filter(d=>d.stockout!=='yes');const history=valid.slice(-30);
 const n=history.length, contiguous=n>0&&history[n-1].date===addDay(history[0].date,n-1), stale=n>0&&elapsed(history[n-1].date,day())>7;
 const demand=n>=7?avg(history.map(d=>d.quantity)):null;
 const recentLead=avg(os.filter(o=>o.status==='received'&&o.orderedAt&&o.receipts?.length).map(o=>elapsed(o.orderedAt,o.receipts.at(-1).date)).filter(x=>x>=0));
 const lead=p.lead??recentLead??avg(qs.map(q=>q.lead).filter(q=>q!==null));const source=p.lead!==null?'Product estimate':recentLead!==null?'Completed purchase orders':'Supplier quotes';
 const safety=p.safety,rop=demand!==null&&lead!==null&&safety!==null?Math.ceil(demand*lead+safety):null;
 const daysCover=demand>0?Math.max(0,stock)/demand:null;
 const datedInbound=os.filter(o=>['ordered','partial'].includes(o.status)&&o.due&&o.due>=day()).map(o=>({date:o.due,quantity:o.quantity-sum((o.receipts||[]).map(r=>r.quantity))}));
 let balance=stock,firstShort=null;const projection=[];for(let i=0;i<=30;i++){const d=addDay(day(),i);if(i>0&&demand!==null)balance-=demand;balance+=sum(datedInbound.filter(x=>x.date===d).map(x=>x.quantity));if(balance<0&&firstShort===null)firstShort=i;projection.push({date:d,stock:round(Math.max(0,balance),1)})}
 const plausible=contiguous&&!stale&&n>=14;const confidence=demand===null?'Insufficient data':plausible?'Moderate • descriptive estimate':'Low • sparse or stale history';
 const errors=[];for(let i=Math.max(7,valid.length-30);i<valid.length;i++){const prev=valid.slice(Math.max(0,i-30),i);if(prev.length>=7)errors.push(Math.abs(valid[i].quantity-avg(prev.map(x=>x.quantity))));}
 const ma=avg(errors);const meanDemand=round(demand,2);
 if(demand!==null&&lead!==null&&daysCover!==null&&daysCover<lead&&firstShort!==null&&firstShort<lead)risk('short-'+p.id,'Critical',p.name+' may run short','Current stock '+stock+'; estimated demand '+meanDemand+'/day; expected lead time '+round(lead,1)+' days. Projection includes dated incoming orders.','Review dated arrivals and expedite or find another supplier.');
 else if(rop!==null&&stock+inbound<=rop)risk('reorder-'+p.id,'High','Replenish '+p.name,'Inventory position '+(stock+inbound)+' is at or below reorder point '+rop+'.','Review an order against MOQ, budget and supplier reliability.');
 if(new Set(qs.map(q=>q.supplier)).size===1)risk('dependency-'+p.id,'Moderate',p.name+' has one quoted supplier','Only one supplier quote exists in this workspace.','Seek an alternative quotation.');
 if(stock<0)risk('stock-data-'+p.id,'High',p.name+' has negative stock','The ledger produces a negative balance.','Verify opening stock and movements; correct the ledger before acting on the forecast.');
 if(demand===null)risk('data-'+p.id,'Low','Demand data missing for '+p.name,n+' usable daily observations; at least 7 are needed for a descriptive estimate.','Import or enter daily demand, including zero-demand days.');
 const last=qs.slice().sort((a,b)=>b.date.localeCompare(a.date));
 const comparable=last.filter(q=>q.quantity===last[0]?.quantity&&q.currency===last[0]?.currency&&q.supplier===last[0]?.supplier);
 if(comparable.length>=2&&quoteCost(comparable[0]).complete&&quoteCost(comparable[1]).complete&&quoteCost(comparable[1]).value>0){const delta=(quoteCost(comparable[0]).value/quoteCost(comparable[1]).value-1)*100;if(delta>=10)risk('price-'+p.id,'Moderate',p.name+' quoted cost increased',round(delta,1)+'% increase versus the previous comparable quote.','Ask for a revised quote or compare alternatives.')}
 return {id:p.id,name:p.name,sku:p.sku,stock,inbound,demand:meanDemand,observations:n,confidence,lead:round(lead,1),leadSource:lead===null?null:source,safety,rop,daysCover:round(daysCover,1),firstShort:demand===null?null:firstShort,forecastError:round(ma,2),errorN:errors.length,history:hist.slice(-30),projection:demand===null?[]:projection};
});
if(workspace.budget!==null&&totalSpend>workspace.budget)risk('budget','High','Procurement budget exceeded','Recorded commitments and costs exceed the workspace budget.','Review open orders and spending limits.');
const eligible=sum(result.map(x=>x.onTimeN));const onTime=eligible?round(sum(result.map(x=>x.onTimeCount))/eligible*100,1):null;
return {totalSpend:round(totalSpend),missingSpend,spend:Object.entries(spend).sort().map(([date,value])=>({date,value:round(value)})),supplierMetrics:result,forecast,risks,quoteCosts:quotes.map(x=>({id:x.id,...quoteCost(x)})),onTime,eligible,activeOrders:orders.filter(o=>['ordered','partial'].includes(o.status)).length};
}
function demoRecords(db,w){const a=uid(),b=uid(),c=uid(),p=uid(),p2=uid(),p3=uid();const d=day(),old=addDay(d,-25);const base=[
['supplier',{name:'Delta Electronics (demo)',location:'Dhaka',email:'',phone:'',payment:'Net 15',verified:'no',notes:'Fictional demo supplier'},a],
['supplier',{name:'Bay Trade Partners (demo)',location:'Chattogram',email:'',phone:'',payment:'Advance',verified:'no',notes:'Fictional demo supplier'},b],
['supplier',{name:'Riverline Wholesale (demo)',location:'Dhaka',email:'',phone:'',payment:'Net 30',verified:'no',notes:'Fictional demo supplier'},c],
['product',{name:'Wireless keyboard',sku:'BIS-001',stock:80,sale:1450,safety:25,lead:12,category:'Electronics',location:'Main',notes:'Fictional'},p],
['product',{name:'USB-C charging hub',sku:'BIS-002',stock:35,sale:2100,safety:15,lead:9,category:'Electronics',location:'Main',notes:'Fictional'},p2],
['product',{name:'Desk organizer',sku:'BIS-003',stock:190,sale:650,safety:20,lead:5,category:'Accessories',location:'Main',notes:'Fictional'},p3],
...[[a,p,700,1200,12],[b,p,720,500,8],[c,p2,1350,800,9],[a,p2,1300,1600,14],[c,p3,350,0,5]].map(([supplier,product,price,freight,lead])=>['quote',{supplier,product,quantity:100,price,currency:'BDT',fx:1,freight,duty:0,other:0,lead,moq:50,date:d,source:'Fictional quote',notes:''}]),
['order',{supplier:a,product:p,quantity:30,price:712,date:old,due:addDay(d,-13),orderedAt:old,status:'received',receipts:[{date:addDay(d,-12),quantity:30,defective:2}],notes:'Fictional historic PO'}],
['order',{supplier:b,product:p,quantity:25,price:725,date:old,due:addDay(d,-16),orderedAt:old,status:'received',receipts:[{date:addDay(d,-17),quantity:25,defective:0}],notes:'Fictional historic PO'}],
['order',{supplier:c,product:p2,quantity:40,price:1358,date:addDay(d,-14),due:addDay(d,-2),orderedAt:addDay(d,-14),status:'ordered',receipts:[],notes:'Fictional overdue PO'}],
['order',{supplier:a,product:p,quantity:100,price:712,date:d,due:addDay(d,12),status:'requested',receipts:[],notes:'Fictional pending approval'}]
];for(const [supplier,price,lag,j] of [[a,712,14,0],[a,715,11,1],[b,725,8,0],[b,730,7,1]]){const placement=addDay(d,-65-j*32),delivery=addDay(placement,lag);base.push(['order',{supplier,product:p,quantity:10,price,date:placement,due:addDay(placement,12),orderedAt:placement,status:'received',receipts:[{date:delivery,quantity:10,defective:supplier===a?1:0}],notes:'Fictional historical PO'}]);}for(let i=1;i<=21;i++){for(const [product,baseQty] of [[p,15],[p2,8],[p3,3]])base.push(['demand',{product,date:addDay(d,-22+i),quantity:Math.max(0,baseQty+((i*7)%5)-2),stockout:'no',notes:'Fictional'}]);}return base.map(([k,x,id])=>rec(db,w,k,x,id));}
async function handle(req,env){
const url=new URL(req.url),path=url.pathname;
if(path==='/'||path==='/index.html')return new Response(HTML,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'same-origin','content-security-policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'"}});
if(path==='/favicon.ico')return new Response(null,{status:204});
if(!path.startsWith('/api/'))return new Response('Not found',{status:404});
const u=identity(req),db=env.DB;if(!db)error('Database unavailable.',503);const method=req.method;
if(method!=='GET'){const ct=req.headers.get('content-type')||'';if(!ct.includes('application/json'))error('JSON required.',415);const origin=req.headers.get('origin');if(origin&&origin!==url.origin)error('Cross-origin request denied.',403);}
if(path==='/api/workspaces'&&method==='GET'){const ws=await query(db,'SELECT w.*,m.role FROM workspaces w JOIN memberships m ON m.workspace_id=w.id WHERE m.user_id=? OR (m.user_id IS NULL AND m.email=?) ORDER BY w.created_at',u.id,u.email);return json({user:u,workspaces:ws});}
let body={};if(method!=='GET'){const raw=await req.text();if(raw.length>2e6)error('Request too large.',413);try{body=JSON.parse(raw)}catch{error('Invalid JSON.')}if(!body||typeof body!=='object'||Array.isArray(body))error('Invalid request.');}
if(path==='/api/workspaces'&&method==='POST'){const name=required(body.name,'Workspace name'),id=uid(),demo=body.demo===true,existing=await one(db,'SELECT COUNT(*) AS n FROM workspaces WHERE owner_id=?',u.id);if(existing.n>=15)error('Maximum 15 workspaces.');const currency=str(body.currency||'BDT').toUpperCase();if(!/^[A-Z]{3}$/.test(currency))error('Use a three-letter currency code.');await db.batch([q(db,'INSERT INTO workspaces(id,name,owner_id,currency,demo,budget,created_at) VALUES(?,?,?,?,?,?,?)',id,name,u.id,currency,demo?1:0,demo?250000:null,now()),q(db,'INSERT INTO memberships(workspace_id,email,user_id,role,created_at) VALUES(?,?,?,?,?)',id,u.email,u.id,'owner',now()),log(db,id,u.email,'Workspace created',name),...(demo?demoRecords(db,id):[])]);return json({id},201)}
const w=await membership(db,url.searchParams.get('workspace')||body.workspace,u);const role=w.role;
if(path==='/api/data'&&method==='GET'){const rows=await records(db,w.id);let data=analytics(rows,w);const members=role==='owner'||role==='manager'?await query(db,'SELECT email,role,created_at FROM memberships WHERE workspace_id=?',w.id):[];const audit=role==='owner'||role==='manager'?await query(db,'SELECT actor,action,detail,created_at FROM audit WHERE workspace_id=? ORDER BY created_at DESC LIMIT 100',w.id):[];if(role==='inventory'){const safeRows=rows.filter(x=>!['quote','cost'].includes(x.kind)).map(x=>x.kind==='order'?{...x,price:null}:x.kind==='product'?{...x,sale:null}:x);data={...data,totalSpend:null,missingSpend:null,spend:[],quoteCosts:[],risks:data.risks.filter(r=>!r.key.startsWith('price-')&&r.key!=='budget')};return json({workspace:{...w,budget:null},rows:safeRows,analytics:data,members,audit,permissions:{...perms,quote:[],cost:[]},role});}return json({workspace:w,rows,analytics:data,members,audit,permissions:perms,role});}
if(path==='/api/settings'&&method==='POST'){if(role!=='owner')error('Owner permission required.',403);const name=required(body.name,'Name'),budget=nonneg(body.budget,'Budget',true);await db.batch([q(db,'UPDATE workspaces SET name=?,budget=? WHERE id=?',name,budget,w.id),log(db,w.id,u.email,'Settings updated',name)]);return json({ok:true})}
if(path==='/api/team'&&method==='POST'){if(role!=='owner')error('Owner permission required.',403);const email=str(body.email).toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))error('Enter a valid email.');if(email===u.email)error('Cannot change the owner.');if(!roles.includes(body.role)||body.role==='owner')error('Select a valid role.');const old=await one(db,'SELECT role FROM memberships WHERE workspace_id=? AND email=?',w.id,email);if(old?.role==='owner')error('Cannot change the owner.');await db.batch([q(db,'INSERT INTO memberships(workspace_id,email,user_id,role,created_at) VALUES(?,?,NULL,?,?) ON CONFLICT(workspace_id,email) DO UPDATE SET role=excluded.role',w.id,email,body.role,now()),log(db,w.id,u.email,'Membership updated',email+' · '+body.role)]);return json({ok:true})}
if(path==='/api/team/remove'&&method==='POST'){if(role!=='owner')error('Owner permission required.',403);const email=str(body.email).toLowerCase();await db.batch([q(db,"DELETE FROM memberships WHERE workspace_id=? AND email=? AND role!='owner'",w.id,email),log(db,w.id,u.email,'Membership revoked',email)]);return json({ok:true})}
if(path==='/api/record'&&method==='POST'){
 const k=body.kind;if(!kinds.includes(k)||!perms[k].includes(role))error('Your role cannot modify this record.',403);const rows=await records(db,w.id);const old=body.id?ref(rows,body.id,k):null;
 if(old&&k==='order'&&old.status!=='draft')error('Only draft orders can be edited.');
 if(old&&k==='product'&&rows.some(r=>r.kind==='order'&&r.product===old.id&&r.receipts?.length)&&num(body.data?.stock)!==old.stock)error('Opening stock is locked after receipt. Record a stock adjustment.');
 const data=validate(k,body.data||{},rows,old,w.currency);if(role==='inventory'&&k==='product')data.sale=old?.sale??null;
 if(k==='risk'){if(role==='inventory'&&(data.key==='budget'||data.key.startsWith('price-')))error('Permission denied.',403);const prev=rows.find(r=>r.kind==='risk'&&r.key===data.key);if(prev){await db.batch([q(db,'UPDATE records SET data=?,version=version+1,updated_at=? WHERE id=? AND workspace_id=?',JSON.stringify(data),now(),prev.id,w.id),log(db,w.id,u.email,'Risk status',data.key+' · '+data.state)]);return json({ok:true,id:prev.id})}}
 const id=old?.id||uid();
 if(old){const res=await q(db,'UPDATE records SET data=?,version=version+1,updated_at=? WHERE id=? AND workspace_id=? AND version=?',JSON.stringify(data),now(),id,w.id,body.version??old.version).run();if(!res.meta.changes)error('Record changed. Refresh and try again.',409);await log(db,w.id,u.email,'Updated '+k,id).run()}
 else await db.batch([rec(db,w.id,k,data,id),log(db,w.id,u.email,'Created '+k,data.name||data.sku||id)]);
 return json({ok:true,id},old?200:201);
}
if(path==='/api/delete'&&method==='POST'){const rows=await records(db,w.id),r=rows.find(x=>x.id===body.id);if(!r)error('Record not found.',404);if(!perms[r.kind]?.includes(role))error('Permission denied.',403);if(r.kind==='order'&&r.status!=='draft')error('Only draft orders can be removed.');if(rows.some(x=>x.id!==r.id&&(x.supplier===r.id||x.product===r.id)))error('This record is linked to other records.');await db.batch([q(db,'DELETE FROM records WHERE id=? AND workspace_id=?',r.id,w.id),log(db,w.id,u.email,'Deleted '+r.kind,r.id)]);return json({ok:true})}
if(path==='/api/order/action'&&method==='POST'){const rows=await records(db,w.id),o=ref(rows,body.id,'order'),action=body.action;
 const allowed={request:['owner','manager','procurement'],approve:['owner','manager'],revise:['owner','manager','procurement'],order:['owner','manager','procurement'],receive:['owner','manager','procurement','inventory'],cancel:['owner','manager']};if(!allowed[action]?.includes(role))error('Permission denied.',403);
 const transitions={request:['draft','requested'],approve:['requested','approved'],order:['approved','ordered']};
 const {id,kind,version,created_at,updated_at,...d}=o;
 if(transitions[action]){if(d.status!==transitions[action][0])error('Order is not in the correct status.');if((action==='request'||action==='approve')&&(d.price===null||!d.due))error('Set a unit cost and promised date before requesting approval.');d.status=transitions[action][1];if(action==='order')d.orderedAt=day();}
 else if(action==='revise'){if(!['requested','approved'].includes(d.status))error('Only unplaced requests can be revised.');d.status='draft'}
 else if(action==='cancel'){if(!['draft','requested','approved','ordered'].includes(d.status)||d.receipts.length)error('Order cannot be cancelled after receipt.');d.status='cancelled'}
 else if(action==='receive'){if(!['ordered','partial'].includes(d.status))error('Only placed orders can receive goods.');const quantity=wholePositive(body.quantity,'Received quantity'),defective=int(body.defective??0,'Defective quantity'),date=iso(body.date,'Receipt date');const remaining=d.quantity-sum(d.receipts.map(x=>x.quantity));if(quantity>remaining||defective>quantity||date>day()||(d.orderedAt&&date<d.orderedAt)||d.receipts.some(r=>r.date>date))error('Receipt must be chronological, within remaining quantity, not future-dated, and defects cannot exceed quantity.');d.receipts.push({quantity,defective,date});d.status=quantity===remaining?'received':'partial';}
 const res=await q(db,'UPDATE records SET data=?,version=version+1,updated_at=? WHERE id=? AND workspace_id=? AND version=?',JSON.stringify(d),now(),id,w.id,version).run();if(!res.meta.changes)error('Order changed; refresh.',409);await log(db,w.id,u.email,'Order '+action,id).run();return json({ok:true})
}
if(path==='/api/import'&&method==='POST'){const k=body.kind;if(!['supplier','product','quote','demand','movement','cost'].includes(k)||!perms[k].includes(role))error('Import not allowed.',403);if(!Array.isArray(body.rows)||!body.rows.length||body.rows.length>500)error('Import 1–500 rows at a time.');const rows=await records(db,w.id),items=[],errors=[];for(const [i,r] of body.rows.entries()){try{const row={...r};for(const k of ['product','supplier'])if(row[k]&&!rows.some(x=>x.id===row[k]&&x.kind===k)){const matches=rows.filter(x=>x.kind===k&&(x.name.toLowerCase()===String(row[k]).toLowerCase()||x.sku?.toLowerCase()===String(row[k]).toLowerCase()));if(matches.length===1)row[k]=matches[0].id;}const valid=validate(body.kind,row,rows,null,w.currency);const id=uid();items.push({id,data:valid});rows.push({...valid,id,kind:body.kind});}catch(e){errors.push({row:i+2,message:e.message});}}if(errors.length)return json({errors,imported:0},422);if(body.preview)return json({imported:0,validated:items.length});await db.batch([...items.map(x=>rec(db,w.id,k,x.data,x.id)),log(db,w.id,u.email,'Imported '+k,items.length+' rows')]);return json({imported:items.length})}
return json({error:'Not found.'},404);
}
export default {async fetch(req,env){try{return await handle(req,env)}catch(e){if(!e.status)console.error(e);return json({error:e.status?e.message:'Unexpected server error. Please try again.'},e.status||500)}}};
export {analytics,validate,quoteCost,handle};
