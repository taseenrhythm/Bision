import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {dirname,resolve} from 'node:path';
import {mkdirSync} from 'node:fs';
import {localDB} from '../tests/d1.mjs';
import worker from '../dist/server/index.js';
import {random,digest,equal,googleAuthorization,exchangeGoogleCode,configFromEnv} from './google-auth.mjs';

const MODULES=['Suppliers','Procurement','Inventory','Cost analysis','Predictive analytics','Risk center','Reports','Data import','Knowledge center'];
const OUTCOMES=['Worked as expected','Unexpected result','Could not complete'];
const DAY=86400000;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8'}});
const redirect=(url)=>new Response(null,{status:303,headers:{location:url}});
const page=(title,html)=>new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} · Bision</title><style>body{font:16px/1.6 system-ui,sans-serif;color:#eee7da;background:#1a1c20;margin:0;padding:24px}main{max-width:900px;margin:40px auto}a{color:#e2bd90}section{border:1px solid #4b4540;background:#24262b;padding:22px;margin:20px 0;border-radius:12px}h1,h2{font-family:Georgia,serif}label{display:block;margin:12px 0}select,button{font:inherit;color:inherit;background:#323238;border:1px solid #62564b;border-radius:8px;padding:10px}button{cursor:pointer;background:#b68d5e;color:#191c20;font-weight:bold}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:10px;border-bottom:1px solid #555}.sub{color:#c2b7a6}input{margin-right:8px}.scroll{overflow:auto}</style><main><a href="/">Bision · Return to dashboard</a>${html}</main></html>`,{headers:{'content-type':'text/html; charset=utf-8'}});
const opt=items=>items.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');
export function createBisionServer({config,dbPath=':memory:',exchange=exchangeGoogleCode}){
  if(dbPath!==':memory:')mkdirSync(dirname(resolve(dbPath)),{recursive:true});
  const db=new DatabaseSync(dbPath), business=localDB(db);
  db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,email TEXT NOT NULL,created INTEGER NOT NULL,last_login INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS login_pending(key TEXT PRIMARY KEY,state TEXT NOT NULL,nonce TEXT NOT NULL,verifier TEXT NOT NULL,expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS test_reports(account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,module TEXT NOT NULL,outcome TEXT NOT NULL,rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),updated INTEGER NOT NULL,PRIMARY KEY(account_id,module));`);
  const cleanup=()=>{const n=Date.now();db.prepare('DELETE FROM login_pending WHERE expires<=?').run(n);db.prepare('DELETE FROM sessions WHERE expires<=?').run(n);db.prepare('DELETE FROM test_reports WHERE updated<=?').run(n-90*DAY);};
  const cookie=(name,val,seconds)=>`${name}=${val}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${config.secure?'; Secure':''}`;
  const names=config.secure?{session:'__Host-bision_session',pending:'__Host-bision_pending'}:{session:'bision_session',pending:'bision_pending'};
  const cookies=req=>Object.fromEntries((req.headers.get('cookie')||'').split(';').map(x=>x.trim().split('=').slice(0,2)).filter(x=>x.length===2));
  const getUser=req=>{const raw=cookies(req)[names.session];if(!raw||!/^[-_A-Za-z0-9]{43}$/.test(raw))return null;return db.prepare('SELECT a.id,a.email FROM accounts a JOIN sessions s ON a.id=s.account_id WHERE s.key=? AND s.expires>?').get(digest(raw),Date.now())||null;};
  const isAdmin=u=>!!u&&!!config.adminEmail&&u.email===config.adminEmail;
  const withCookies=(response,...values)=>{for(const v of values)response.headers.append('set-cookie',v);return response;};
  const deny=()=>json({error:'Sign in with Google to continue.'},401);
  const sameOrigin=req=>req.headers.get('origin')===config.origin;
  const testingPage=u=>{
    const own=db.prepare('SELECT module,outcome,rating,updated FROM test_reports WHERE account_id=? ORDER BY module').all(u.id);
    const summary=isAdmin(u)?db.prepare('SELECT module,COUNT(*) reports,SUM(outcome=\'Worked as expected\') passed,ROUND(AVG(rating),2) mean FROM test_reports GROUP BY module ORDER BY module').all():[];
    const counts=isAdmin(u)?db.prepare('SELECT COUNT(*) total,SUM(last_login>=?) active FROM accounts').get(Date.now()-30*DAY):null;
    return page('Testing & privacy',`<h1>Testing & privacy</h1><p>Try Bision using its built-in fictional sample workspace. If you choose, share a structured test result to help improve it. No workspace records, uploaded files, email addresses or passwords are included in testing reports.</p><section><h2>Submit a sample test result</h2><form method="post" action="/testing/submit"><label>Module <select name="module" required>${opt(MODULES)}</select></label><label>Result <select name="outcome" required>${opt(OUTCOMES)}</select></label><label>Ease of use (1–5) <select name="rating" required>${opt([1,2,3,4,5])}</select></label><label><input type="checkbox" name="consent" value="yes" required> I voluntarily agree to share this fictional-data test result with Bision for up to 90 days. I can withdraw it below. This is optional and does not affect access.</label><button>Submit test result</button></form></section><section><h2>Your submitted results</h2>${own.length?`<div class="scroll"><table><tr><th>Module</th><th>Result</th><th>Rating</th></tr>${own.map(r=>`<tr><td>${esc(r.module)}</td><td>${esc(r.outcome)}</td><td>${r.rating}/5</td></tr>`).join('')}</table></div><form method="post" action="/testing/withdraw"><p>Withdraw every test result you have shared. This does not affect your account or workspaces.</p><button>Withdraw my reports</button></form>`:'<p>No testing data shared.</p>'}</section><section><h2>Account data</h2><p>Bision uses your verified Google email and stable account identifier to recognize your account and manage team access. It also keeps registration and last sign-in dates. Google passwords and Google tokens are never saved. Test reports are linked internally only to allow withdrawal and replace repeated submissions; the administrator sees aggregate results, not individual identities.</p><p>Only submit fictional business records during testing. Your private workspaces are not automatically shared. For account deletion or access requests, contact the Bision operator.</p></section>${isAdmin(u)?`<section><h2>Administrator · testing overview</h2><p>Registered accounts: <strong>${counts.total}</strong> · Active in last 30 days: <strong>${counts.active||0}</strong></p><p>Only voluntary fictional-data test results are counted. Results are hidden for modules with fewer than three contributors to reduce identifiability.</p><div class="scroll"><table><tr><th>Module</th><th>Reports</th><th>Passed</th><th>Average rating</th></tr>${summary.filter(r=>r.reports>=3).map(r=>`<tr><td>${esc(r.module)}</td><td>${r.reports}</td><td>${r.passed}</td><td>${r.mean}/5</td></tr>`).join('')}</table></div><p><a href="/testing/export.csv">Download aggregate CSV</a></p></section>`:''}`);
  };
  async function route(req){
    cleanup();const url=new URL(req.url),path=url.pathname,method=req.method;
    if(method==='POST'&&!sameOrigin(req))return json({error:'Cross-origin request denied.'},403);
    if(path==='/auth/google'&&method==='GET'){
      const p={key:random(),state:random(),nonce:random(),verifier:random(),expires:Date.now()+10*60*1000};
      db.prepare('INSERT INTO login_pending VALUES(?,?,?,?,?)').run(digest(p.key),p.state,p.nonce,p.verifier,p.expires);
      return withCookies(redirect(googleAuthorization(config,p)),cookie(names.pending,p.key,600));
    }
    if(path==='/auth/google/callback'&&method==='GET'){
      const raw=cookies(req)[names.pending],state=url.searchParams.get('state'),code=url.searchParams.get('code');
      const p=raw&&db.prepare('SELECT * FROM login_pending WHERE key=?').get(digest(raw));
      if(p)db.prepare('DELETE FROM login_pending WHERE key=?').run(p.key);
      const fail=()=>withCookies(page('Sign-in unsuccessful','<h1>Google sign-in could not be completed.</h1><p>Check that you selected an allowed Gmail or Google Workspace account and try again.</p><p><a href="/auth/google">Try Google sign-in again</a></p>'),cookie(names.pending,'',0));
      if(!p||p.expires<=Date.now()||!equal(p.state,state)||!code||code.length>4096)return fail();
      try{
        const u=await exchange(config,code,p),n=Date.now();
        // Old/expired identity cookies are replaced, and tokens never reach browser storage or SQLite.
        db.prepare('INSERT INTO accounts VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET email=excluded.email,last_login=excluded.last_login').run(u.id,u.email,n,n);
        const old=cookies(req)[names.session];if(old)db.prepare('DELETE FROM sessions WHERE key=?').run(digest(old));
        const session=random();db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(session),u.id,n+7*DAY);
        return withCookies(redirect('/'),cookie(names.pending,'',0),cookie(names.session,session,604800));
      }catch{return fail();}
    }
    const u=getUser(req);
    if(path==='/privacy'&&method==='GET')return page('Privacy information','<h1>Privacy &amp; testing</h1><section><h2>Google sign-in</h2><p>Bision uses verified Google email, a stable account identifier, registration date and last sign-in date to provide account and workspace access. It never stores Google passwords or Google tokens.</p><h2>Private business records</h2><p>Workspace records are available only to your account and teammates with assigned access. Do not use real business data during the pilot.</p><h2>Optional testing</h2><p>After sign-in, you may voluntarily submit a module, outcome and rating about fictional-data tests. The administrator sees account counts and aggregate testing results, not individual reports. Test reports are removed after 90 days when the application next processes requests, or sooner if you withdraw them. This is optional and will not affect access.</p><p>Contact the Bision operator to request account removal or assistance with your data.</p><p><a href="/auth/google">Continue with Google</a></p></section>');
    if(path==='/auth/logout'&&method==='POST'){
      const raw=cookies(req)[names.session];if(raw)db.prepare('DELETE FROM sessions WHERE key=?').run(digest(raw));
      return withCookies(redirect('/'),cookie(names.session,'',0));
    }
    if(path==='/testing'&&method==='GET')return u?testingPage(u):redirect('/');
    if(path==='/testing/submit'&&method==='POST'){
      if(!u)return deny();
      const f=await req.formData(),module=f.get('module'),outcome=f.get('outcome'),rating=Number(f.get('rating'));
      if(f.get('consent')!=='yes'||!MODULES.includes(module)||!OUTCOMES.includes(outcome)||!Number.isInteger(rating)||rating<1||rating>5)return json({error:'A valid result and voluntary consent are required.'},400);
      db.prepare('INSERT INTO test_reports VALUES(?,?,?,?,?) ON CONFLICT(account_id,module) DO UPDATE SET outcome=excluded.outcome,rating=excluded.rating,updated=excluded.updated').run(u.id,module,outcome,rating,Date.now());
      return redirect('/testing');
    }
    if(path==='/testing/withdraw'&&method==='POST'){
      if(!u)return deny();db.prepare('DELETE FROM test_reports WHERE account_id=?').run(u.id);return redirect('/testing');
    }
    if(path==='/testing/export.csv'&&method==='GET'){
      if(!isAdmin(u))return json({error:'Administrator permission required.'},403);
      const rows=db.prepare('SELECT module,COUNT(*) reports,SUM(outcome=\'Worked as expected\') passed,ROUND(AVG(rating),2) mean FROM test_reports GROUP BY module HAVING COUNT(*)>=3 ORDER BY module').all();
      return new Response('Module,Reports,Passed,Average rating\n'+rows.map(r=>[r.module,r.reports,r.passed,r.mean].join(',')).join('\n')+'\n',{headers:{'content-type':'text/csv;charset=utf-8','content-disposition':'attachment; filename="bision-testing-aggregate.csv"'}});
    }
    if(path.startsWith('/api/')&&!u)return deny();
    const headers=new Headers(req.headers);
    for(const k of [...headers.keys()])if(k.startsWith('oai-authenticated-'))headers.delete(k);
    if(u){headers.set('oai-authenticated-user-id',u.id);headers.set('oai-authenticated-user-email',u.email);}
    const forwarded=new Request(req.url,{method,headers,body:!['GET','HEAD'].includes(method)?await req.arrayBuffer():undefined});
    return worker.fetch(forwarded,{DB:business});
  }
  let queue=Promise.resolve();
  const http=createServer(async(req,res)=>{
    try{
      if(!req.url?.startsWith('/')||req.url.startsWith('//')){res.writeHead(400);return res.end('Invalid path');}
      if(req.headers.host!==new URL(config.origin).host){res.writeHead(403);return res.end('Invalid host');}
      if(!['GET','HEAD','POST'].includes(req.method)){res.writeHead(405);return res.end();}
      const buf=[];let bytes=0;for await(const x of req){bytes+=x.length;if(bytes>2_100_000){res.writeHead(413);return res.end('Request too large.')}buf.push(x);}
      const request=new Request(config.origin+req.url,{method:req.method,headers:new Headers(Object.entries(req.headers).flatMap(([k,v])=>v===undefined?[]:[[k,Array.isArray(v)?v.join(', '):v]])),body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(buf)});
      const next=queue.then(()=>route(request));queue=next.catch(()=>{});const response=await next;
      const headers=Object.fromEntries(response.headers);const setCookies=response.headers.getSetCookie();if(setCookies.length)headers['set-cookie']=setCookies;
      Object.assign(headers,{'cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff','x-frame-options':'DENY','permissions-policy':'camera=(), microphone=(), geolocation=()','content-security-policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"});
      if(config.secure)headers['strict-transport-security']='max-age=31536000';
      res.writeHead(response.status,headers);res.end(Buffer.from(await response.arrayBuffer()));
    }catch{if(!res.headersSent)res.writeHead(500,{'cache-control':'no-store'});res.end('Bision could not complete the request.');}
  });
  http.on('close',()=>db.close());
  return {server:http,db};
}

if(process.argv[1]&&resolve(process.argv[1])===new URL(import.meta.url).pathname){
  const config=configFromEnv(),port=Number(process.env.PORT||new URL(config.origin).port||3000);
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT.');
  const {server}=createBisionServer({config,dbPath:process.env.BISION_DB_PATH||'.local/bision-google.sqlite'});
  server.listen(port,config.secure?'0.0.0.0':'127.0.0.1',()=>console.log('Bision Google edition running; configured origin: '+config.origin));
}
