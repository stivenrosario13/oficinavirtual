import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import path from 'node:path';
import ExcelJS from 'exceljs';

const require=createRequire(process.env.WAREHOUSE_QA_PLAYWRIGHT||'C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const {chromium}=require('playwright');
const [root]=process.argv.slice(2);
const media={'.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const server=createServer((req,res)=>{
 const name=new URL(req.url,'http://localhost').pathname;
 const file=path.join(root,name==='/'?'index.html':name);
 try{
  const content=readFileSync(file);
  res.writeHead(200,{'Content-Type':media[path.extname(file)]||'text/html'}).end(content);
 }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1440,height:950},serviceWorkers:'block'});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>localStorage.setItem('push-prompt-dismissed','1'));
 const flags={canView:true,canManageAgencies:true,canManageUsers:true,canViewSupportDashboard:true,canCreateTickets:true};
 const agencies=Array.from({length:305},(_,i)=>({id:`agency-${i}`,codigo:String(i).padStart(6,'0'),terminal:i<2?`Agencia Sport ${i}`:`Agencia ${i}`,
  grupo:'Grupo QA',region:'Norte',latitude:18,longitude:-69,isActive:true}));
 let sportReads=0;
 await page.route('**/api/**',route=>{
  const {pathname}=new URL(route.request().url());
  if(pathname==='/api/admin/session')return route.fulfill({json:{authenticated:true,id:'qa',email:'qa@example.test',displayName:'QA',role:'Administrator',scope:'all',permissions:flags}});
  if(pathname==='/api/license/status')return route.fulfill({json:{allowed:true,enabled:true,status:'ACTIVE',code:'ACTIVE',message:'QA'}});
  if(pathname==='/api/support/catalog'||pathname==='/api/support/directory')return route.fulfill({json:{departments:[{code:'TECHNOLOGY',name:'Tecnología',isActive:true,categories:[]}]}});
  if(pathname==='/api/tickets/agencies')return route.fulfill({json:{agencies,catalogComplete:true,totalActive:agencies.length}});
  if(pathname==='/api/admin/agencies-catalog'){sportReads++;return route.fulfill({json:{agencies}});}
  if(pathname==='/api/admin/users')return route.fulfill({json:{users:[]}});
  if(pathname==='/api/admin/access-profiles')return route.fulfill({json:{profiles:[]}});
  if(pathname==='/api/admin/groups')return route.fulfill({json:{groups:['Grupo QA']}});
  return route.fulfill({json:[]});
 });
 await page.goto(`http://127.0.0.1:${server.address().port}/?_release=V650-EXPORTAR-AGENCIAS`);
 await page.getByRole('button',{name:/^DEPARTAMENTO Tecnología/}).click({timeout:15000});
 await page.getByRole('button',{name:'Actualizar agencias',exact:true}).filter({visible:true}).first().click();
 const heading=page.getByRole('heading',{name:'Actualización de agencias'});
 await heading.waitFor();
 const exportButton=page.getByRole('button',{name:'Exportar todas las agencias',exact:true});
 const [download]=await Promise.all([page.waitForEvent('download'),exportButton.click()]);
 const workbook=new ExcelJS.Workbook();
 await workbook.xlsx.readFile(await download.path());
 const sheet=workbook.getWorksheet('Agencias');
 assert.equal(sheet.rowCount,306);
 assert.equal(sheet.getCell('A2').value,'000000');
 assert.equal(sheet.getCell('A306').value,'000304');
 assert.equal(sheet.getCell('J306').value,-69);
 await page.getByRole('button',{name:'Usuarios y permisos',exact:true}).filter({visible:true}).first().click();
 await page.getByRole('button',{name:'Nuevo usuario',exact:true}).click();
 const editor=page.getByRole('dialog',{name:'Nuevo usuario'});
 await editor.getByRole('button',{name:/^Grupos asignados/}).click();
 const group=editor.getByRole('button',{name:/Grupo Sport/});
 assert.equal(await group.getAttribute('aria-expanded'),'false');
 assert.equal(sportReads,0);
 await group.click();
 await editor.getByText('000000 · Agencia Sport 0',{exact:true}).waitFor();
 assert.equal(await editor.getByRole('searchbox').count(),1);
 await editor.getByRole('searchbox').fill('000001');
 await editor.getByText('000001 · Agencia Sport 1',{exact:true}).waitFor();
 assert.equal(await editor.getByText('000000 · Agencia Sport 0',{exact:true}).count(),0);
 await group.click();
 assert.equal(await group.getAttribute('aria-expanded'),'false');
 assert.deepEqual(errors,[]);
 console.log('Verified Excel export of 305 agencies and Sport disclosure with one search field.');
}finally{
 await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
