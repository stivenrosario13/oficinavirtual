import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import path from 'node:path';

const require = createRequire('C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const {chromium} = require('playwright');
const root = path.resolve(process.argv[2]);
const html = readFileSync(path.join(root, 'index.html'), 'utf8');
const mainUrl = html.match(/type="module" crossorigin src="([^"]+)"/)?.[1];
assert(mainUrl?.includes('index-V586-UNICO.js'));
const mainFile = mainUrl.split('?')[0];
const mainCode = readFileSync(path.join(root, mainFile.slice(1)), 'utf8');
const workspaceUrl = mainCode.match(/import\("\.(\/UsersPermissionsWorkspace-V586-UNICO\.js[^"]*)"/)?.[1];
assert(workspaceUrl);
const server = createServer((req,res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  try {
    const file = path.join(root, pathname === '/' ? 'index.html' : pathname.slice(1));
    const data = readFileSync(file);
    res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
    res.end(data);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({headless:true, channel:'msedge'});
try {
  for (const mode of ['principal', 'alternativa', 'reintento']) {
    const page = await browser.newPage(mode === 'alternativa' ? {viewport:{width:390,height:844}} : {});
    await page.addInitScript(() => localStorage.setItem('push-prompt-dismissed','1'));
    page.on('pageerror', error => console.error(error.message));
    let retriesEnabled = false;
    let saved;
    await page.route('**/api/**', route => {
      const request = route.request();
      const pathname = new URL(request.url()).pathname;
      if (pathname === '/api/license/status') return route.fulfill({json:{allowed:true,status:'ACTIVE',code:'OK',message:''}});
      if (pathname === '/api/admin/session') {
        return route.fulfill({json:{
          authenticated:true, id:'qa', email:'qa@example.invalid', displayName:'Administrador QA',
          role:'Administrator', scope:'all', mustChangePassword:false,
          permissions:{canManageUsers:true,canView:true},
        }});
      }
      if (pathname === '/api/admin/agencies-catalog') return route.fulfill({json:{agencies:[
        {id:'11111111-1111-1111-1111-111111111111',codigo:'100',terminal:'Agencia Sur',grupo:'Grupo QA',isActive:true},
        {id:'22222222-2222-2222-2222-222222222222',codigo:'200',terminal:'Agencia Norte',grupo:'Grupo Norte',isActive:true},
        {id:'33333333-3333-3333-3333-333333333333',codigo:'300',terminal:'Agencia Sport Centro',grupo:'Grupo Centro',isActive:true},
        {id:'44444444-4444-4444-4444-444444444444',codigo:'400',terminal:'Agencia SPORT Este',grupo:'Grupo Este',isActive:true},
        {id:'55555555-5555-5555-5555-555555555555',codigo:'500',terminal:'Agencia Costa',grupo:'Sport en el grupo',isActive:true},
      ]}});
      if (pathname.startsWith('/api/admin/users') && ['POST','PUT'].includes(request.method())) {
        saved = request.postDataJSON();
        return route.fulfill({status:201, json:{...saved,id:'qa-user'}});
      }
      if (pathname === '/api/admin/access-profiles') return route.fulfill({status:500,json:{}});
      if (pathname === '/api/admin/groups-catalog') {
        return mode === 'principal' ? route.fulfill({json:{groups:['Grupo QA']}}) : route.fulfill({status:404,json:{}});
      }
      if (pathname === '/api/groups') {
        return mode === 'alternativa' || retriesEnabled
          ? route.fulfill({json:{groups:[{grupo:'Grupo QA',pending:1}]}})
          : route.fulfill({status:503,json:{}});
      }
      return route.fulfill({json:{users:[]}});
    });
    const release = new URL(mainUrl, 'http://localhost').searchParams.get('v');
    await page.goto(`http://127.0.0.1:${server.address().port}/?_release=${release}`);
    const users = page.getByRole('button',{name:/^Usuarios(?: y permisos)?\b/}).filter({visible:true}).first();
    await users.click({timeout:6000}).catch(async error=>{
      console.error((await page.locator('body').innerText()).slice(0,2000));
      throw error;
    });
    await page.getByRole('button',{name:'Nuevo usuario',exact:true}).click();
    await page.getByLabel('Nombre completo').fill('Persona QA');
    await page.getByLabel('Usuario',{exact:true}).fill('persona.qa');
    await page.getByRole('button',{name:'Grupos asignados (0)',exact:true}).click();
    const sport = page.getByRole('region',{name:'Grupo Sport',exact:true});
    const sportAgency = sport.getByRole('checkbox',{name:/Agencia Sport Centro/});
    await sportAgency.waitFor();
    assert.equal(await sportAgency.isChecked(),false);
    if (mode === 'reintento') {
      const retry = page.getByRole('button',{name:'Reintentar',exact:true});
      await retry.waitFor();
      retriesEnabled = true;
      await retry.click();
    }
    await page.getByLabel('Grupo QA',{exact:true}).check();
    await page.getByRole('button',{name:'Grupos asignados (1)',exact:true}).waitFor();
    assert.equal(await page.getByRole('checkbox',{name:/Agencia Norte|Agencia Costa/}).count(),0);
    await sportAgency.check();
    assert.equal(await page.getByRole('checkbox',{name:/Agencia SPORT Este/}).isChecked(),false);
    await page.getByRole('button',{name:'Agencias individuales (0)',exact:true}).click();
    await page.getByRole('searchbox',{name:'Buscar agencias asignables'}).fill('200');
    await page.getByRole('checkbox',{name:/Agencia Norte/}).check();
    await page.getByRole('button',{name:'Agencias individuales (1)',exact:true}).waitFor();
    await page.getByRole('button',{name:'Guardar usuario',exact:true}).click();
    await page.getByText('Usuario y permisos guardados.').waitFor();
    assert.equal(saved.role, 'TECHNOLOGY');
    assert.deepEqual(saved.groups, ['Grupo QA']);
    assert.deepEqual(saved.agencyIds, ['22222222-2222-2222-2222-222222222222']);
    assert.deepEqual(saved.sportAgencyIds, ['33333333-3333-3333-3333-333333333333']);
    assert.equal(saved.sportGroupEnabled,undefined);
    await page.getByRole('button',{name:/^Persona QA/}).click();
    await page.getByRole('button',{name:'Grupos asignados (2)',exact:true}).click();
    await sportAgency.waitFor();
    assert.equal(await sportAgency.isChecked(),true);
    await sportAgency.uncheck();
    await sport.getByRole('heading',{name:'Grupo Sport (0)',exact:true}).waitFor();
    await page.getByRole('button',{name:'Guardar usuario',exact:true}).click();
    await page.getByRole('dialog').waitFor({state:'hidden'});
    assert.deepEqual(saved.sportAgencyIds, []);
    assert.deepEqual(saved.agencyIds, ['22222222-2222-2222-2222-222222222222']);
    await page.getByRole('button',{name:/^Persona QA/}).click();
    await page.getByRole('button',{name:'Agencias individuales (1)',exact:true}).click();
    await page.getByRole('checkbox',{name:/Agencia Norte/}).uncheck();
    await page.getByRole('button',{name:'Guardar usuario',exact:true}).click();
    await page.getByRole('dialog').waitFor({state:'hidden'});
    assert.deepEqual(saved.agencyIds, []);
    assert.deepEqual(saved.groups, ['Grupo QA']);
    await page.close();
    console.log(`${mode}: OK`);
  }
}finally{
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
