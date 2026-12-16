import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import path from 'node:path';

const require=createRequire(process.env.WAREHOUSE_QA_PLAYWRIGHT||'C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const {chromium}=require('playwright');
const [root]=process.argv.slice(2);
const types={'.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const server=createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 const file=path.join(root,pathname==='/'?'index.html':pathname);
 try{res.writeHead(200,{'Content-Type':types[path.extname(file)]||'text/html'}).end(readFileSync(file));}
 catch{res.destroy();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1366,height:900},serviceWorkers:'block'});
 page.setDefaultTimeout(9000);
 const now=new Date().toISOString(),errors=[],actions=[];
 const received={id:'11111111-1111-1111-1111-111111111111',documentNumber:'TAL-QA',qrToken:'REAL-MNT|TAL-QA',
  equipmentType:'Monitor de agencia',serialNumber:'QA-123',agencyCode:'632953',agencyName:'Agencia de prueba',quantity:1,department:'TECHNOLOGY',
  sentAt:now,receivedAt:now,returnName:'Remitente de prueba',canDeliverAsIs:true,canOperate:true,status:'RECEIVED',events:[]};
 const repaired={...received,id:'22222222-2222-2222-2222-222222222222',serialNumber:'QA-456',equipmentType:'Equipo reparado',
  status:'REPAIR',canDeliverAsIs:false,events:[{id:'work',action:'WORK',status:'REPAIR',occurredAt:now}]};
 const contract={id:12,title:'Renovación QA',department:'Administración',recipientDepartment:'Administración',isRecipient:true,status:'pending',
  createdUtc:now,administrativeRequest:{number:'SOL-ADM-QA',formType:'CONTRACT_RENEWAL',assetType:'OTRO',targetName:'Propietario QA',
   formData:{ownerName:'Propietario QA',ownerId:'00112345678',agencyGroup:'Grupo QA'}}};
 page.on('pageerror',error=>errors.push(error.message));
 page.on('dialog',dialog=>dialog.accept());
 await page.addInitScript(()=>localStorage.setItem('push-prompt-dismissed','1'));
 await page.route('**/api/**',route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/api/admin/session')return route.fulfill({json:{authenticated:true,id:'admin-qa',email:'qa@example.test',displayName:'Usuario QA',
   role:'Administrator',scope:'all',permissions:{canView:true,canViewDocuments:true,canManageWorkshop:true}}});
  if(url.pathname==='/api/license/status')return route.fulfill({json:{enabled:true,allowed:true,status:'ACTIVE',code:'ACTIVE',message:'QA'}});
  if(url.pathname==='/api/institutional-documents'&&url.searchParams.has('administrative'))return route.fulfill({json:[contract]});
  if(url.pathname==='/api/workshop/manage')return route.fulfill({json:[received,repaired]});
  if(url.pathname==='/api/workshop/'+received.id+'/actions'){
   actions.push(route.request().postDataJSON());
   received.status='DELIVERED';
   received.pendingWarehouse=true;
   received.canDeliverAsIs=false;
   received.events=[{id:'send',action:'DELIVER_AS_IS',status:'DELIVERED',occurredAt:now}];
   return route.fulfill({json:{ok:true}});
  }
  return route.fulfill({json:[]});
 });
 await page.goto(`http://127.0.0.1:${server.address().port}/?_release=V643-CONTRATOS-TALLER-REVISADOS`);
 const navigation=name=>page.getByRole('button',{name,exact:true}).filter({visible:true}).first();
 await navigation('Consulta de contratos').click();
 const heading=page.getByRole('heading',{name:'Consulta de solicitudes de contratos'});
 await heading.waitFor();
 for(const width of [1366,390]){
  await page.setViewportSize({width,height:850});
  const style=await heading.evaluate(node=>({alignment:getComputedStyle(node).textAlign,width:node.getBoundingClientRect().width}));
  assert.equal(style.alignment,'center');
  assert(style.width<=width);
 }
 await page.setViewportSize({width:1366,height:900});
 await page.getByRole('searchbox').fill('00112345678');
 await page.getByRole('button',{name:'Buscar etapa'}).click();
 await page.getByRole('heading',{name:'Renovación QA'}).waitFor();
 await navigation('Taller').click();
 const stages=page.getByRole('navigation',{name:'Etapas de Taller'});
 const reviewed=stages.getByRole('button',{name:/Equipos revisados/});
 await reviewed.click();
 await page.getByRole('row',{name:/Equipo reparado/}).waitFor();
 assert.equal(await page.getByRole('row',{name:/Monitor de agencia/}).count(),0);
 await stages.getByRole('button',{name:/Entradas \/ órdenes recibidas/}).click();
 await page.getByRole('button',{name:'Marcar en condiciones y enviar a Almacén'}).click();
 await page.getByRole('row',{name:/Monitor de agencia.*Pendiente de recibir en Almacén/}).waitFor();
 assert.equal(await reviewed.getAttribute('aria-pressed'),'true');
 assert.deepEqual(actions,[{action:'DELIVER_AS_IS',expectedStatus:'RECEIVED'}]);
 await page.getByRole('textbox',{name:'Buscar equipo de Taller'}).fill('632953');
 assert.equal(await page.getByRole('row',{name:/Equipo reparado/}).count(),1);
 assert.deepEqual(errors,[]);
 console.log('Checked contract heading on desktop and mobile, contract lookup, reviewed equipment, and one direct warehouse action.');
}finally{
 await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
