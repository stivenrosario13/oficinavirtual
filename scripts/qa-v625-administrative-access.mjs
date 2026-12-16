import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import path from 'node:path';

const require=createRequire(process.env.WAREHOUSE_QA_PLAYWRIGHT||'C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const {chromium}=require('playwright');
const [root]=process.argv.slice(2);
const html=readFileSync(path.join(root,'index.html'),'utf8');
const main=html.match(/src="(\/assets\/index-V599-UNICO-V625\.js\?[^"]+)"/)[1];
const files=readdirSync(path.join(root,'assets'));
const portal=files.find(file=>file.startsWith('AdministrativePortal-DWX')&&file.endsWith('-V625.js'));
const requests=files.find(file=>file.startsWith('AdministrativeRequests-BeZ')&&file.endsWith('-V625.js'));
assert(portal&&requests);
const server=createServer((req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  try{
    const file=path.join(root,pathname);
    let body=pathname==='/qa'?'<meta charset="utf-8"><div id="root"></div>':readFileSync(file);
    if(pathname===main.split('?')[0]){
      body=body.toString().replace(/(\w+)\.createRoot\(document\.getElementById\("root"\)\)/,'(globalThis.qaRoot=$1.createRoot(document.getElementById("root")))')+'\nexport {pc as testDepartmentNav,jm as testAdministrativeNav};';
    }
    res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html'}).end(body);
  }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
  const page=await browser.newPage();
  const errors=[],apiReads=[],deliveries=[];
  page.on('pageerror',error=>errors.push(error.message));
  const approved={id:1,title:'Entrega de módem QA',department:'Administración',recipientDepartment:'Administración',isRecipient:true,status:'approved',createdUtc:'2026-11-30T12:00:00Z',
    administrativeRequest:{number:'SOL-ADM-QA-01',formType:'MODEM',assetType:'MODEM'}};
  const contract={...approved,id:2,title:'Renovación de alquiler QA',status:'received',isOwner:true,
    administrativeRequest:{number:'SOL-ADM-QA-02',formType:'CONTRACT_RENEWAL',assetType:'OTRO',targetName:'José Pérez',agencyCode:'606158',
      formData:{ownerName:'José Pérez',ownerId:'001-0000000-9',agencyGroup:'Costa Norte'}}};
  const rejected={...approved,id:3,title:'Equipo sin autorizar QA',status:'pending'};
  await page.route('**/api/**',route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/api/administrative-assets')return route.fulfill({json:[{id:'qa-modem',kind:'MODEM',label:'Módem QA',identifier:'SERIAL-QA',status:'DISPONIBLE'}]});
    if(url.pathname==='/api/administrative-assets/requests/1/deliver'){
      deliveries.push(route.request().postDataJSON());
      return route.fulfill({json:{ok:true}});
    }
    if(url.pathname==='/api/institutional-documents/1')return route.fulfill({status:503,json:{error:'Detalle simulado'}});
    if(url.pathname==='/api/institutional-documents'&&url.searchParams.has('administrative')){
      apiReads.push(url.href);
      return route.fulfill({json:[approved,contract,rejected]});
    }
    return route.fulfill({json:[]});
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/qa`);
  await page.evaluate(async({main,portal,requests})=>{
    const [entry,{default:Portal},{default:Requests}]=await Promise.all([import(main),import('/assets/'+portal),import('/assets/'+requests)]);
    globalThis.openQA=({id,role,canViewDocuments,canManageAdministrativeAssets,direct})=>{
      const session={id,role,email:'qa@example.test',displayName:'Usuario de prueba',
        permissions:{canViewDocuments,canManageAdministrativeAssets,canCreateTickets:true}};
      globalThis.qaRoot.render(entry.j.jsxs(entry.j.Fragment||Symbol.for('react.fragment'),{children:[
        entry.j.jsx('nav',{children:entry.j.jsx(entry.testAdministrativeNav,{canViewForms:canViewDocuments,onSelect(){}})}),
        entry.j.jsx('nav',{children:entry.j.jsx(entry.testDepartmentNav,{canViewForms:canViewDocuments,onSelect(){}})}),
        entry.j.jsx(direct?Requests:Portal,{key:id,session,departmentCode:'ADMINISTRATIVE',section:'forms'})
      ]}));
    };
  },{main,portal,requests});
  const open=options=>page.evaluate(options=>globalThis.openQA(options),options);
  await open({id:'deny',role:'Administrative',canViewDocuments:false,canManageAdministrativeAssets:true,direct:true});
  assert.equal(await page.getByText('Formularios administrativos',{exact:true}).count(),0);
  await open({id:'allow',role:'Administrative',canViewDocuments:true,canManageAdministrativeAssets:true});
  const lookup=page.getByRole('region',{name:'Consulta de dueño de agencia'});
  await lookup.waitFor();
  assert.equal(apiReads.length,1);
  for(const term of ['jose perez','00100000009','606158','Costa Norte']){
    await lookup.getByRole('searchbox').fill(term);
    await lookup.getByRole('button',{name:'Buscar etapa'}).click();
    await lookup.getByRole('heading',{name:contract.title}).waitFor();
    assert(await lookup.getByText('Recibida',{exact:true}).isVisible());
    assert.equal(await lookup.getByText('001-0000000-9',{exact:true}).count(),0);
  }
  await lookup.getByRole('searchbox').fill('sin coincidencia');
  await lookup.getByRole('button',{name:'Buscar etapa'}).click();
  await lookup.getByText('Sin formularios coincidentes').waitFor();
  const pickup=page.getByRole('button',{name:'Retiro por QR',exact:true});
  assert.equal(await pickup.count(),1);
  await pickup.click();
  const dialog=page.getByRole('dialog',{name:'Registrar entrega'});
  await dialog.waitFor();
  await dialog.getByLabel('Activo disponible').selectOption('qa-modem');
  await dialog.getByLabel('Nombre de quien recibe').fill('Receptor QA');
  await dialog.getByLabel(/Escanear QR del formulario/).fill('SOL-ADM-QA-01');
  await dialog.getByRole('button',{name:'Confirmar entrega y actualizar formulario'}).click();
  await dialog.waitFor({state:'hidden'});
  assert.deepEqual(deliveries,[{assetId:'qa-modem',assetIds:[],receivedBy:'Receptor QA',sealQr:'SOL-ADM-QA-01'}]);
  await open({id:'read-only',role:'Administrative',canViewDocuments:true,canManageAdministrativeAssets:false});
  await page.getByRole('heading',{name:approved.title}).waitFor();
  assert.equal(await pickup.count(),0);
  await open({id:'reception',role:'GroupAdministrator',canViewDocuments:true,canManageAdministrativeAssets:false});
  await lookup.waitFor();
  assert.equal(await pickup.count(),0);
  assert.deepEqual(errors,[]);
  console.log('Permisos, retiro QR y consulta por nombre, cédula, agencia y grupo verificados.');
}finally{
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
