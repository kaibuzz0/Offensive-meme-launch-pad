import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
function harness(sizeFor){
 const handlers=new Map(),scope='https://example.test/game/';
 const entries=new Set();
 const cache={addAll:async urls=>urls.forEach(url=>entries.add(url)),
   match:async url=>entries.has(url)?{ok:true,arrayBuffer:async()=>({byteLength:sizeFor(url)})}:undefined};
 const self={registration:{scope},location:{origin:new URL(scope).origin},addEventListener:(name,fn)=>handlers.set(name,fn)};
 const context={self,URL,caches:{open:async()=>cache}};
 vm.runInNewContext(source,context);
 return {entries,context,async install(){let result;handlers.get('install')({waitUntil:p=>result=p});return result;}};
}
test('offline game cache enforces entry and per-asset and aggregate byte limits',async()=>{
 const ok=harness(()=>1024);
 await ok.install();
 assert.ok(ok.entries.size<=80);
 assert.equal(vm.runInNewContext('GAME_MAX_ENTRIES',ok.context),80);
 assert.equal(vm.runInNewContext('GAME_MAX_BYTES',ok.context),12*1024*1024);
 assert.equal(vm.runInNewContext('GAME_MAX_RESPONSE_BYTES',ok.context),4*1024*1024);
 await assert.rejects(harness(()=>5*1024*1024).install(),/asset exceeds byte budget/);
 await assert.rejects(harness(()=>1024*1024).install(),/release exceeds byte budget/);
});
test('offline cache never includes wallet or remote API routes',async()=>{
 const h=harness(()=>1024);await h.install();
 assert.ok([...h.entries].every(url=>url.startsWith('https://example.test/game/')));
 assert.ok([...h.entries].every(url=>!/wallet|api|token|reward/.test(url)));
 assert.doesNotMatch(source,/cache\.put\(request,response\.clone\(\)\)/);
});