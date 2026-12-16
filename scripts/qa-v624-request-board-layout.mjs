import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import path from 'node:path';

const require=createRequire(process.env.WAREHOUSE_QA_PLAYWRIGHT||'C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const {chromium}=require('playwright');
const [root,output]=process.argv.slice(2);
const index=readFileSync(path.join(root,'index.html'),'utf8');
const main=index.match(/src="(\/assets\/index-V599-UNICO-V623\.js\?[^"]+)"/)[1];
const css=[...index.matchAll(/href="(\/assets\/[^"]+\.css(?:\?[^"]+)?)"/g)].map(match=>`<link rel="stylesheet" href="${match[1]}">`).join('');
const workspace=readdirSync(path.join(root,'assets')).find(file=>/^AdministrativeWorkspace-.+-V623\.js$/.test(file));
assert(workspace&&css.includes('portal-request-board-layout-V624.css'));
const server=createServer((request,response)=>{
  const pathname=new URL(request.url,'http://localhost').pathname;
  try{
    const file=path.join(root,pathname);
    let body=pathname==='/qa'?'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+css+'<div id="root"></div>':readFileSync(file);
    if(pathname===main.split('?')[0]){
      const source=body.toString();
      body=source.replace(/(\w+)\.createRoot\(document\.getElementById\("root"\)\)/,'(globalThis.qaRoot=$1.createRoot(document.getElementById("root")))');
      assert.notEqual(body,source);
    }
    response.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html'}).end(body);
  }catch{response.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'msedge',headless:true});
const rows=['Monitor para Caja','Impresora de recibos','Teclado para ventanilla'].map((title,index)=>({
  id:100+index,title,status:'pending',area:'communications',channel:'requirements',department:'Caja',recipientDepartment:'Almacén',
  originalFileName:`SOL-ALM-QA-${index}.pdf`,contentType:'application/pdf',size:1024,createdUtc:'2026-11-28T12:00:00Z',
  ownerDisplayName:'Usuario de Caja',ownerUserName:'qa',description:'Solicitud de equipo institucional',history:[],sharedWith:[],
  warehouseRequest:{number:`SOL-ALM-QA-${index}`,lines:[{kind:'EQUIPMENT',name:title,quantity:1}]},
}));
const forms=[{id:401,title:'Entrega de módem',status:'approved',department:'Tecnología',recipientDepartment:'Caja',
  ownerDisplayName:'Usuario de prueba',createdUtc:'2026-11-06T12:00:00Z',
  administrativeRequest:{number:'SOL-ADM-401',formType:'MODEM',assetType:'MODEM',targetType:'AGENCIA'}}];
try{
  for(const width of [1440,390]){
    const page=await browser.newPage({viewport:{width,height:980}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/api/**',route=>{
      const url=new URL(route.request().url());
      if(url.pathname==='/api/institutional-documents')return route.fulfill({json:url.search.includes('warehouse')?rows:forms});
      return route.fulfill({json:[]});
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/qa`);
    await page.evaluate(async({main,workspace})=>{
      const [entry,{default:Workspace}]=await Promise.all([import(main),import('/assets/'+workspace)]);
      const session={id:'qa-cashier',email:'qa@example.test',displayName:'Caja QA',role:'Department',scope:'support-department',
        assignedDepartment:'CASHIER',permissions:{canViewDocuments:true}};
      globalThis.openSection=section=>globalThis.qaRoot.render(entry.j.jsx('div',{className:'office-shell sidebar-layout',children:
        entry.j.jsx('main',{className:'workspace',children:entry.j.jsx(Workspace,{session,departmentCode:'CASHIER',section})})}));
      globalThis.openSection('forms');
    },{main,workspace});
    await page.locator('.ar-hero h2').waitFor({timeout:8000}).catch(async reason=>{
      throw new Error(`${(await page.locator('body').innerText()).slice(0,600)} | ${errors.join('; ')}`,{cause:reason});
    });
    assert.equal(await page.getByRole('heading',{name:'Formularios administrativos',exact:true}).count(),1);
    await page.evaluate(()=>globalThis.openSection('warehouse'));
    await page.getByRole('heading',{name:'Monitor para Caja'}).waitFor();
    assert.equal(await page.getByRole('heading',{name:'Solicitudes a Almacén',exact:true}).count(),1);
    assert.equal(await page.getByRole('heading',{name:'Solicitudes de equipo',exact:true}).count(),0);
    for(const action of ['Nueva solicitud','Actualizar','Escanear QR y consultar etapa']){
      assert(await page.getByRole('button',{name:action,exact:true}).isVisible());
    }
    assert(await page.locator('.warehouse-pdf-list.cards').isVisible());
    const cards=await page.evaluate(()=>{
      const sheet=document.querySelector('link[href*="portal-request-board-layout-V624"]');
      const card=document.querySelector('.warehouse-pdf-list.cards article');
      const snapshot=()=>{
        const style=getComputedStyle(card),grid=getComputedStyle(card.parentElement);
        const actions=[...card.querySelectorAll('button')].map(button=>{
          const style=getComputedStyle(button);
          return [style.background,style.border,style.fontSize,style.minWidth];
        });
        return {background:style.background,border:style.border,borderRadius:style.borderRadius,
          padding:style.padding,shadow:style.boxShadow,columns:grid.gridTemplateColumns,actions};
      };
      const updated=snapshot();
      sheet.disabled=true;
      const original=snapshot();
      sheet.disabled=false;
      return {updated,original};
    });
    assert.deepEqual(cards.updated,cards.original);
    await page.screenshot({path:path.join(output,`tarjetas-almacen-${width}.png`),fullPage:true});
    await page.getByRole('button',{name:'Vista de lista'}).click();
    assert(await page.locator('.warehouse-pdf-list.list').isVisible());
    const layout=await page.evaluate(()=>{
      const catalog=document.querySelector('.mc-catalog-layout'),states=catalog.querySelector('.mc-side-panel');
      const list=catalog.querySelector('.warehouse-pdf-list');
      return {above:states.getBoundingClientRect().bottom<=list.getBoundingClientRect().top,overflow:document.documentElement.scrollWidth>innerWidth+1};
    });
    assert(layout.above&&!layout.overflow);
    const search=page.getByPlaceholder('Buscar formulario, agencia o remitente…');
    await search.fill('impresora');
    assert.equal(await page.locator('.warehouse-pdf-list article').count(),1);
    await search.clear();
    await page.screenshot({path:path.join(output,`solicitudes-almacen-${width}.png`),fullPage:true});
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log('Encabezado único y estilos originales de las tarjetas verificados en escritorio y móvil.');
}finally{
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
