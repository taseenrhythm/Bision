import {createHash,createPublicKey,randomBytes,timingSafeEqual,verify} from 'node:crypto';
export const random = () => randomBytes(32).toString('base64url');
export const digest = s => createHash('sha256').update(s).digest('base64url');
export const equal = (a,b) => typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export function googleAuthorization(config, {state,nonce,verifier}) {
  const u=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.search=new URLSearchParams({client_id:config.clientId,redirect_uri:config.origin+'/auth/google/callback',response_type:'code',scope:'openid email',state,nonce,code_challenge:digest(verifier),code_challenge_method:'S256',prompt:'select_account'});
  return u.toString();
}
function parsePart(s){return JSON.parse(Buffer.from(s,'base64url').toString('utf8'));}
export function verifyGoogleToken(token, {clientId,nonce,keys,now=Math.floor(Date.now()/1000)}) {
  if(typeof token!=='string'||token.length>16000)throw Error('Invalid identity token.');
  const parts=token.split('.');if(parts.length!==3||parts.some(p=>!p||!/^[A-Za-z0-9_-]+$/.test(p)))throw Error('Invalid identity token.');
  const h=parsePart(parts[0]),c=parsePart(parts[1]);
  if(h.alg!=='RS256'||typeof h.kid!=='string')throw Error('Unsupported identity signature.');
  const key=keys.find(k=>k.kid===h.kid&&k.kty==='RSA'&&(!k.use||k.use==='sig')&&(!k.alg||k.alg==='RS256'));
  if(!key||!verify('RSA-SHA256',Buffer.from(parts.slice(0,2).join('.')),createPublicKey({key,format:'jwk'}),Buffer.from(parts[2],'base64url')))throw Error('Identity signature failed.');
  if(!['https://accounts.google.com','accounts.google.com'].includes(c.iss)||c.aud!==clientId||(c.azp!==undefined&&c.azp!==clientId)||!Number.isInteger(c.exp)||c.exp<=now||!Number.isInteger(c.iat)||c.iat>now+60||!equal(c.nonce,nonce))throw Error('Identity claims failed.');
  if(typeof c.sub!=='string'||!c.sub||c.sub.length>255||c.email_verified!==true||typeof c.email!=='string'||c.email.length>254||!/^\S+@\S+\.\S+$/.test(c.email))throw Error('Verified email required.');
  // Email invitations are trusted only for Gmail and verified managed Google Workspace addresses.
  const email=c.email.toLowerCase(),domain=email.split('@').at(-1);
  if(domain!=='gmail.com'&&(!c.hd||c.hd.toLowerCase()!==domain))throw Error('Use a Gmail or managed Google Workspace address.');
  return {id:'google:'+c.sub,email};
}
export async function exchangeGoogleCode(config,code,pending,fetcher=fetch) {
  const r=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',redirect:'error',headers:{'content-type':'application/x-www-form-urlencoded','accept':'application/json'},body:new URLSearchParams({code,client_id:config.clientId,client_secret:config.clientSecret,redirect_uri:config.origin+'/auth/google/callback',grant_type:'authorization_code',code_verifier:pending.verifier}),signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('Google authentication failed.');
  const {id_token}=await r.json();
  const jwks=await fetcher('https://www.googleapis.com/oauth2/v3/certs',{redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!jwks.ok)throw Error('Identity verification unavailable.');
  return verifyGoogleToken(id_token,{clientId:config.clientId,nonce:pending.nonce,keys:(await jwks.json()).keys});
}
export function configFromEnv(env=process.env){
  const origin=new URL(env.PUBLIC_ORIGIN||'http://127.0.0.1:3000');
  if(origin.origin!==origin.href.slice(0,-1)||origin.username||origin.password||origin.search||origin.hash)throw Error('PUBLIC_ORIGIN must be an origin without a path.');
  if(origin.protocol!=='https:'&&!(origin.protocol==='http:'&&['localhost','127.0.0.1'].includes(origin.hostname)))throw Error('HTTPS required outside localhost.');
  const clientId=env.GOOGLE_CLIENT_ID,clientSecret=env.GOOGLE_CLIENT_SECRET;
  if(!clientId||!clientSecret)throw Error('Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET before starting.');
  return {origin:origin.origin,clientId,clientSecret,adminEmail:(env.BISION_ADMIN_EMAIL||'').trim().toLowerCase(),secure:origin.protocol==='https:'};
}
