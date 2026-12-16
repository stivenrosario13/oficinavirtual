import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import path from 'node:path';

const require = createRequire(process.env.WAREHOUSE_QA_PLAYWRIGHT || 'C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const {chromium} = require('playwright');
const [root] = process.argv.slice(2);
const mime = {'.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const server = createServer((request,response)=>{
 const name = new URL(request.url,'http://localhost').pathname;
 const file = path.join(root,name==='/'?'index.html':name);
 try {
  const data=readFileSync(file);
  response.writeHead(200,{'Content-Type':mime[path.extname(file)]||'text/html'}).end(data);
 } catch { response.writeHead(404).end(); }
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({channel:'msedge',headless:true});
let detailRequests=0, failWarehouse=true;
const agencies = [
 {id:'a1',codigo:'001',terminal:'Agencia Centro',grupo:'Mango',isActive:true},
 {id:'a2',codigo:'002',terminal:'Agencia Norte',grupo:'Mango',isActive:true},
 {id:'a3',codigo:'003',terminal:'Agencia Este',grupo:'Grupo Este',isActive:true},
];
const counts = [
 {department:'TECHNOLOGY',tickets:6,findings:2,solutions:12},
 {department:'GENERAL_SERVICES',tickets:0,findings:0,solutions:5},
];
const tickets = [
 {id:'t1',codigo:'001',grupo:'Mango',status:'OPEN'},
 {id:'t2',codigo:'001',grupo:'Mango',status:'CLOSED'},
];
const tasks = [
 {id:1,department:'Tecnología',status:'approved'},
 {id:2,department:'Tecnología',status:'received'},
 {id:3,department:'Tecnología',status:'draft'},
];
async function openPage({mobile=false,admin=true}={}){
 const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:950},serviceWorkers:'block'});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>localStorage.setItem('push-prompt-dismissed','1'));
 await page.route('**/api/**',route=>{
  const {pathname}=new URL(route.request().url());
  if(pathname==='/api/admin/session')return route.fulfill({json:{
   authenticated:true,id:'qa',email:'qa@example.test',displayName:'Usuario QA',role:admin?'Administrator':'Department',
   scope:'all',permissions:admin?{canView:true,canViewSupportDashboard:true,canManageUsers:true,canManageAgencies:true,canViewDocuments:true}: {canView:true},
  }});
  if(pathname==='/api/license/status')return route.fulfill({json:{allowed:true,enabled:true,status:'ACTIVE',code:'ACTIVE',message:'QA'}});
  if(pathname==='/api/tickets/agencies')return route.fulfill({json:{agencies,catalogComplete:true}});
  if(pathname==='/api/support/metrics')return route.fulfill({json:{metrics:counts}});
  if(pathname==='/api/support/directory'||pathname==='/api/support/catalog')return route.fulfill({json:{departments:[
   {code:'TECHNOLOGY',name:'Tecnología',isActive:true,categories:[]},
   {code:'GENERAL_SERVICES',name:'Servicios Generales',isActive:true,categories:[]},
   {code:'ACCOUNTING',name:'Contabilidad',isActive:true,categories:[]},
  ]}});
  if(pathname==='/api/dashboard/home-summary')return route.fulfill({json:{recent:[{ticketNumber:7,subject:'Revisión',agency:'Agencia Centro',updatedAt:'2026-12-04T13:30:00Z'}]}});
  if(pathname==='/api/tickets'){detailRequests++;return route.fulfill({json:{tickets}});}
  if(pathname==='/api/institutional-documents/warehouse-queue')return failWarehouse?route.fulfill({status:500,json:{}}):route.fulfill({json:tasks});
  return route.fulfill({json:[]});
 });
 await page.goto(`http://127.0.0.1:${server.address().port}/?_release=V651-INICIO-PANEL-CONTROL`);
 try { await page.getByRole('heading',{name:'Oficina Virtual',exact:true}).waitFor({timeout:7000}); }
 catch (error) { console.error(await page.locator('body').innerText(),errors); throw error; }
 return {page,errors};
}

try {
 const {page,errors}=await openPage();
 const dashboard=page.locator('.portal-home-dashboard');
 assert.equal(await dashboard.evaluate(el=>getComputedStyle(el).display),'grid');
 const kpis=dashboard.locator('.portal-home-kpis');
 await kpis.getByRole('button',{name:/Tickets activos 6/}).waitFor();
 await kpis.getByRole('button',{name:/Soluciones registradas 17/}).waitFor();
 await kpis.getByRole('button',{name:/Grupos 2/}).waitFor();
 await kpis.getByRole('button',{name:/Agencias 3/}).waitFor();
 await kpis.getByRole('button',{name:/Departamentos 3/}).waitFor();
 assert.deepEqual(await dashboard.getByRole('row',{name:/Contabilidad/}).getByRole('cell').allTextContents(),['0','0','0']);
 await kpis.getByRole('button',{name:/Solicitudes a Almacén —/}).waitFor();
 await dashboard.getByText('Algunos indicadores no se pudieron actualizar.',{exact:false}).waitFor();
 assert.deepEqual(await dashboard.getByRole('row',{name:/Servicios Generales/}).getByRole('cell').allTextContents(),['0','0','5']);
 assert.equal(detailRequests,0);
 failWarehouse=false;
 await dashboard.getByRole('button',{name:'Actualizar indicadores'}).click();
 await kpis.getByRole('button',{name:/Solicitudes a Almacén 2/}).click();
 assert.deepEqual(await dashboard.getByRole('row',{name:/Tecnología/}).getByRole('cell').allTextContents(),['2','1']);
 await dashboard.getByRole('button',{name:'Grupos',exact:true}).click();
 await dashboard.getByRole('row',{name:'Mango 2 1 1'}).waitFor();
 assert.equal(detailRequests,1);
 await dashboard.getByRole('button',{name:'Agencias',exact:true}).click();
 await dashboard.getByRole('searchbox').fill('002');
 await dashboard.getByRole('row',{name:/Agencia Norte.*002.*0 0/}).waitFor();
 await dashboard.getByRole('navigation',{name:'Accesos rápidos'}).getByRole('button',{name:/Actualizar agencias/}).click();
 await page.getByRole('heading',{name:'Actualización de agencias'}).waitFor();
 await page.getByRole('button',{name:'Inicio',exact:true}).filter({visible:true}).first().click();
 await dashboard.waitFor();
 assert.deepEqual(errors,[]);
 await page.close();

 const {page:mobile,errors:mobileErrors}=await openPage({mobile:true,admin:false});
 const mobileDashboard=mobile.locator('.portal-home-dashboard');
 await mobileDashboard.getByRole('img',{name:'Loto Real'}).waitFor();
 assert.equal(await mobileDashboard.getByRole('button',{name:/Usuarios y permisos|Formularios administrativos|Taller|Solicitudes a Almacén/}).count(),0);
 assert.equal(await mobile.getByRole('button',{name:'Ir al inicio'}).isVisible(),true);
 assert.equal(await mobileDashboard.evaluate(el=>el.getBoundingClientRect().right<=window.innerWidth),true);
 assert.deepEqual(mobileErrors,[]);
 console.log('Verified desktop and mobile Inicio, permission-aware shortcuts, zero and failed counts, warehouse totals, and group and agency breakdowns.');
} finally {
 await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
