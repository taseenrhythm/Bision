import {createServer} from 'node:http';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {localDB} from '../tests/d1.mjs';
import worker from '../dist/server/index.js';

const memory=process.argv.includes('--memory');
const port=Number(process.env.PORT||3000);
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('PORT must be a valid TCP port.');
const dir=resolve('.local');
if(!memory)mkdirSync(dir,{recursive:true});
const db=localDB(memory?':memory:':resolve(dir,'bision.sqlite'));

// Local-only identity; never expose this server through a tunnel/reverse proxy.
const allowedHosts=new Set(['127.0.0.1:'+port,'localhost:'+port]);
let queue=Promise.resolve();
const server=createServer(async(req,res)=>{
 try{
  const host=req.headers.host;
  if(!allowedHosts.has(host)){res.writeHead(403);return res.end('Local access only.');}
  const origin='http://'+host;
  if(req.headers.origin&&req.headers.origin!==origin){res.writeHead(403);return res.end('Cross-origin request denied.');}
  if(req.headers['sec-fetch-site']==='cross-site'){res.writeHead(403);return res.end('Cross-site request denied.');}
  if(!req.url?.startsWith('/')||req.url.startsWith('//')){res.writeHead(400);return res.end('Invalid request path.');}
  let size=0;const buf=[];
  for await(const x of req){size+=x.length;if(size>2_100_000){res.writeHead(413);return res.end('Request too large.');}buf.push(x)}
  const headers=new Headers();
  for(const [k,v] of Object.entries(req.headers))if(v!==undefined)headers.set(k,Array.isArray(v)?v.join(', '):v);
  headers.set('oai-authenticated-user-id','bision-local-owner');
  headers.set('oai-authenticated-user-email','local-owner@example.test');
  headers.delete('oai-authenticated-user-full-name');
  const request=new Request(origin+req.url,{method:req.method,headers,body:!['GET','HEAD'].includes(req.method)?Buffer.concat(buf):undefined});
  // Serialize operations to protect SQLite transactions from interleaving.
  const next=queue.then(()=>worker.fetch(request,{DB:db}));
  queue=next.then(()=>undefined,()=>undefined);
  const response=await next;
  res.writeHead(response.status,Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
 }catch(err){if(!res.headersSent)res.writeHead(500);res.end('Local server error.');console.error(err)}
});
server.on('error',err=>{console.error('Could not start Bision:',err.message);process.exitCode=1;});
server.listen(port,'127.0.0.1',()=>{
 console.log('\nBision is ready at http://127.0.0.1:'+port+'/');
 console.log(memory?'Demo development mode: data is lost on exit.':'Local records persist in .local/bision.sqlite.');
 console.log('Single-user local mode only. Do not expose this server to the public.\nPress Ctrl+C to stop.\n');
});
