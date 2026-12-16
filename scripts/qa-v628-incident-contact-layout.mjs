import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import path from 'node:path';

const require=createRequire(process.env.WAREHOUSE_QA_PLAYWRIGHT||'C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const {chromium}=require('playwright');
const [root,output]=process.argv.slice(2);
const html=readFileSync(path.join(root,'index.html'),'utf8');
const main=html.match(/src="(\/assets\/index-V599-UNICO-V627\.js\?[^"]+)"/)[1];
const css=[...html.matchAll(/href="(\/assets\/[^"]+\.css(?:\?[^"]+)?)"/g)].map(match=>`<link rel="stylesheet" href="${match[1]}">`).join('');
assert(css.includes('portal-incident-ticket-layout-V628.css'));
const composer=readdirSync(path.join(root,'assets')).find(name=>name.startsWith('AdministrativeRequestComposer-')&&name.endsWith('-V627.js'));
assert(composer);
const modalCss=readdirSync(path.join(root,'assets')).filter(name=>/^(AdministrativeRequestComposer-|administrativeFormsPolish-|departmentWorkspacePolish-|SearchSelect-).*\.css$/.test(name)).map(name=>`<link rel="stylesheet" href="/assets/${name}">`).join('');
const server=createServer((req,res)=>{
  const route=new URL(req.url,'http://localhost').pathname;
  try{
    let body=route==='/qa'?'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+css+modalCss+'<div id="root"></div>':
      readFileSync(path.join(root,route));
    if(route===main.split('?')[0]){
      const original=body.toString();
      body=original.replace(/(\w+)\.createRoot\(document\.getElementById\("root"\)\)/,'(globalThis.qaRoot=$1.createRoot(document.getElementById("root")))');
      assert.notEqual(body,original);
    }
    res.writeHead(200,{'Content-Type':route.endsWith('.js')?'text/javascript':route.endsWith('.css')?'text/css':'text/html'}).end(body);
  }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
  for(const width of [1189,650,390]){
    const page=await browser.newPage({viewport:{width,height:950}});
    await page.route('**/api/**',route=>route.fulfill({json:[]}));
    await page.goto(`http://127.0.0.1:${server.address().port}/qa`);
    await page.evaluate(async({main,composer})=>{
      const [entry,module]=await Promise.all([import(main),import('/assets/'+composer)]);
      const Component=module.default||module.A;
      const session={id:'qa',email:'qa@example.test',displayName:'Administrador de prueba',role:'Administrator',permissions:{}};
      globalThis.qaRoot.render(entry.j.jsx('section',{className:'mc-hub administrative-workspace administrative-portal',children:
        entry.j.jsx(Component,{session,department:'Administración',initialKind:'incident_report',onClose(){},onSaved(){}})}));
    },{main,composer});
    const contact=page.getByLabel(/Contacto de la agente de venta/);
    await contact.waitFor();
    const boxes=await page.locator('.incident-report-form .admin-repeat-row').first().evaluate(row=>{
      const [date,ticket,contact]=[...row.querySelectorAll('input')].map(input=>input.getBoundingClientRect().toJSON());
      return {date,ticket,contact,cols:getComputedStyle(row).gridTemplateColumns,overflow:row.scrollWidth>row.clientWidth};
    });
    assert(boxes.contact.width>=180&&!boxes.overflow,JSON.stringify({width,...boxes}));
    if(width===1189)assert(Math.abs(boxes.date.y-boxes.contact.y)<1&&Math.abs(boxes.ticket.y-boxes.contact.y)<1);
    if(width===390)assert(boxes.contact.y>boxes.date.y,JSON.stringify({width,...boxes}));
    await contact.fill('809-555-0123');
    assert.equal(await contact.inputValue(),'809-555-0123');
    await page.getByRole('button',{name:/Agregar otro ticket/}).click();
    await contact.nth(1).waitFor();
    await contact.nth(1).fill('Agente QA');
    assert.equal(await contact.first().inputValue(),'809-555-0123');
    await page.getByRole('button',{name:'Eliminar ticket 2'}).click();
    assert.equal(await contact.count(),1);
    await page.screenshot({path:path.join(output,`contacto-incidente-${width}.png`)});
    await page.close();
  }
  console.log('Contacto legible y edición de tickets verificada en 1189, 650 y 390 px.');
}finally{
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
