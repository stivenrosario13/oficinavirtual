import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(process.env.WAREHOUSE_QA_PLAYWRIGHT || 'C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const { chromium } = require('playwright');
const [root, output] = process.argv.slice(2);
const main = readFileSync(path.join(root,'index.html'),'utf8').match(/src="(\/assets\/index-V599-UNICO-V\d+\.js\?[^"]+)"/)?.[1];
assert(main);
const release=main.match(/-V(\d+)\.js/)[1];
const isDetail=name=>name.startsWith('InstitutionalDocumentDetail-')&&name.endsWith(`-V${release}.js`);
const server = createServer((request,response) => {
  const url = new URL(request.url,'http://localhost');
  try {
    const file = path.join(root,url.pathname);
    let bytes;
    if (url.pathname === '/qa.html') {
      bytes = '<!doctype html><meta charset=utf-8><div id="root"></div>';
    } else {
      bytes = readFileSync(file);
      if (url.pathname === main.split('?')[0]) {
        const source = bytes.toString();
        const patched = source.replace(/(\w+)\.createRoot\(document\.getElementById\("root"\)\)/,'(globalThis.qaRoot=$1.createRoot(document.getElementById("root")))');
        assert.notEqual(source,patched);
        bytes = Buffer.from(patched);
      }
      if (isDetail(path.basename(file))) {
        bytes = Buffer.concat([bytes,Buffer.from('\nexport {__incidentDecisions as QaIncidentDecisions};')]);
      }
    }
    const type = /\.m?js$/.test(file) ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html';
    response.writeHead(200,{'content-type':type});
    response.end(bytes);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({channel:'msedge',headless:true});
try {
  const page = await browser.newPage();
  page.on('pageerror', error => console.error(error));
  const writes = [];
  await page.route('**/api/**',route=>{
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.endsWith('/incident-tickets/decision') || pathname.endsWith('/prepare')) {
      writes.push(route.request().postDataJSON());
      return route.fulfill({json:{document:{id:605}}});
    }
    if (pathname.endsWith('/fulfillment/inventory')) return route.fulfill({json:[
      {productId:'STOCK-1',name:'Equipo de prueba',available:3,serials:['QA-001','QA-002','QA-003'],tracksSerial:true,warehouse:'Almacén',unitId:'unidades',division:'QA',group:'QA'},
    ]});
    if (pathname.endsWith('/frequency')) return route.fulfill({json:[]});
    return route.fulfill({json:{}});
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  await page.goto(origin+'/qa.html');
  const logo = 'data:image/png;base64,'+readFileSync('public/loto-real-logo-transparent.png').toString('base64');
  const assets = readdirSync(path.join(root,'assets')).filter(isDetail);
  assert.equal(assets.length,2);
  for (const asset of assets) {
    const bytes = await page.evaluate(async ({asset,main,logo})=>{
      await import(main);
      const {b:buildReceiptCopy} = await import('/assets/'+asset);
      const review = {name:'Yessica Mercedes',login:'yesica.mercedes@grupotejeda.local',at:'2026-11-26T17:00:00Z'};
      const final = {name:'Joel Vizcaíno',login:'joel.vizcaino@grupotejeda.local',at:'2026-11-26T18:00:00Z'};
      const item = {
        title:'Informe de incidentes',status:'approved',department:'Supervisión',ownerDisplayName:'Supervisor de prueba',
        createdUtc:'2026-11-26T16:00:00Z',receivedUtc:'2026-11-26T16:30:00Z',decisionUtc:final.at,decisionBy:final.name,
        administrativeRequest:{number:'SOL-ADM-QA-605',formType:'INCIDENT_REPORT',assetType:'OTRO',targetType:'AGENCIA',
          targetName:'Agencia de prueba',formData:{groupName:'Grupo de prueba',incidentAgencyName:'Agencia de prueba',rows:[{
            ticketCode:'QA605',ticketDate:'2026-11-26',agentPhone:'000-0000',decisionStatus:'APPROVED',approvedAmount:125,
            decisionBy:final.name,incidentReview:{...review,status:'APPROVED',amount:125},
          }],incidentReviewSeal:review,incidentFinalSeal:final}},
      };
      return [...await buildReceiptCopy(new Uint8Array(),item,logo,location.origin)];
    },{asset,main,logo});
    assert(bytes.length>1000);
    writeFileSync(path.join(output,asset.replace('.js','.pdf')),Buffer.from(bytes));
    console.log(asset+' · PDF generado');
    async function show(stage, reviewed) {
      await page.evaluate(async ({asset,main,stage,reviewed})=>{
        const entry=await import(main);
        const {QaIncidentDecisions}=await import('/assets/'+asset);
        const review={name:'Lucianny González',login:'lucianny.gonzalez@grupotejeda.local',at:'2026-11-26T17:00:00Z',status:'APPROVED',amount:125};
        const item={id:605,status:'received',receivedUtc:review.at,incidentDecisionStage:stage,administrativeRequest:{formData:{
          rows:[{ticketCode:'QA605',incidentReview:reviewed?review:undefined}],incidentReviewSeal:reviewed?review:undefined,
        }}};
        globalThis.qaRoot.render(entry.j.jsx(QaIncidentDecisions,{key:String(stage)+reviewed,item,onChanged:async()=>{}}));
      },{asset,main,stage,reviewed});
    }
    await show(1,false);
    await page.getByRole('button',{name:'Revisar y aprobar',exact:true}).click();
    await page.getByRole('spinbutton').fill('125');
    await page.getByRole('button',{name:'Confirmar revisión'}).click();
    await page.getByRole('button',{name:'Confirmar revisión'}).waitFor({state:'hidden'});
    assert.equal(writes.at(-1)?.stage,1);
    await show(2,false);
    await page.getByText('Pendiente del sello de revisión de Yessica o Lucianny.').waitFor();
    assert.equal(await page.getByRole('button',{name:'Autorizar',exact:true}).count(),0);
    await show(2,true);
    await page.getByRole('button',{name:'Autorizar',exact:true}).click();
    await page.getByRole('button',{name:'Confirmar autorización'}).click();
    await page.getByRole('button',{name:'Confirmar autorización'}).waitFor({state:'hidden'});
    assert.deepEqual(writes.at(-1),{stage:2,ticketIndex:0,status:'APPROVED',note:'',amount:null});
    await page.evaluate(async ({asset,main})=>{
      const entry = await import(main);
      const {I:Detail}=await import('/assets/'+asset);
      const item = {id:607,title:'Solicitud QA',originalFileName:'qa.txt',contentType:'text/plain',fileUrl:'/api/qa-file',department:'Supervisión',
        status:'approved',channel:'requirements',recipientDepartment:'Almacén',isRecipient:true,
        createdUtc:'2026-11-26T16:00:00Z',warehouseAssigned:[],warehouseRequest:{number:'SOL-ALM-QA-607',lines:[{kind:'EQUIPMENT',productId:'STOCK-1',name:'Equipo de prueba',quantity:1}]}};
      globalThis.qaRoot.render(entry.j.jsx(Detail,{item,warehouseAccess:true,onBack:()=>{},onChanged:async()=>{}}));
    },{asset,main});
    await page.getByRole('button',{name:'Asignar equipo y serial para despachar',exact:true}).click({timeout:5000});
    await page.getByPlaceholder('Nombre, marca o código').fill('prueba');
    await page.getByPlaceholder('Escribe o escanea el serial').fill('QA-001');
    await page.getByRole('button',{name:'Asignar y enviar a Despachar',exact:true}).click();
    assert.deepEqual(writes.at(-1)?.equipment,[{lineIndex:0,productId:'STOCK-1',name:'Equipo de prueba',serial:'QA-001',quantity:1}]);
    console.log(asset+' · asignación verificada');
  }
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
