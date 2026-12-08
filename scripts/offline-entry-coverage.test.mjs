import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import vm from 'node:vm';
const root=resolve(import.meta.dirname,'..');
const read=name=>readFileSync(resolve(root,name),'utf8');
const scope='https://example.test/game/';
const context={URL,self:{registration:{scope},addEventListener(){}}};
vm.runInNewContext(read('sw.js'),context);
const files=Array.from(vm.runInNewContext('SOLO_FILES',context));
const scripts=Array.from(vm.runInNewContext('SOLO_SCRIPTS',context));
const required=['city.html','city.css','city-core.js','city-biomes.js','city-frontier.js','city-worldgen.js','city-terrain-world.js','city-voxel-world.js','city-voxel-renderer.js','city-voxel-physics.js','city-road-building.js','city-terrain-mode.js','city-voxel-mesh-worker.js'];
test('offline allowlist covers the canonical Solo dependency chain',()=>{
 for(const name of required){assert.ok(files.includes(name),name);assert.ok(existsSync(resolve(root,name)),name);}
 const html=read('city.html');
 for(const name of scripts.filter(name=>name!=='city-voxel-mesh-worker.js'))assert.ok(html.includes('src="'+name),name);
 for(const m of read('city-voxel-mesh-worker.js').matchAll(/['"]([^'"]+\.js)['"]/g))assert.ok(scripts.includes(m[1]),m[1]);
 assert.ok(html.includes('href="city.css'));
});
test('public entry assets exist but online-only features are not included in offline Solo',()=>{
 for(const entry of ['index.html','city.html']){
  const deps=[...read(entry).matchAll(/(?:src|href)\s*=\s*["']([^"']+\.(?:js|css)(?:\?[^"']*)?)["']/g)].map(m=>m[1].split('?')[0]).filter(p=>!/^(?:https?:)?\/\//i.test(p));
  assert.ok(deps.length>0);
  for(const path of deps){assert.ok(!path.includes('..'),path);assert.ok(existsSync(resolve(root,path)),path);}
 }
 for(const name of ['pwa.js','wallet-mobile.js','tokens.js','city-network.js','city.js','city-room-client.js'])assert.ok(!files.includes(name),name);
});