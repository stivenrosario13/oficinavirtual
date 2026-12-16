import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import path from 'node:path';

const require=createRequire(process.env.WAREHOUSE_QA_PLAYWRIGHT||'C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const {chromium}=require('playwright');
const [root,release='V648-SEGUIMIENTO-CONTRATOS']=process.argv.slice(2);
const media={'.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const server=createServer((request,response)=>{
 const pathname=new URL(request.url,'http://localhost').pathname;
 const file=path.join(root,pathname==='/'?'index.html':pathname);
 try{
  const content=readFileSync(file);
  response.writeHead(200,{'Content-Type':media[path.extname(file)]||'text/html'}).end(content);
 }catch{response.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1050},serviceWorkers:'block'});
 const errors=[],reads=[];
 let refreshGate;
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>localStorage.setItem('push-prompt-dismissed','1'));
 const at='2026-12-04T10:20:00Z';
 const make=(id,name,status,stage,details={})=>({
  id,title:`${name} · SOL-ADM-QA-${id}`,status,stage,department:'Supervisión',recipientDepartment:'Administración',createdUtc:at,isRecipient:true,
  administrativeRequest:{number:`SOL-ADM-QA-${id}`,formType:'CONTRACT_RENEWAL',assetType:'OTRO',targetName:'Propietario QA',
   agencyCode:'900001',formData:{ownerName:'Propietario QA',agencyGroup:'Grupo QA',ownerId:'90000000000'}}, ...details,
 });
 const rows=[
  make(1,'Contrato nuevo','pending','Solicitud creada'),
  make(2,'Contrato en trámite','received','En proceso',{receivedUtc:at}),
  make(3,'Contrato autorizado','approved','Autorizada',{receivedUtc:at,decisionUtc:at}),
  make(4,'Contrato entregado','approved','Entregada',{receivedUtc:at,decisionUtc:at,administrativeDelivery:{at,receivedBy:''}}),
  make(5,'Contrato retirado','approved','Retirada',{receivedUtc:at,decisionUtc:at,administrativeDelivery:{at,receivedBy:'Receptor QA'}}),
  make(6,'Contrato devuelto','correction_requested',null,{receivedUtc:at}),
 ];
 await page.route('**/api/**',async route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/api/admin/session')return route.fulfill({json:{authenticated:true,id:'qa',email:'qa@example.test',displayName:'QA',
   role:'Administrator',scope:'all',permissions:{canView:true,canViewDocuments:true}}});
  if(url.pathname==='/api/license/status')return route.fulfill({json:{allowed:true,status:'ACTIVE',code:'ACTIVE',message:'QA'}});
  if(url.pathname==='/api/institutional-documents'&&url.searchParams.has('administrative')){
   reads.push(url.href);if(refreshGate)await refreshGate;return route.fulfill({json:rows});
  }
  return route.fulfill({json:[]});
 });
 await page.goto(`http://127.0.0.1:${server.address().port}/?_release=${release}`);
 await page.getByRole('button',{name:'Consulta de contratos',exact:true}).filter({visible:true}).first().click();
 const lookup=page.getByRole('region',{name:'Consulta de dueño de agencia'});
 await lookup.getByRole('searchbox').fill('90000000000');
 const baseline=reads.length;
 await lookup.getByRole('button',{name:'Buscar etapa'}).click();
 await lookup.getByText('6 formularios encontrados').waitFor();
 assert(reads.length>baseline);
 for(const {title,stage} of rows){
  const heading=page.getByRole('heading',{name:title.split(' · ')[0],exact:true});
  const card=lookup.getByRole('article').filter({has:heading});
  assert.equal(await card.getByRole('listitem').count(),5);
  const current=card.locator('[aria-current="step"]');
  if(stage)assert.equal(await current.locator('strong').innerText(),stage);
  else{
   assert.equal(await current.count(),0);
   await card.getByText('Por corregir',{exact:true}).waitFor();
  }
 }
 const progress=lookup.getByRole('list',{name:'Etapas del contrato'}).first();
 assert.equal(await progress.evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),5);
 await page.setViewportSize({width:390,height:850});
 assert.equal(await progress.evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),1);
 await page.waitForFunction(()=>Math.abs(document.querySelector('.portal-main-column')?.getBoundingClientRect().left||0)<1);
 const bounds=await progress.evaluate(e=>{
  const layout=[];
  for(let node=e;node&&layout.length<9;node=node.parentElement){
   const {left,right}=node.getBoundingClientRect();
   layout.push({name:node.className,left,right,viewport:innerWidth,min:getComputedStyle(node).minWidth,width:getComputedStyle(node).width});
  }
  return layout;
 });
 assert(Math.ceil(bounds[0].right)<=bounds[0].viewport,JSON.stringify(bounds));
 if(release.startsWith('V650')){
  let stopRefresh;
  refreshGate=new Promise(resolve=>{stopRefresh=resolve;});
  const ready=page.waitForRequest(request=>request.url().includes('administrative=1'));
  await lookup.getByRole('button',{name:'Buscar etapa'}).click();
  await ready;
  assert.equal(await lookup.getByRole('article').count(),6);
  await lookup.getByRole('searchbox').fill('otro valor');
  assert.equal(await lookup.getByRole('article').count(),6);
  stopRefresh();
  refreshGate=undefined;
 }
 assert.equal(await lookup.getByText('90000000000',{exact:true}).count(),0);
 assert.deepEqual(errors,[]);
 console.log('Verified five stages, exception handling, fresh lookup, and desktop and mobile layouts.');
}finally{
 await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
