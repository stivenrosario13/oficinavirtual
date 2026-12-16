import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import path from 'node:path';

const require=createRequire(process.env.WAREHOUSE_QA_PLAYWRIGHT||'C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const {chromium}=require('playwright');
const [root,pdfPath]=process.argv.slice(2);
const mime={'.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
const server=createServer((request,response)=>{
 const name=new URL(request.url,'http://localhost').pathname;
 const file=name==='/loto-real-logo-transparent.png'
  ? path.join('public','loto-real-logo-transparent.png')
  : path.join(root,name==='/'?'index.html':name);
 try {
  const data=readFileSync(file);
  response.writeHead(200,{'Content-Type':mime[path.extname(file)]||'text/html'}).end(data);
 } catch {response.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'msedge',headless:true});
try {
 const page=await browser.newPage({viewport:{width:1440,height:950},serviceWorkers:'block',acceptDownloads:true});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>localStorage.setItem('push-prompt-dismissed','1'));
 const docs=(id,fields,attrs={})=>({
  id,recipientDepartment:'Almacén',status:'approved',createdUtc:'2026-11-30T13:30:00Z',
  warehouseRequest:{number:'SOL-ALM-QA-'+id,agencyCode:'006',agencyName:'Agencia Centro',...fields},...attrs,
 });
 const warehouseDocuments=[
  docs(1,{agencyGroup:'Mango'},{warehouseDelivery:{at:'2026-12-05T01:30:00Z',receivedBy:'Persona Receptora'}}),
  docs(2,{agencyCode:'007',agencyName:'Agencia Valle / MANGO' }),
  docs(3,{agencyCode:'008',agencyName:'Agencia Costa',agencyId:'a2'}),
  docs(4,{agencyCode:'USO INTERNO',agencyGroup:'Mango',destinationType:'DEPARTMENT'}),
  docs(5,{agencyGroup:'Mango'},{status:'draft'}),
 ];
 const agencies=[{id:'a1',codigo:'006',terminal:'Agencia Centro',grupo:'20-MANGO'},{id:'a2',codigo:'008',terminal:'Agencia Costa',grupo:'Costa'}];
 const report={toUtc:'2026-12-04T22:00:00Z',tickets:[],findings:[],findingPeople:[],warehouse:[],workshop:[],auditGroups:[],agencies:[]};
 await page.route('**/api/**',route=>{
  const {pathname}=new URL(route.request().url());
  if(pathname==='/api/admin/session')return route.fulfill({json:{authenticated:true,id:'qa',email:'qa@example.test',displayName:'Usuario QA',role:'Administrator',scope:'all',permissions:{canView:true,canViewSupportDashboard:true}}});
  if(pathname==='/api/license/status')return route.fulfill({json:{allowed:true,enabled:true,status:'ACTIVE',code:'ACTIVE',message:'QA'}});
  if(pathname==='/api/tickets/agencies')return route.fulfill({json:{agencies,catalogComplete:true}});
  if(pathname==='/api/executive-report')return route.fulfill({json:report});
  if(pathname==='/api/institutional-documents')return route.fulfill({json:warehouseDocuments});
  return route.fulfill({json:[]});
 });
 await page.goto(`http://127.0.0.1:${server.address().port}/?_release=V652-REPORTE-ALMACEN-POR-GRUPO`);
 await page.getByRole('button',{name:'Reportes ejecutivos',exact:true}).filter({visible:true}).first().click();
 const panel=page.getByRole('region',{name:'Almacén por grupo y agencia'});
 await panel.getByRole('button',{name:'Abrir reporte'}).click();
 await panel.getByText('3 solicitudes · 1 retiradas').waitFor();
 await panel.getByRole('combobox',{name:/^Grupo/}).selectOption({label:'20-MANGO'});
 await panel.getByText('2 solicitudes · 1 retiradas').waitFor();
 await panel.getByRole('searchbox').fill('007');
 await panel.getByText('SOL-ALM-QA-2',{exact:true}).waitFor();
 assert.equal(await panel.getByText('SOL-ALM-QA-1',{exact:true}).count(),0);
 await panel.getByRole('searchbox').clear();
 await panel.getByRole('combobox',{name:/^Reporte/}).selectOption('withdrawn');
 await panel.getByLabel('Desde',{exact:true}).fill('2026-12-04');
 await panel.getByLabel('Hasta',{exact:true}).fill('2026-12-04');
 await panel.getByText('Persona Receptora',{exact:false}).waitFor();
 assert.equal(await panel.getByText('SOL-ALM-QA-2',{exact:true}).count(),0);
 const [download]=await Promise.all([
  page.waitForEvent('download'),panel.getByRole('button',{name:'Descargar PDF',exact:true}).click(),
 ]);
 assert.equal(download.suggestedFilename(),'Almacen-Retiros-20-mango.pdf');
 await download.saveAs(pdfPath);
 assert.equal(readFileSync(pdfPath).subarray(0,4).toString(),'%PDF');
 assert.deepEqual(errors,[]);
 console.log('Verified group name fallback, filters, confirmed withdrawal date in Santo Domingo and group PDF download.');
} finally {
 await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
