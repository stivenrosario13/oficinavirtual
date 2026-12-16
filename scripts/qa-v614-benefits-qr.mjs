import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import path from 'node:path';

const require=createRequire(process.env.WAREHOUSE_QA_PLAYWRIGHT||'C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const {chromium}=require('playwright');
const [root,output]=process.argv.slice(2);
const index=readFileSync(path.join(root,'index.html'),'utf8');
const main=index.match(/src="(\/assets\/index-V599-UNICO-V61[45]\.js\?[^"]+)"/)?.[1];
assert(main);
const release=main.match(/-V(61[45])\.js/)[1];
const rejectsWrongQrLocally=release==='615';
const benefits=`/assets/labor-benefits-workflow-V587-V589-V590-V599-V${release}.js`;
const board=`/assets/AdministrativeRequests-BeZ-8w6U-V588-V589-V590-V599-V${release}.js`;
const server=createServer((req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  try{
    const file=path.join(root,pathname);
    let data=pathname==='/qa.html'?'<meta charset=utf-8><div id="root"></div>':readFileSync(file);
    if(pathname===main.split('?')[0]){
      const before=data.toString();
      data=before.replace(/(\w+)\.createRoot\(document\.getElementById\("root"\)\)/,'(globalThis.qaRoot=$1.createRoot(document.getElementById("root")))');
      assert.notEqual(data,before);
      if(rejectsWrongQrLocally)data+='\nexport {zv as testValidation,Ji as testTelemetry,setOperationalErrorReporting as setTelemetry,wv as testLogin};';
    }
    res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html'});
    res.end(data);
  }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
  const page=await browser.newPage();
  const errors=[],requests=[];
  page.on('pageerror',error=>errors.push(error.message));
  const receipt={action:'benefits-receive',actor:'Caja de prueba',login:'caja.qa@example.test',previousStatus:'pending_cashier',at:'2026-11-27T20:00:00Z'};
  const doc={
    id:614,title:'Prestaciones de prueba',status:'pending_cashier',department:'Administración',recipientDepartment:'Caja',
    ownerDisplayName:'Solicitante QA',ownerUserName:'qa',createdUtc:'2026-11-21T12:00:00Z',
    administrativeRequest:{number:'SOL-ADM-CHEQUES-QA614',formType:'LABOR_BENEFITS_REQUEST',assetType:'OTRO',targetType:'AGENCIA',
      targetName:'Contabilidad',formData:{requestDate:'2026-11-21',reference:'Prestaciones QA',
        rows:[{agency:'605418',beneficiaryName:'Persona de prueba',exitDate:'2026-11-13',exitReason:'Desahucio',amount:'50000',contact:'0000000000'}]}},
    history:[
      {action:'benefits-authorize-checks',actor:'Autorizador de prueba',login:'autoriza.qa@example.test',at:'2026-11-27T18:00:00Z',previousStatus:'checks_ready'},
      {action:'benefits-send-cashier',actor:'Entrega de prueba',login:'entrega.qa@example.test',at:'2026-11-27T19:00:00Z',previousStatus:'checks_authorized'},
    ],
    benefitsWorkflow:{statusLabel:'Cheques enviados a Caja',currentDepartment:'Caja',actions:[{action:'benefits-receive',label:'Confirmar recepción de cheques'}]},
  };
  const updated={...doc,status:'cashier_received',history:[...doc.history,receipt],
    receivedUtc:receipt.at,receiverDisplayName:receipt.actor,receiverLogin:receipt.login,
    benefitsWorkflow:{statusLabel:'Recibidos en Caja · pendiente de pago',currentDepartment:'Caja',actions:[]}};
  const qr='REAL-CHEQUES|614|SOL-ADM-CHEQUES-QA614';
  let confirmed=false, stale=false;
  const backgroundRequests=[];
  const supportRequests=[];
  await page.route('**/api/**',route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/api/admin/presence'||url.pathname==='/api/operational-errors'){
      backgroundRequests.push(url.pathname);
      return route.fulfill({status:403,json:{error:'Forbidden'}});
    }
    if(url.pathname.startsWith('/api/support/')){
      supportRequests.push(url.pathname);
      if(url.pathname==='/api/support/catalog')return route.fulfill({json:{departments:[{code:'TECHNOLOGY',name:'Tecnología QA',categories:[],accentColor:'#55aaff'}]}});
    }
    if(url.pathname==='/api/admin/login')return route.fulfill({status:401,json:{error:'Credenciales incorrectas o usuario desactivado.'}});
    if(route.request().url().endsWith('/actions/benefits-receive')){
      const body=route.request().postDataJSON();
      requests.push(body);
      if(body.sealQr!==qr)return route.fulfill({status:400,json:{error:'El QR debe corresponder a esta solicitud.'}});
      confirmed=true;
      if(stale)return route.fulfill({status:409,json:{error:'La recepción ya fue registrada.'}});
      return route.fulfill({json:{ok:true}});
    }
    if(route.request().url().endsWith('/api/institutional-documents/614'))return route.fulfill({json:confirmed?updated:doc});
    return route.fulfill({json:{}});
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/qa.html`);
  await page.evaluate(async({main,benefits,board,doc})=>{
    const entry=await import(main);
    const {LaborBenefitsProgress,isLaborBenefits}=await import(benefits);
    const source=await (await fetch(board)).text();
    const callback=source.match(/async function Ge\(updated\)\{.*?\}async function Ve\(/)?.[0].replace('async function Ve(','');
    if(!callback)throw new Error('Missing release detail refresh callback');
    const setDetail=next=>{
      globalThis.changedDocument=next;
      show(next);
    };
    // Hold the board request open so the detail can update independently.
    const refreshBoard=()=>new Promise(()=>{});
    const getDetail=async url=>(await fetch(url)).json();
    const onChanged=new Function('G','z','C','j','__isBenefits',callback+';return Ge;')(setDetail,doc,refreshBoard,getDetail,isLaborBenefits);
    const show=item=>globalThis.qaRoot.render(entry.j.jsx(LaborBenefitsProgress,{item,onChanged}));
    globalThis.resetDocument=()=>globalThis.qaRoot.render(entry.j.jsx(LaborBenefitsProgress,{key:'reopened',item:doc,onChanged}));
    show(doc);
  },{main,benefits,board,doc});
  await page.getByRole('button',{name:'Retiro de cheques por QR'}).click();
  const scanner=page.getByLabel('QR del sello verde AUTORIZADO');
  assert(await scanner.evaluate(el=>el===document.activeElement));
  const wrongQr=rejectsWrongQrLocally?'REAL-ADMINISTRACION|SOL-ADM-CHEQUES-QA614':'REAL-CHEQUES|999|OTRO';
  await scanner.fill(wrongQr);
  await scanner.press('Enter');
  await page.getByRole('alert').getByText(rejectsWrongQrLocally?/Escanea el QR del sello verde/:/El QR debe corresponder/).waitFor();
  if(rejectsWrongQrLocally)assert.equal(requests.length,0);
  await scanner.fill(qr);
  await scanner.press('Enter');
  await page.getByRole('heading',{name:'Recibidos en Caja · pendiente de pago'}).waitFor();
  assert.deepEqual(requests.map(r=>r.sealQr),rejectsWrongQrLocally?[qr]:[wrongQr,qr]);
  if(rejectsWrongQrLocally){
    stale=true;
    await page.evaluate(()=>globalThis.resetDocument());
    await page.getByRole('button',{name:'Retiro de cheques por QR'}).click();
    await scanner.fill(qr);
    await scanner.press('Enter');
    await page.getByRole('heading',{name:'Recibidos en Caja · pendiente de pago'}).waitFor();
    assert.deepEqual(requests.map(r=>r.sealQr),[qr,qr]);
    await page.evaluate(async main=>{
      const entry=await import(main);
      const start=entry.testValidation(()=>{},false);
      document.dispatchEvent(new Event('visibilitychange'));
      start();
      entry.setTelemetry(false);
      entry.testTelemetry({action:'Test',detail:'Restricted profile'});
    },main);
    assert.deepEqual(backgroundRequests,[]);
    await Promise.all([
      page.waitForResponse(response=>response.url().includes('/api/operational-errors')&&response.status()===403),
      page.waitForResponse(response=>response.url().includes('/api/admin/presence')&&response.status()===403),
      page.evaluate(async main=>{
        const entry=await import(main);
        globalThis.stopValidation=entry.testValidation(()=>{},true);
        entry.setTelemetry(true);
        entry.testTelemetry({action:'Test',detail:'First failure'});
      },main)
    ]);
    await page.evaluate(async main=>{
      const entry=await import(main);
      document.dispatchEvent(new Event('visibilitychange'));
      entry.testTelemetry({action:'Test',detail:'Second failure'});
      globalThis.stopValidation();
    },main);
    assert.deepEqual(backgroundRequests.sort(),['/api/admin/presence','/api/operational-errors']);
  }
  const logo='data:image/png;base64,'+readFileSync('public/loto-real-logo-transparent.png').toString('base64');
  const copies=await page.evaluate(async({benefits,doc,logo})=>{
    const {buildBenefitsSealedCopy}=await import(benefits);
    const make=async item=>[...await buildBenefitsSealedCopy(new Uint8Array(),item,logo,location.origin)];
    return {before:await make(doc),after:await make(globalThis.changedDocument)};
  },{benefits,doc,logo});
  for(const [phase,bytes] of Object.entries(copies)){
    assert(bytes.length>1000);
    writeFileSync(path.join(output,`cheques-${phase}.pdf`),Buffer.from(bytes));
  }
  if(rejectsWrongQrLocally){
    const session={id:'qa-department',email:'qa@example.test',displayName:'QA',role:'Department',scope:'support-department',permissions:{canViewSupportDashboard:true}};
    await page.evaluate(async({main,session})=>{
      const [entry,{default:ProfileSettings}]=await Promise.all([
        import(main),import('/assets/ProfileSettings-BtKRlQ3a-V589-V590-V599-V615.js')
      ]);
      globalThis.qaRoot.render(entry.j.jsx(ProfileSettings,{session,onClose(){},onSession(){}}));
    },{main,session});
    const username=page.locator('.profile-password-form input[autocomplete="username"]');
    assert.equal(await username.inputValue(),session.email);
    await page.evaluate(async({main,session})=>{
      const [entry,{default:TicketCenter}]=await Promise.all([
        import(main),import('/assets/TicketCenter-C2pfZTaX-V589-V590-V599-V615.js')
      ]);
      globalThis.qaRoot.render(entry.j.jsx(TicketCenter,{session,onSessionExpired(){}}));
    },{main,session});
    await page.getByText('Tecnología QA',{exact:true}).first().waitFor();
    assert(supportRequests.includes('/api/support/catalog'));
    assert(!supportRequests.includes('/api/support/directory')&&!supportRequests.includes('/api/support/metrics'));
    await page.evaluate(async main=>{
      const entry=await import(main);
      globalThis.qaRoot.render(entry.j.jsx(entry.testLogin,{onSuccess(){throw new Error('A rejected login must not open a session');}}));
    },main);
    await page.getByLabel('Usuario corporativo').fill('cuenta.de.prueba');
    await page.getByLabel('Contraseña',{exact:true}).fill('incorrecta');
    await page.getByRole('button',{name:'Entrar al sistema'}).click();
    await page.getByRole('alert').getByText('Credenciales incorrectas o usuario desactivado.').waitFor();
  }
  assert.deepEqual(errors,[]);
  console.log('QR incorrecto rechazado, retiro confirmado con el QR correcto y ambas copias PDF generadas');
}finally{
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
