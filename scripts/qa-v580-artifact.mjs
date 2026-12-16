import {createRequire} from 'node:module';
import {readFileSync,existsSync} from 'node:fs';
import {createServer} from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire('C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const {chromium}=require('playwright');
const root=process.argv[2];
const server=createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 const file=path.join(root,pathname==='/'?'index.html':pathname);
 if(!existsSync(file)){res.writeHead(404);res.end();return;}
 let data=readFileSync(file);
 if(pathname.includes('index-V580-UNICO.js')) data=Buffer.from(data.toString().replace(/(\w+)\.createRoot\(document.getElementById\("root"\)\)/,'(globalThis.qaRoot=$1.createRoot(document.getElementById("root")))'));
 res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(data);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,channel:'msedge'});
try{
 const page=await browser.newPage();
 await page.route('**/api/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('groups-catalog')?{groups:['Grupo QA']}:{users:[],profiles:[]}}));
 await page.goto(`http://127.0.0.1:${server.address().port}/`);
 await page.waitForFunction(()=>globalThis.qaRoot);
 await page.evaluate(async()=>{
  const main=await import('/assets/index-V580-UNICO.js?v=V580-DISENO-V575-GRUPOS-ENTRADA-UNICA-20261124');
  const module=await import('/assets/UsersPermissionsWorkspace-V580-UNICO.js');
  globalThis.qaRoot.render(main.j.jsx(module.U,{session:{id:'qa',permissions:{canManageUsers:true}}}));
 });
 await page.getByRole('button',{name:'Nuevo usuario',exact:true}).click();
 const departments=await page.getByLabel('Departamento',{exact:true}).locator('option').evaluateAll(items=>items.filter(i=>!i.disabled&&i.value).map(i=>i.value));
 let checked=0;
 for(const department of departments){
  await page.getByRole('button',{name:'Cerrar usuario',exact:true}).click();
  await page.getByRole('button',{name:'Nuevo usuario',exact:true}).click();
  await page.getByLabel('Perfil predeterminado').selectOption('SUPPORT');
  await page.getByLabel('Departamento',{exact:true}).selectOption(department);
  const profiles=await page.getByLabel('Perfil predeterminado').locator('option').evaluateAll(items=>items.filter(i=>!i.disabled&&i.value).map(i=>i.value));
  for(const profile of profiles){
   await page.getByLabel('Perfil predeterminado').selectOption(profile);
   assert(await page.getByRole('button',{name:'Grupos asignados (0)',exact:true}).isVisible());checked++;
  }
 }
 await page.getByRole('button',{name:'Grupos asignados (0)',exact:true}).click();
 await page.getByLabel('Grupo QA',{exact:true}).check();
 assert(await page.getByRole('button',{name:'Grupos asignados (1)',exact:true}).isVisible());
 console.log(JSON.stringify({departments:departments.length,profileCombinations:checked,groupSelection:true}));
}finally{await browser.close();await new Promise(r=>server.close(r));}
