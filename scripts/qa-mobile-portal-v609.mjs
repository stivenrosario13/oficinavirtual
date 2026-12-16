import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(process.env.WAREHOUSE_QA_PLAYWRIGHT || 'C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const { chromium } = require('playwright');
const root = path.resolve(process.argv[2]);
const assertResponsive = process.argv.includes('--strict');
const bottomOnly = process.argv.includes('--bottom-only');
const desktopTitles = process.argv.includes('--desktop-titles');
const titles = process.argv.includes('--titles') || desktopTitles;
const server = createServer((req,res)=>{
  const url = new URL(req.url,'http://localhost');
  const file = path.join(root,url.pathname==='/'?'index.html':url.pathname);
  try {
    const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});
    if(process.argv.includes('--source-css')&&url.pathname.startsWith('/assets/portal-mobile-usability-')){
      const mobile=readFileSync('src/portal-mobile-usability.css','utf8');
      const dock=bottomOnly?readFileSync('src/portal-mobile-bottom-navigation.css','utf8'):'';
      res.end(mobile+'\n'+dock);
    }else res.end(readFileSync(file));
  } catch { if(!res.headersSent) res.writeHead(404);res.end(); }
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true,channel:'msedge'});
try {
  const scenarios = [[320,'Warehouse'],[390,'Administrator'],[430,'GroupAdministrator'],[390,'Technology'],[390,'Administrative'],[768,'Warehouse'],[1366,'Warehouse']];
  if(titles)scenarios.splice(2,0,[486,'Administrator']);
  if(desktopTitles)scenarios.push([1024,'Administrator'],[1440,'Administrator']);
  const fullPermissions={canView:true,canCreateTickets:true,canViewDocuments:true,canUseSupportChat:true,canViewTicketNotifications:true,canViewMaintenance:true,
    canViewWarehouseInventory:true,canViewSupportDashboard:true,canViewAllSupportDepartments:true,canViewDashboard:true,canViewFieldAudits:true,
    canAudit:true,canManageUsers:true,canManageAgencies:true,canManageAudits:true,canViewWorkshop:true,canManageDepartment:true,canConfigureSupport:true};
  for(const [width,role] of scenarios){
    if(process.argv.includes('--desktop-only')&&width<=900)continue;
    const page=await browser.newPage({viewport:{width,height:width===320?568:820},isMobile:width<800,hasTouch:width<800,serviceWorkers:'block'});
    const errors=[];
    const capturedErrors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(()=>localStorage.setItem('push-prompt-dismissed','1'));
    await page.route('**/api/**',route=>{
      const name=new URL(route.request().url()).pathname;
      if(name==='/api/admin/session')return route.fulfill({json:{authenticated:true,id:'mobile-qa',email:'qa@example.test',displayName:'Usuario de prueba móvil',role,
        supportTeam:role==='Warehouse'?'WAREHOUSE':role==='Technology'?'CALL_CENTER':null,scope:role==='Administrator'?'all':'support-department',
        permissions:role==='Administrator'?fullPermissions:{canView:true,canCreateTickets:true,canViewDocuments:true,canUseSupportChat:true,
          canViewTicketNotifications:true,canViewMaintenance:true,canViewWarehouseInventory:true,canViewSupportDashboard:true,canViewDashboard:true}}});
      if(name==='/api/license/status')return route.fulfill({json:{enabled:true,allowed:true,status:'ACTIVE',code:'ACTIVE',message:'QA'}});
      if(name==='/api/tickets')return route.fulfill({json:{tickets:[]}});
      if(name==='/api/groups')return route.fulfill({json:{groups:[]}});
      if(name==='/api/operational-errors'){
        capturedErrors.push(route.request().postData());
        return route.fulfill({json:{}});
      }
      if(name==='/api/admin/users')return route.fulfill({json:{users:[]}});
      if(name==='/api/support/directory'||name==='/api/support/catalog')return route.fulfill({json:{departments:[]}});
      if(name==='/api/support/metrics')return route.fulfill({json:{metrics:[]}});
      if(name.includes('/agencies'))return route.fulfill({json:{agencies:[],groups:[],regions:[]}});
      return route.fulfill({json:[]});
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.locator('.site-header-inner').waitFor({timeout:8000}).catch(async error=>{
      throw Error(JSON.stringify({width,errors,visible:(await page.locator('body').innerText()).slice(0,1200)}),{cause:error});
    });
    const audit = await page.evaluate(()=>{
      const size=el=>{const r=el?.getBoundingClientRect();return r&&{left:Math.round(r.left),right:Math.round(r.right),h:Math.round(r.height),w:Math.round(r.width)}};
      return {page:document.documentElement.scrollWidth,viewport:innerWidth,menu:size(document.querySelector('.sidebar-mobile-trigger')),
        rightmost:Math.max(...[...document.querySelectorAll('.header-account button')].filter(el=>el.getBoundingClientRect().width>0).map(el=>el.getBoundingClientRect().right)),
        dock:size(document.querySelector('.portal-mobile-dock, .mobile-main-nav')),profile:size(document.querySelector('.header-profile'))};
    });
    if(width<=600){
      const menu=page.getByRole('button',{name:'Abrir menú principal'});
      if(await menu.isVisible()){
        await menu.click();
        await page.getByRole('button',{name:'Cerrar menú',exact:true}).click();
      }
      const profile=page.locator('.header-profile');
      if(await profile.isVisible()){
        await profile.click();
        const dialog=page.locator('.header-user-popover, [role="dialog"]').first();
        const box=await dialog.boundingBox({timeout:2500}).catch(()=>null);
        audit.accountFits=!!box&&box.x>=0&&box.x+box.width<=width+1;
        const close=dialog.getByRole('button',{name:'Cerrar',exact:true});
        if(await close.count()) await close.click();
        else await page.keyboard.press('Escape');
      }
      if(process.argv.includes('--grouped')){
        const logo=page.locator('.mobile-header-brand img');
        assert(await logo.isVisible());
        await logo.evaluate(img=>img.decode());
        const logoSize=await logo.evaluate(img=>({width:img.getBoundingClientRect().width,natural:img.naturalWidth,computed:getComputedStyle(img).width}));
        assert(logoSize.natural>0&&logoSize.width>=40,JSON.stringify(logoSize));
        assert.equal(await page.locator('.mobile-main-nav > [data-mobile-preference]:visible').count(),0);
        const shortcut=page.locator('.mobile-settings-shortcut').first();
        if(bottomOnly) await page.getByRole('button',{name:'Configuración',exact:true}).click();
        else if(await shortcut.isVisible()) await shortcut.click();
        else await menu.click();
        const group=page.locator('#mobile-settings-links');
        if(!await group.evaluate(el=>el.open)) await group.locator('summary').click();
        const links=await group.locator('button').allTextContents();
        assert(links.includes('Ubicaciones de agencias'));
        assert.equal(links.includes('Usuarios y permisos'),role==='Administrator');
        assert.equal(links.includes('Almacenamiento'),role==='Administrator');
        assert.equal(links.includes('Reportes ejecutivos'),role==='Administrator');
        assert(await group.getByRole('button',{name:'Ubicaciones de agencias'}).isVisible());
        if(bottomOnly){
          const bounds=await page.locator('#portal-sidebar').boundingBox();
          assert(bounds&&bounds.y>0&&Math.abs(bounds.y+bounds.height-(width===320?568:820))<3,JSON.stringify(bounds));
          assert.equal(await page.locator('.sidebar-nav > button:visible').count(),0);
        }
        if(process.env.MOBILE_QA_SCREENSHOTS) await page.screenshot({path:path.join(process.env.MOBILE_QA_SCREENSHOTS,`configuracion-${role}-${width}.png`)});
        await page.getByRole('button',{name:'Cerrar menú',exact:true}).click();
        audit.settingsLinks=links.length;
      }
    }
    if(assertResponsive){
      assert(audit.page<=audit.viewport+1,JSON.stringify(audit));
      assert.deepEqual(errors,[]);
      if(width<=900){
        assert((bottomOnly?audit.menu?.h===0:audit.menu?.h>=44)&&audit.profile?.h>=44,JSON.stringify(audit));
        if(bottomOnly){
          assert(audit.dock?.h>=44&&audit.dock.left>=0&&audit.dock.right<=width,JSON.stringify(audit));
          const dock=page.locator('.portal-mobile-dock:visible, .mobile-main-nav:visible').first();
          assert(await dock.locator(':scope > button:visible').count()<=4);
          assert(await dock.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        }
        assert(audit.rightmost<=width+1,JSON.stringify(audit));
        if(width<=600) assert(audit.accountFits,JSON.stringify(audit));
      }
    }
    if(titles){
      const oldTitle=page.locator('.topbar-view-context > span:not(.mobile-header-brand)').first();
      assert.equal(await oldTitle.isVisible(),width>900&&!desktopTitles);
      if(desktopTitles&&width>900){
        assert(await page.locator('#portal-sidebar').isVisible());
        assert(await page.locator('.mobile-header-brand img').isVisible());
        assert.equal(await page.locator('.mobile-main-nav:visible,.portal-mobile-dock:visible').count(),0);
      }
      if(width<=900||desktopTitles){
        const heading=page.locator('.incident-landing-title h1,.ops-heading h1,.ar-hero h2').first();
        if(await heading.count()&&await heading.isVisible())assert.equal(await heading.evaluate(el=>getComputedStyle(el).textAlign),'center');
        if(role==='Administrator'){
          const action=page.locator('.incident-landing-title').getByRole('button',{name:'Configurar soporte',exact:true});
          if(await action.isVisible()){
            const box=await action.boundingBox();
            const headingBox=await page.locator('.incident-landing-title').boundingBox();
            assert(box&&headingBox&&Math.abs(box.x+box.width/2-headingBox.x-headingBox.width/2)<8);
          }
        }
      }
    }
    console.log(JSON.stringify({width,role,...audit,errors}));
    if(process.env.MOBILE_QA_SCREENSHOTS) await page.screenshot({path:path.join(process.env.MOBILE_QA_SCREENSHOTS,`portal-${role}-${width}.png`)});
    if(process.argv.includes('--sections')&&width<=600){
      const sidebar=page.locator('.sidebar-nav');
      const sectionButtons=sidebar.locator('button:not([data-mobile-preference])');
      const names=(await sectionButtons.allTextContents()).map(x=>x.trim());
      for(const [index,name] of names.entries()){
        if(!name||/cerrar sesi[oó]n|salir/i.test(name))continue;
        await page.keyboard.press('Escape');
        const target=sectionButtons.nth(index);
        if(bottomOnly){
          const settings=await target.evaluate(el=>Boolean(el.closest('#mobile-settings-links')));
          const mode=settings?'settings':'more';
          const sheet=page.locator('#portal-sidebar');
          const isOpen=await sheet.isVisible();
          if(isOpen&&await sheet.getAttribute('data-mobile-sheet')!==mode)await page.getByRole('button',{name:'Cerrar menú',exact:true}).click();
          if(!await sheet.isVisible())await page.getByRole('button',{name:settings?'Configuración':'Más',exact:true}).click();
        }else{
          const menu=page.locator('.sidebar-mobile-trigger');
          if(await menu.getAttribute('aria-expanded')!=='true') await menu.click();
        }
        const folded=await target.evaluate(el=>el.closest('details')?.open===false);
        if(folded) await sidebar.locator('#mobile-settings-links summary').click();
        await target.click({timeout:3000});
        await page.locator('.workspace').waitFor({timeout:5000}).catch(async error=>{
          throw Error(JSON.stringify({role,name,errors,capturedErrors,visible:(await page.locator('body').innerText()).slice(0,600)}),{cause:error});
        });
        await page.getByText('Cargando sección…',{exact:true}).waitFor({state:'hidden',timeout:5000}).catch(()=>{});
        const bounds=await page.evaluate(()=>({viewport:innerWidth,page:document.documentElement.scrollWidth,context:document.querySelector('.topbar-view-context > span:not(.mobile-header-brand) strong')?.textContent}));
        if(assertResponsive)assert(bounds.page<=bounds.viewport+1,JSON.stringify({name,...bounds}));
        console.log(JSON.stringify({role,section:name,...bounds}));
      }
      if(assertResponsive)assert.deepEqual(errors,[]);
    }
    await page.close();
  }
}finally{await browser.close();await new Promise(r=>server.close(r));}
