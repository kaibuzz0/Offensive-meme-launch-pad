import http from 'node:http';
import {randomBytes} from 'node:crypto';
import {holdingsService} from './city-holdings.mjs';
import {createThemeLookup} from './city-wallet-theme.mjs';
import {createRooms} from './city-rooms.mjs';
import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const scope={};for(const file of ['city-core.js','city-arcade.js','city-rise.js','city-interiors.js','city-clans.js','city-territory.js','city-civilians.js','city-monk.js'])vm.runInNewContext(await fs.readFile(path.join(root,file),'utf8'),scope);
const {Engine}=scope.MemeCityCore;
const tokenScope={window:{}};for(const f of ['tokens.js','launchpad-config.js'])vm.runInNewContext(await fs.readFile(path.join(root,f),'utf8'),tokenScope);
const projectTokens=[tokenScope.window.LAUNCHPAD_CONFIG.platformToken,...tokenScope.window.MEME_TOKENS.filter(t=>t.mint)];
const mints=Object.fromEntries(projectTokens.map(t=>[t.id,t.mint]));
const contentTypes={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mp4':'video/mp4','.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
const files=new Set(['index.html','beta.html','creators.html','city.html','city-roadmap.html','city-world2-preview.html','city-world2-preview.js','city-world2-simulation.js','city-topology.js','city-nav.js','city-map.js','city-save.js','city-center-save.js','city-migration.js','city-world2.js','city-world2-registry.js','city.css','city.js','city-worldgen.js','city-terrain-world.js','city-voxel-world.js','city-voxel-renderer.js','city-voxel-mesh-worker.js','city-voxel-physics.js','city-road-building.js','city-terrain-mode.js','city-core.js','city-biomes.js','city-frontier.js','city-mining.js','city-mine-visuals.js','city-graphics.js','city-live-3d.js','city-arcade.js','city-rise.js','city-interiors.js','city-clans.js','city-territory.js','city-civilians.js','city-monk.js','city-room-visuals.js','city-rise-visuals.js','city-visuals.js','city-districts.js','city-network.js','city-room-client.js','styles.css','app.js','tokens.js','launchpad-config.js','trade-core.js','trade.js','share-core.js','social.js','pwa.js','wallet-mobile.js','sw.js','manifest.webmanifest','offline.html','launchpad.js','launchpad.css']);
export function createCityServer({origins=[],now=()=>Date.now(),themeReader=null,holdingsReader=null}={}){
 const holdings=holdingsReader||holdingsService({mints,now});
 const theme=themeReader||createThemeLookup({tokens:projectTokens,now});
 const themeRates=new Map(),soloRates=new Map(),soloProofs=new Map();
 function cleanSolo(){for(const [id,proof]of soloProofs)if(proof.expires<=now())soloProofs.delete(id);}
 function soloRate(ip){
  const stamp=now();let entry=soloRates.get(ip);
  if(!entry||stamp-entry.start>=60000)soloRates.set(ip,entry={start:stamp,count:0});
  if(++entry.count>8){const e=Error('Too many wallet proof requests. Retry shortly.');e.status=429;throw e;}
  if(soloRates.size>600)for(const [key,value]of soloRates)if(stamp-value.start>60000)soloRates.delete(key);
 }
 const service=createRooms(Engine,{now}),engine=service.first.engine,sessions=service.sessions,streams=new Map();
 const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));};
 const server=http.createServer({requestTimeout:15000,headersTimeout:10000,maxHeaderSize:8192},async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  const origin=req.headers.origin,own=`${req.socket.encrypted?'https':'http'}://${req.headers.host}`;
  const originAllowed=!origin||origin===own||origin===`https://${req.headers.host}`||origins.includes(origin);
  if(origin&&originAllowed){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');}
  let url;try{url=new URL(req.url,'http://local');}catch{return json(res,400,{error:'Invalid URL.'});}
  if(url.pathname.startsWith('/api/city/')){
   if(!originAllowed)return json(res,403,{error:'Origin is not allowed.'});
   res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");
   if(req.method==='OPTIONS'){res.writeHead(204,{'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Max-Age':'600'});return res.end();}
   try{
    const route=url.pathname.slice('/api/city'.length);
    if(route==='/health'&&req.method==='GET')return json(res,200,service.health());
    if(route==='/theme'&&req.method==='GET'){
      // Public read-only cosmetic lookup. Never interpreted as wallet verification.
      const address=url.searchParams.get('address'),ip=req.socket.remoteAddress||'unknown',stamp=now();
      let entry=themeRates.get(ip);
      if(!entry||stamp-entry.start>=60000)themeRates.set(ip,entry={start:stamp,count:0});
      if(++entry.count>25)return json(res,429,{error:'Too many theme requests. Retry shortly.'});
      if(themeRates.size>600)for(const [key,value]of themeRates)if(stamp-value.start>60000)themeRates.delete(key);
      const result=await theme.lookup(address);
      return json(res,200,result);
    }
    let body={};if(req.method==='POST'){
     if(!String(req.headers['content-type']).startsWith('application/json'))return json(res,415,{error:'Use application/json.'});
     let data='';for await(const chunk of req){data+=chunk;if(Buffer.byteLength(data)>4096)return json(res,413,{error:'Request is too large.'});}try{body=JSON.parse(data);}catch{return json(res,400,{error:'Invalid JSON.'});}if(!body||typeof body!=='object'||Array.isArray(body))return json(res,400,{error:'Invalid action body.'});
    }
    // An independent, signed cosmetic proof session works in ordinary solo play.
    // It never grants a multiplayer identity, spending authority or permanent save.
    if(route==='/solo-wallet/challenge'&&req.method==='POST'){
     soloRate(req.socket.remoteAddress||'unknown');cleanSolo();
     if(soloProofs.size>=1024){const e=Error('Wallet verification is busy. Retry shortly.');e.status=503;throw e;}
     const id='solo-'+randomBytes(24).toString('hex'),session={id};
     const challenge=holdings.challenge(session,body.address);
     soloProofs.set(id,{session,expires:now()+12*60*1000,absoluteExpiry:now()+8*60*60*1000,verified:false});
     return json(res,200,{...challenge,proofId:id});
    }
    if(route==='/solo-wallet/check'&&req.method==='POST'){
     cleanSolo();const proof=soloProofs.get(body.proofId);
     if(!proof){const e=Error('Solo wallet proof expired. Sign a new challenge.');e.status=401;throw e;}
     if(!proof.verified&&typeof body.signature!=='string'){const e=Error('Sign the ownership challenge first.');e.status=401;throw e;}
     if(proof.verified&&body.signature!==undefined){const e=Error('Wallet challenge has already been used.');e.status=400;throw e;}
     const result=await holdings.check(proof.session,{},body);
     // A revoked or expired challenge cannot be revived by a late RPC response.
     if(soloProofs.get(body.proofId)!==proof||proof.expires<=now()){
      const e=Error('Solo wallet proof was revoked or expired during verification.');e.status=401;throw e;
     }
     proof.verified=true;
     // Active players retain their cosmetic via fresh on-chain balance checks.
     // Idle sessions expire in 12 minutes; every session must be re-signed
     // after eight hours even if it was continuously used.
     proof.expires=Math.min(proof.absoluteExpiry,now()+12*60*1000);
     return json(res,200,{...result,verifiedOwnership:true});
    }
    if(route==='/solo-wallet/revoke'&&req.method==='POST'){
     if(typeof body.proofId==='string')soloProofs.delete(body.proofId);
     return json(res,200,{ok:true});
    }
    if(route==='/join'&&req.method==='POST'){
     return json(res,201,service.join(body,req.socket.remoteAddress||'unknown'));
    }
    const token=String(req.headers.authorization||'').replace(/^Bearer /,''),session=service.auth(token);
    if(route==='/wallet/challenge'&&req.method==='POST')return json(res,200,holdings.challenge(session,body.address));
    if(route==='/wallet/check'&&req.method==='POST')return json(res,200,await holdings.check(session,service.rooms.get(session.room).engine.player(session.id),body));
    if(route==='/wallet/disconnect'&&req.method==='POST'){session.walletEpoch=(session.walletEpoch||0)+1;delete session.walletAddress;delete session.walletChallenge;service.rooms.get(session.room).engine.player(session.id).holder=null;return json(res,200,{ok:true});}
    if(route==='/events'&&req.method==='GET'){
     streams.get(token)?.end();streams.set(token,res);res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no'});res.write(JSON.stringify(service.snapshot(session))+'\n');req.on('close',()=>{if(streams.get(token)===res)streams.delete(token);});return;
    }
    if(route==='/input'&&req.method==='POST'){service.input(session,body);return json(res,200,{ok:true});}
    if(route==='/action'&&req.method==='POST')return json(res,200,service.action(session,body));
    if(route==='/state'&&req.method==='GET')return json(res,200,service.snapshot(session));
    if(route==='/leave'&&req.method==='POST'){streams.get(token)?.end();streams.delete(token);service.leave(token);return json(res,200,{ok:true});}
    return json(res,404,{error:'Unknown room endpoint.'});
   }catch(e){return json(res,e.status||400,{error:e.message});}
  }
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);return res.end();}
  try{
   const relative=decodeURIComponent(url.pathname).replace(/^\//,'')||'index.html';
   if(relative==='city-network.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});return res.end("window.MEME_CITY_NETWORK=Object.freeze({enabled:true,apiBase:'/api/city'});");}
   if(!files.has(relative)&&!/^assets\/[a-zA-Z0-9_/-]+\.(webp|png|svg|jpg|mp4)$/.test(relative)&&!/^tokens\/[a-z-]+\/(index.html)?$/.test(relative)){res.writeHead(404);return res.end('Not found');}
   const file=path.resolve(root,relative.endsWith('/')?relative+'index.html':relative);if(!file.startsWith(root)){res.writeHead(403);return res.end();}
   const media=path.extname(file)==='.mp4';
   const stat=await fs.stat(file);
   if(!stat.isFile()){res.writeHead(404);return res.end('Not found');}
   const headers={'Content-Type':contentTypes[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Length':stat.size};
   if(media){
    headers['Accept-Ranges']='bytes';
    if(req.headers.range){
     const match=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
     let start=match?.[1]?Number(match[1]):0,end=match?.[2]?Number(match[2]):stat.size-1;
     if(match&&!match[1]&&match[2]){start=Math.max(0,stat.size-Number(match[2]));end=stat.size-1;}
     if(!match||(!match[1]&&!match[2])||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=stat.size||start>end||stat.size===0){
      res.writeHead(416,{'Content-Range':`bytes */${stat.size}`,'Accept-Ranges':'bytes'});return res.end();
     }
     end=Math.min(end,stat.size-1);
     res.writeHead(206,{...headers,'Content-Range':`bytes ${start}-${end}/${stat.size}`,'Content-Length':end-start+1});
     if(req.method==='HEAD')return res.end();
     const stream=createReadStream(file,{start,end});
     stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());return stream.pipe(res);
    }
    res.writeHead(200,headers);
    if(req.method==='HEAD')return res.end();
    const stream=createReadStream(file);
    stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());return stream.pipe(res);
   }
   if(req.method==='HEAD'){res.writeHead(200,headers);return res.end();}
   const data=await fs.readFile(file);
   res.writeHead(200,{...headers,'Content-Length':data.length});res.end(data);
  }catch{res.writeHead(404);res.end('Not found');}
 });
 const tick=setInterval(()=>service.advance(),50);
 const publish=setInterval(()=>{for(const [token,res]of streams){const s=sessions.get(token);if(!s){res.end();streams.delete(token);continue;}if(res.writableLength>262144){res.destroy();streams.delete(token);continue;}res.write(JSON.stringify(service.snapshot(s))+'\n');}},100);
 const reap=setInterval(()=>service.reap(),5000);
 server.maxConnections=256;server.keepAliveTimeout=5000;server.maxHeadersCount=40;
 server.on('close',()=>{clearInterval(tick);clearInterval(publish);clearInterval(reap);for(const r of streams.values())r.end();});
 return {server,engine,service};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const portFlag=process.argv.indexOf('--port');
 const port=Number(process.env.PORT||(portFlag>=0?process.argv[portFlag+1]:8787)),origins=String(process.env.CITY_ALLOWED_ORIGINS||'https://kaibuzz0.github.io').split(',').filter(Boolean);
 const {server}=createCityServer({origins});server.listen(port,'0.0.0.0',()=>console.log(`Meme City room server listening on port ${port}. Open /city.html. Temporary play-credit accounts only.`));
}
