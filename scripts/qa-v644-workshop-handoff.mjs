import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import path from 'node:path';

const require=createRequire(process.env.WAREHOUSE_QA_PLAYWRIGHT||'C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const {chromium}=require('playwright');
const [root,release='V644-TALLER-RECEPCION-CONTROLADA']=process.argv.slice(2);
const types={'.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const server=createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 const file=path.join(root,pathname==='/'?'index.html':pathname);
 try{
  const bytes=readFileSync(file);
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'text/html'}).end(bytes);
 }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1366,height:900},serviceWorkers:'block'});
 page.setDefaultTimeout(9500);
 const now=new Date().toISOString(),actions=[],errors=[];
 let receipts=0;
 let role='Administrator';
 const id='11111111-1111-1111-1111-111111111111';
 const item={id,documentNumber:'TAL-20261202-000001-QASHIP',qrToken:'REAL-MNT|TAL-20261202-000001-QASHIP',
  equipmentType:'Monitor por revisar',serialNumber:'QA-123',agencyCode:'632953',agencyName:'Agencia QA',quantity:1,
  department:'TECHNOLOGY',sentAt:now,receivedAt:now,returnName:'Remitente QA',canDeliverAsIs:true,
  canOperate:true,status:'RECEIVED',events:[]};
 const confirmed={...item,id:'22222222-2222-2222-2222-222222222222',equipmentType:'Monitor ya recibido',status:'DELIVERED',
  events:[{id:'older-send',action:'DELIVER',status:'DELIVERED',occurredAt:now},
   {id:'older-receipt',action:'WAREHOUSE_RECEIVE',status:'DELIVERED',occurredAt:now}]};
 page.on('pageerror',error=>errors.push(error.message));
 page.on('dialog',dialog=>dialog.accept());
 await page.addInitScript(()=>localStorage.setItem('push-prompt-dismissed','1'));
 await page.route('**/api/**',route=>{
  const {pathname}=new URL(route.request().url());
  if(pathname==='/api/admin/session')return route.fulfill({json:{authenticated:true,id:role,email:'qa@example.test',
   displayName:'Usuario QA',role,scope:'all',supportDepartment:'TECHNOLOGY',permissions:{
    canView:true,canViewDocuments:true,canManageWorkshop:true,canManageDepartment:true,canAssignTickets:true,
   }}});
  if(pathname==='/api/license/status')return route.fulfill({json:{enabled:true,allowed:true,status:'ACTIVE',code:'ACTIVE',message:'QA'}});
  if(pathname==='/api/workshop/manage')return route.fulfill({json:[item]});
  if(pathname==='/api/workshop/warehouse')return route.fulfill({json:[item,confirmed]});
  if(pathname==='/api/workshop/track')return route.fulfill({json:[item]});
  if(pathname==='/api/workshop/'+id+'/actions'){
   const action=route.request().postDataJSON().action;
   actions.push(action);
   if(action==='DELIVER_AS_IS'){
    assert.deepEqual(actions,['START_REVIEW','MARK_CONDITION','DELIVER_AS_IS']);
    item.status='DELIVERED';
    item.pendingWarehouse=false;
    item.canReceiveWarehouse=true;
    item.canDeliverAsIs=false;
   }
   item.events.push({id:action,action,status:item.status,occurredAt:now,actorName:'Taller QA'});
   return route.fulfill({json:{ok:true}});
  }
  if(pathname==='/api/workshop/'+id+'/warehouse-receipt'){
   receipts++;
   item.canReceiveWarehouse=false;
   item.events.push({id:'received',action:'WAREHOUSE_RECEIVE',status:'DELIVERED',occurredAt:now,actorName:'Almacén QA'});
   return route.fulfill({json:{ok:true}});
  }
  return route.fulfill({json:[]});
 });
 const url=`http://127.0.0.1:${server.address().port}/?_release=${release}`;
 await page.goto(url);
 const nav=name=>page.getByRole('button',{name,exact:true}).filter({visible:true}).first();
 await nav('Almacén central').waitFor();
 await nav('Taller').click();
 const stages=page.getByRole('navigation',{name:'Etapas de Taller'});
 const received=stages.getByRole('button',{name:/Entradas \/ órdenes recibidas/});
 const review=stages.getByRole('button',{name:/Equipos en revisión/});
 const reviewed=stages.getByRole('button',{name:/Equipos revisados/});
 await received.click();
 const stageOrder=await stages.getByRole('button').allTextContents();
 assert(stageOrder[1].startsWith('Entradas / órdenes recibidas'));
 assert(stageOrder[2].startsWith('Equipos en revisión'));
 assert(stageOrder[3].startsWith('Equipos revisados'));
 assert.equal(await page.getByRole('button',{name:'Enviar a Almacén',exact:true}).count(),0);
 await nav('Iniciar revisión').click();
 await page.waitForFunction(()=>document.querySelector('[aria-label="Etapas de Taller"] button[aria-pressed=true]')?.textContent.includes('Equipos en revisión'));
 assert.equal(await review.getAttribute('aria-pressed'),'true');
 await nav('Marcar en condiciones').click();
 await page.getByRole('row',{name:/Monitor por revisar.*En condiciones · pendiente de envío/}).waitFor();
 assert.equal(await reviewed.getAttribute('aria-pressed'),'true');
 assert.deepEqual(actions,['START_REVIEW','MARK_CONDITION']);
 assert.equal(receipts,0);
 await nav('Enviar a Almacén').click();
 await page.getByRole('row',{name:/Monitor por revisar.*Pendiente de recibir en Almacén/}).waitFor();
 assert.equal(receipts,0);
 await nav('Almacén central').click();
 await nav('Abrir Tecnología').click();
 await nav('Envíos de Taller').click();
 const incoming=page.getByRole('navigation',{name:'Estado del envío de Taller'});
 const heading=page.getByRole('heading',{name:item.equipmentType,exact:true});
 await heading.waitFor();
 await incoming.getByRole('button',{name:/^Recibidos/}).click();
 await page.getByRole('heading',{name:confirmed.equipmentType}).waitFor();
 assert.equal(await heading.count(),0);
 await incoming.getByRole('button',{name:/Pendientes de recibir/}).click();
 await heading.waitFor();
 await nav('Consultar QR y recibir').click();
 await nav('Confirmar recepción en Almacén').click();
 await page.getByText('Recibido en Almacén',{exact:true}).last().waitFor();
 await nav('Cerrar seguimiento').click();
 await incoming.getByRole('button',{name:/^Recibidos/}).click();
 await heading.waitFor();
 assert.equal(receipts,1);
 assert.deepEqual(errors,[]);
 role='Technology';
 await page.reload();
 if(release.startsWith('V646-')){
  await page.getByText('Usuario QA',{exact:true}).filter({visible:true}).first().waitFor();
  assert.equal(await page.locator('button[title="Almacén central"]').count(),0);
 }else await nav('Almacén central').waitFor();
 assert.equal(await nav('Control diario de Almacén').count(),0);
 console.log('Verified sidebar access, review order, manual dispatch, and pending shipment until the warehouse confirmation.');
}finally{
 await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
