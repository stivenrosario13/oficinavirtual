import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {PDFDocument} from 'pdf-lib';

const require=createRequire('C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const {chromium}=require('playwright');
const root=path.resolve(process.argv[2]);
const html=readFileSync(path.join(root,'index.html'),'utf8');
const main=html.match(/type="module" crossorigin src="([^"]+)"/)[1];
const mainFile=new URL(main,'http://localhost').pathname;
const release=new URL(main,'http://localhost').searchParams.get('v');
const requests=readdirSync(path.join(root,'assets')).find(name=>/^AdministrativeRequests-.*-V588(?:-V589(?:-V590(?:-V59[3456789])?)?)?\.js$/.test(name));
const verifySealedDownload=/V59[456789]/.test(main);
assert(/index-V(?:588|589|590|593|594|595|596|597|598|599)-UNICO\.js/.test(main)&&requests);
const samplePdf=await PDFDocument.create();
samplePdf.addPage([595,842]).drawText('Formulario QA');
const sampleBytes=await samplePdf.save();
const server=createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/sample.pdf')return res.writeHead(200,{'Content-Type':'application/pdf'}).end(sampleBytes);
 const file=path.join(root,url.pathname==='/'?'index.html':url.pathname.slice(1));
 try{
  let data=readFileSync(file);
  if(url.pathname===mainFile){
   const code=data.toString();
   const instrumented=code.replace(/(\w+)\.createRoot\(document\.getElementById\("root"\)\)/,'(globalThis.qaRoot=$1.createRoot(document.getElementById("root")))');
   assert.notEqual(code,instrumented);
   data=Buffer.from(instrumented);
  }
  const contentType=/\.m?js$/.test(file)?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.png')?'image/png':'text/html';
  res.writeHead(200,{'Content-Type':contentType}).end(data);
 }catch{res.writeHead(404).end()}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true,channel:'msedge'});
const titles=['Renovación de contrato','Asignación de módem','Registro de consumo de gas'];
const records=Array.from({length:20},(_,i)=>({
 id:i+1,title:titles[i%3]+' · Agencia '+(i+1),description:'Registro de prueba',size:800,originalFileName:'qa.pdf',
 createdUtc:`2026-11-${String(i+1).padStart(2,'0')}T15:00:00Z`,status:i%2?'approved':'pending',
 department:'Tecnología',recipientDepartment:'Administración',ownerUserName:'qa',ownerDisplayName:'Cuenta QA',isOwner:true,
 administrativeRequest:{number:`QA-FOLIO-${String(i+1).padStart(3,'0')}`,formType:['CONTRACT_RENEWAL','MODEM','GAS_LOG'][i%3]},
}));
records.push({...records[0],id:21,title:'Solicitud de cheques QA',status:'checks_authorized',recipientDepartment:'Administración',
 administrativeRequest:{number:'QA-CH-001',formType:'LABOR_BENEFITS_REQUEST'}});
const detail={...records[0],contentType:'application/pdf',area:'communications',channel:'requirements',sharedWith:[],
 isRecipient:false,canMove:false,history:[],filePreviewAvailable:verifySealedDownload,fileUrl:'/sample.pdf',
 receivedUtc:'2026-11-24T12:00:00Z',receiverDisplayName:'Recepción QA',receiverLogin:'qa.recepcion',receiptCode:'REAL-REC-QA-593'};
try{
 const page=await browser.newPage({viewport:{width:1440,height:980}});
 await page.addInitScript(version=>sessionStorage.setItem('real-agencias-cleaned-'+version,'1'),release);
 page.setDefaultTimeout(9000);
 await page.route('**/api/**',route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/api/institutional-documents')return route.fulfill({json:records});
  if(url.pathname==='/api/institutional-documents/1')return route.fulfill({json:detail});
  return route.fulfill({json:{authenticated:false,allowed:true,status:'ACTIVE',code:'OK',message:''}});
 });
 await page.goto(`http://127.0.0.1:${server.address().port}/?_release=${release}`);
 await page.waitForFunction(()=>globalThis.qaRoot);
 if(main.match(/V59[89]/)){
  const detailFile=readdirSync(path.join(root,'assets')).find(name=>/^InstitutionalDocumentDetail-CJ2_ocuw-.*-V59[89]\.js$/.test(name));
  assert(detailFile);
  const result=await page.evaluate(async({file,bytes})=>{
   const module=await import('/assets/'+file);
   const logo=await fetch('/loto-real-logo-transparent.png').then(response=>response.blob());
   const dataUrl=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(logo);});
   const item={id:21,status:'cashier_received',department:'Administración',recipientDepartment:'Caja',title:'Prestaciones QA',ownerDisplayName:'Solicitante QA',ownerUserName:'qa',createdUtc:'2026-11-24T12:00:00Z',receivedUtc:'2026-11-24T13:00:00Z',receiverDisplayName:'Caja QA',history:[],administrativeRequest:{number:'SOL-ADM-QA-21',formType:'LABOR_BENEFITS_REQUEST',formData:{requestDate:'2026-11-24',rows:[{agency:'001',beneficiaryName:'Persona QA',amount:'1000'}]}}};
   return Array.from(await module.b(new Uint8Array(bytes),item,dataUrl,location.origin));
  },{file:detailFile,bytes:Array.from(sampleBytes)});
  assert.equal((await PDFDocument.load(new Uint8Array(result))).getPageCount(),2);
  console.log('Paquete genera el PDF de prestaciones con sellos para Caja: OK');
 }
 async function open(role,department){
  await page.evaluate(async({main,requests,role,department})=>{
   const entry=await import(main);
   const forms=await import('/assets/'+requests);
   const session={id:role,email:'qa@example.invalid',displayName:'Cuenta QA',role,permissions:{}};
   globalThis.qaRoot.render(entry.j.jsx(forms.default,{session,department},role));
  },{main,requests,role,department});
 }
 await open('Administrative');
 const board=page.locator('.ar-board');
 await board.getByText('20 formularios',{exact:true}).waitFor();
 assert.equal(await board.locator('.ar-record').count(),18);
 assert.equal(await board.locator('.ar-hero').evaluate(node=>getComputedStyle(node).borderTopLeftRadius),'16px');
 await board.getByRole('button',{name:'Siguiente',exact:true}).click();
 assert.equal(await board.locator('.ar-record').count(),2);
 await board.getByRole('combobox',{name:/Proceso/}).selectOption('contracts');
 await board.getByText('7 formularios',{exact:true}).waitFor();
 await board.getByRole('searchbox',{name:'Buscar',exact:true}).fill('QA-FOLIO-001');
 await board.getByText('1 formulario',{exact:true}).waitFor();
 await board.locator('summary[aria-label^="Más acciones para"]').click();
 await board.getByRole('button',{name:'Descargar comprobante PDF',exact:true}).waitFor();
 await board.locator('summary[aria-label^="Más acciones para"]').click();
 await board.getByRole('button',{name:'Ver formulario',exact:true}).click();
 await page.getByRole('button',{name:'Volver',exact:true}).click();
 await board.getByText('1 formulario',{exact:true}).waitFor();
 assert.equal(await board.getByRole('searchbox',{name:'Buscar',exact:true}).inputValue(),'QA-FOLIO-001');
 await board.getByRole('button',{name:'Limpiar filtros',exact:true}).click();
 await board.getByRole('button',{name:'Vista de tarjetas',exact:true}).click();
 assert.equal(await board.locator('.ar-records').getAttribute('data-layout'),'cards');
 if(process.argv[3])await page.screenshot({path:process.argv[3]});
 await board.getByRole('button',{name:/Flujo de cheques/}).click();
 await board.getByRole('button',{name:/Cheques autorizados para Caja/}).click();
 await board.getByRole('heading',{name:'Solicitud de cheques QA',exact:true}).waitFor();
 await page.setViewportSize({width:390,height:844});
 assert(await board.evaluate(node=>node.scrollWidth<=node.clientWidth+2));
 await open('Technology','TECHNOLOGY');
 await board.getByRole('heading',{name:'Formularios administrativos',exact:true}).waitFor();
 assert.equal(await board.getByRole('button',{name:/Flujo de cheques/}).count(),0);
 assert.equal(await board.getByRole('heading',{name:'Solicitud de cheques QA',exact:true}).count(),0);
 console.log('Bandeja, filtros, paginación, acciones y visibilidad de cheques: OK');
 if(/V589|V59[03456789]/.test(main)){
  for(const role of ['Administrator','Administrative']){
   const portal=await browser.newPage({viewport:{width:1440,height:980}});
   portal.setDefaultTimeout(10000);
   await portal.addInitScript(version=>sessionStorage.setItem('real-agencias-cleaned-'+version,'1'),release);
   await portal.addInitScript(()=>localStorage.setItem('push-prompt-dismissed','1'));
   const loaded=new Set();
   portal.on('pageerror', error=>console.error('Error de navegador:',error.message));
   portal.on('console', message=>{if(message.type()==='error')console.error(message.text());});
   portal.on('response', response=>{if(response.status()>=400)console.error(response.status(),response.url());});
   portal.on('request',request=>{const url=new URL(request.url());if(url.pathname.endsWith('.js'))loaded.add(url.pathname+url.search);});
   await portal.route('**/api/**',route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/api/admin/session')return route.fulfill({json:{
     authenticated:true,id:'portal-'+role,email:'qa@example.invalid',displayName:'Cuenta QA',role,scope:'all',
     mustChangePassword:false,permissions:{canView:true,canManageUsers:true,canViewDocuments:true},
    }});
    if(url.pathname==='/api/institutional-documents')return route.fulfill({json:records});
    if(url.pathname==='/api/institutional-documents/1')return route.fulfill({json:detail});
    if(url.pathname.startsWith('/api/warehouse/')||url.pathname.startsWith('/api/public/'))return route.fulfill({json:[]});
    return route.fulfill({json:{allowed:true,status:'ACTIVE',code:'OK',message:''}});
   });
   const preloads=role==='Administrator'&&main.match(/V59[789]/) ? Promise.all([
    portal.waitForResponse(response=>new URL(response.url()).searchParams.get('administrative')==='1'),
    portal.waitForResponse(response=>new URL(response.url()).searchParams.get('warehouse')==='1'),
   ]) : Promise.resolve();
   await portal.goto(`http://127.0.0.1:${server.address().port}/?_release=${release}`);
   await preloads;
   await portal.getByRole('button',{name:'Formularios administrativos',exact:true}).filter({visible:true}).first().click();
   await portal.locator('.ar-board').getByText('20 formularios',{exact:true}).waitFor();
   assert([...loaded].some(url=>/AdministrativeRequests-.*-V588-V589(?:-V590(?:-V59[3456789])?)?\.js/.test(url)));
   assert.deepEqual([...loaded].filter(url=>/\/index-(?:ORIGINAL|V\d+)-/.test(url)),[main]);
   if(role==='Administrative')assert([...loaded].some(url=>/AdministrativePortal-.*-V589(?:-V590(?:-V59[3456789])?)?\.js/.test(url)));
   if(/V59[03456789]/.test(main)){
    const section=portal.getByRole('region',{name:'Solicitudes administrativas',exact:true});
    const previousUrl=portal.url();
    await section.getByRole('searchbox',{name:'Buscar',exact:true}).fill('QA-FOLIO-001');
    await section.getByText('1 formulario',{exact:true}).waitFor();
    await section.getByRole('button',{name:'Ver formulario',exact:true}).click();
    const expediente=section.getByRole('region',{name:'Expediente del formulario',exact:true});
    await expediente.getByText(/Formularios administrativos.*Expediente/).waitFor();
    assert.equal(portal.url(),previousUrl);
    await expediente.getByRole('button',{name:'Volver',exact:true}).click();
    assert.equal(await section.getByRole('searchbox',{name:'Buscar',exact:true}).inputValue(),'QA-FOLIO-001');
    if(verifySealedDownload){
     await section.locator('summary[aria-label^="Más acciones para"]').click();
     const [download]=await Promise.all([portal.waitForEvent('download'),section.getByRole('button',{name:'Descargar comprobante PDF',exact:true}).click()]);
     const sealedBytes=readFileSync(await download.path());
     assert(sealedBytes.length>sampleBytes.length,'Debe descargarse el PDF sellado');
     assert((await PDFDocument.load(sealedBytes)).getPageCount()>=1);
     console.log(`PDF sellado generado y descargado por ${role}: OK`);
    }
    await section.getByRole('button',{name:'Limpiar filtros',exact:true}).click();
    await section.getByRole('button',{name:/Flujo de cheques/}).click();
    await section.getByRole('heading',{name:'Solicitud de cheques QA',exact:true}).waitFor();
    if(process.env.QA_CHECK_CATALOG==='1'||/V59[3456789]/.test(main)){
     let navigations=0;
     portal.on('framenavigated',frame=>{if(frame===portal.mainFrame())navigations++;});
     await section.getByRole('button',{name:'Nueva solicitud',exact:true}).click();
     const catalog=portal.getByRole('dialog',{name:'Catálogo de solicitudes administrativas'});
     for(const name of ['Solicitud de pago de prestaciones en cheque','Entrega de cheques en blanco a Contabilidad','Entrega de cheques firmados de prestaciones a Caja']){
      await catalog.getByRole('button',{name:new RegExp(name)}).click({noWaitAfter:true});
      const form=portal.getByRole('dialog',{name,exact:true});
      await form.waitFor();
      assert.equal(portal.url(),previousUrl);
      await form.getByRole('button',{name:'Formularios',exact:true}).click();
     }
     await catalog.getByRole('button',{name:'Cerrar',exact:true}).click();
     if(role==='Administrative'&&/V59[3456789]/.test(main)){
      await portal.getByRole('button',{name:'Solicitudes a Almacén',exact:true}).filter({visible:true}).first().click();
      await portal.locator('.warehouse-pdf-management:not(.administrative-requests)').getByRole('button',{name:'Nueva solicitud',exact:true}).click();
      await portal.locator('.warehouse-request-composer[role="dialog"]').waitFor().catch(async error=>{
       console.error(await portal.locator('body').innerText());
       throw error;
      });
      await portal.getByText('No se pudo cargar el catálogo de fallas.',{exact:true}).waitFor();
     }
     assert.equal(navigations,0,'Abrir formularios no debe navegar ni recargar la página');
    }
   }
   if(role==='Administrator'&&/V59[56789]/.test(main)){
    const warehouseFile=readdirSync(path.join(root,'assets')).find(name=>/^WarehousePdfRequests-.*-V59[56789]\.js$/.test(name));
    assert(warehouseFile);
    const own={...detail,id:30,title:'Solicitud propia QA',status:'pending',department:'Almacén',recipientDepartment:'Almacén',
     administrativeRequest:null,receivedUtc:null,canEditWarehouseRequest:true,warehouseRequest:{number:'SOL-ALM-QA-30',agencyCode:'001',agencyName:'Agencia QA',agencyGroup:'QA',lines:[{kind:'EQUIPMENT',name:'Router QA',quantity:2,productId:'P1'}]}};
    await portal.route('**/api/institutional-documents?**',route=>{
     if(main.match(/V59[6789]/)){
      const params=new URL(route.request().url()).searchParams;
      assert.equal(params.get('warehouse'),'1');
      assert.equal(params.get('summary'),'1');
     }
     return route.fulfill({json:[own,{...own,id:31,title:'Solicitud ajena QA',isOwner:false,canEditWarehouseRequest:false}]});
    });
    await portal.route('**/api/institutional-documents/30',route=>route.fulfill({json:own}));
    await portal.route('**/api/warehouse/fulfillment/inventory',route=>route.fulfill({json:[{productId:'P1',name:'Router QA',available:10}]}));
    await portal.evaluate(async({main,warehouseFile})=>{
     const [entry,warehouse]=await Promise.all([import(main),import('/assets/'+warehouseFile)]);
     const session={id:'qa-principal',email:'admin@local.com',displayName:'Administrador principal QA',role:'Administrator',permissions:{}};
     globalThis.qaRoot.render(entry.j.jsx(warehouse.b.default,{session,department:'',warehouseAccess:true}));
    },{main,warehouseFile});
    if(main.match(/V59[789]/))await portal.getByRole('button',{name:'Actualizar',exact:true}).click();
    await portal.getByText('Solicitud ajena QA',{exact:true}).waitFor();
    assert.equal(await portal.getByRole('button',{name:'Editar formulario',exact:true}).count(),1);
    await portal.getByRole('button',{name:'Editar formulario',exact:true}).click();
    const editor=portal.locator('.warehouse-request-editor');
    await editor.getByRole('heading',{name:'Editar formulario'}).waitFor();
    assert.equal(await editor.getByRole('spinbutton',{name:'Cantidad'}).inputValue(),'2');
    console.log('Editor de Almacén abre desde la solicitud propia: OK');
   }
   await portal.close();
   console.log(`Menú real con sesión simulada de ${role}: OK`);
  }
 }
}finally{
 await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
