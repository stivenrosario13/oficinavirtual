import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';

const require = createRequire('C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const {chromium} = require('playwright');
const root = path.resolve(process.argv[2]);
const html = readFileSync(path.join(root,'index.html'),'utf8');
const main = html.match(/type="module" crossorigin src="([^"]+)"/)[1];
const mainFile = new URL(main,'http://localhost').pathname;
const requests = readdirSync(path.join(root,'assets')).find(name=>/^AdministrativeRequests-.*-V587\.js$/.test(name));
assert(main.includes('index-V587-UNICO.js')&&requests);
const server = createServer((req,res)=>{
  const url = new URL(req.url,'http://localhost');
  const file = path.join(root,url.pathname==='/'?'index.html':url.pathname.slice(1));
  try {
    let data = readFileSync(file);
    if (url.pathname===mainFile) {
      const code = data.toString();
      const instrumented = code.replace(/(\w+)\.createRoot\(document\.getElementById\("root"\)\)/,'(globalThis.qaRoot=$1.createRoot(document.getElementById("root")))');
      assert.notEqual(code,instrumented);
      data=Buffer.from(instrumented);
    }
    const type = file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html';
    res.writeHead(200,{'Content-Type':type}).end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true,channel:'msedge'});
try {
  const page=await browser.newPage();
  await page.route('**/api/**',route=>route.fulfill({json:route.request().url().includes('/institutional-documents') ? [] :
    {authenticated:false,allowed:true,status:'ACTIVE',code:'OK',message:''}}));
  const release = new URL(main,'http://localhost').searchParams.get('v');
  await page.goto(`http://127.0.0.1:${server.address().port}/?_release=${release}`);
  await page.waitForFunction(()=>globalThis.qaRoot);
  for(const [role,assignedDepartment,department,visible,canCreate] of [
    ['HumanResources',null,'HUMAN_RESOURCES',true,true],
    ['Department','ACCOUNTING','ACCOUNTING',true,false],
    ['Administrative',null,undefined,true,false],
    ['Department','CASHIER','CASHIER',true,false],
    ['Technology',null,'TECHNOLOGY',false,false],
    ['Department','TREASURY','TREASURY',false,false],
    ['Administrator',null,undefined,false,false],
  ]) {
    await page.evaluate(async ({main,requests,role,assignedDepartment,department})=>{
      const entry = await import(main);
      const forms = await import('/assets/'+requests);
      const session={id:role+assignedDepartment,email:'qa@example.invalid',displayName:'Cuenta QA',role,assignedDepartment,supportTeam:assignedDepartment,permissions:{}};
      globalThis.qaRoot.render(entry.j.jsx(forms.default,{session,department},session.id));
    },{main,requests,role,assignedDepartment,department});
    const statuses=page.locator('.mc-side-panel').filter({hasText:'Estado de la solicitud'});
    await statuses.getByRole('button',{name:/Pendientes/}).waitFor({timeout:8000});
    assert.equal(await statuses.getByRole('button',{name:/Cheques autorizados para Caja/}).count(),visible?1:0);
    await page.getByRole('button',{name:'Nueva solicitud',exact:true}).click();
    const catalog=page.getByRole('dialog',{name:'Catálogo de solicitudes administrativas'});
    await catalog.waitFor();
    assert.equal(await catalog.getByRole('button',{name:/Solicitud de pago de prestaciones en cheque/}).count(),canCreate?1:0);
    await catalog.getByRole('button',{name:'Cerrar',exact:true}).click();
    console.log(`${assignedDepartment||role}: OK`);
  }
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
