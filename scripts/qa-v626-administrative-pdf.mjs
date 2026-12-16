import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import path from 'node:path';
import {PDFDocument,StandardFonts} from 'pdf-lib';

const require=createRequire(process.env.WAREHOUSE_QA_PLAYWRIGHT||'C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const {chromium}=require('playwright');
const [root,output]=process.argv.slice(2);
const index=readFileSync(path.join(root,'index.html'),'utf8');
const main=index.match(/src="(\/assets\/index-V599-UNICO-(V62[67])\.js\?[^"]+)"/);
const release=main[2];
const server=createServer((req,res)=>{
  const route=new URL(req.url,'http://localhost').pathname;
  try{
    let body=route==='/qa'?'<meta charset="utf-8"><style>.id-pdf-scroll{height:520px;overflow:auto}.id-pdf-paper canvas{width:100%}</style><div id="root"></div>':
      readFileSync(path.join(route.startsWith('/vendor/pdfjs/')?'public':root,route));
    if(route===main[1].split('?')[0]){
      const source=body.toString();
      body=source.replace(/(\w+)\.createRoot\(document\.getElementById\("root"\)\)/,'(globalThis.qaRoot=$1.createRoot(document.getElementById("root"),{onUncaughtError:error=>console.error(error.stack)}))');
      assert.notEqual(source,body);
    }
    res.writeHead(200,{'Content-Type':/\.m?js$/.test(route)?'text/javascript':'text/html'}).end(body);
  }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
  const old=await PDFDocument.create();
  const originalPage=old.addPage([612,792]);
  originalPage.drawText('FORMULARIO HISTORICO A TAMANO COMPLETO',{x:55,y:620,size:14,font:await old.embedFont(StandardFonts.Helvetica)});
  const original=[...await old.save()];
  const logo='data:image/png;base64,'+readFileSync('public/loto-real-logo-transparent.png').toString('base64');
  const page=await browser.newPage();
  const browserErrors=[];
  page.on('pageerror',error=>browserErrors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')browserErrors.push(message.text());});
  await page.goto(`http://127.0.0.1:${server.address().port}/qa`);
  const results=await page.evaluate(async({logo,original,release})=>{
    const {b:buildReceiptCopy}=await import(`/assets/InstitutionalDocumentDetail-CJ2_ocuw-V589-V590-V599-${release}.js`);
    const {b:buildAdministrativeFormPdf}=await import(`/assets/administrative-form-data-274xajI3-V589-V590-V599-${release}.js`);
    const {buildBenefitsSealedCopy}=await import(`/assets/labor-benefits-workflow-V587-V589-V590-V599-${release}.js`);
    const item={id:626,status:'approved',title:'Reposición de líneas telefónicas',department:'Tecnología',recipientDepartment:'Administración',
      createdUtc:'2026-11-25T12:00:00Z',ownerDisplayName:'Solicitante QA',ownerUserName:'qa',receivedUtc:'2026-11-25T13:00:00Z',
      decisionUtc:'2026-11-25T14:00:00Z',decisionBy:'Autorizador QA',receiptCode:'REAL-REC-QA-626',verificationToken:'a'.repeat(48),
      administrativeRequest:{formType:'SIM',number:'SOL-ADM-QA-626',targetName:'Agencia QA',reason:'Reposición y activación de las líneas indicadas.'}};
    const input={number:item.administrativeRequest.number,title:item.title,subtitle:'Gestión institucional de líneas y equipos',
      department:item.department,createdBy:item.ownerDisplayName,createdByLogin:'qa',responsible:'Administración',target:'Agencia QA',logoData:logo,origin:location.origin,
      fields:[{label:'Cargo a cuenta',value:'Sí'},{label:'Gestión solicitada',value:'Reposición y activación'},{label:'Grupo responsable',value:'Costa Norte'}],
      notes:item.administrativeRequest.reason,tables:[{title:'LÍNEAS TELEFÓNICAS',headers:['N.º','Número de línea'],rows:[['1','809-555-0142']],widths:[26,160]}]};
    const generated=new Uint8Array(await buildAdministrativeFormPdf(input));
    const delivered={...item,administrativeDelivery:{number:item.administrativeRequest.number,deliveredBy:'Entrega QA',deliveredLogin:'qa@example.test',receivedBy:'Receptor QA',at:'2026-11-25T15:00:00Z'}};
    const current=await buildReceiptCopy(generated,item,logo,location.origin);
    const legacy=await buildReceiptCopy(Uint8Array.from(original),item,logo,location.origin);
    const complete=await buildReceiptCopy(generated,delivered,logo,location.origin);
    const compact=await buildReceiptCopy(new Uint8Array(await buildAdministrativeFormPdf({...input,tables:[],fields:[]})),item,logo,location.origin);
    const long=await buildReceiptCopy(new Uint8Array(await buildAdministrativeFormPdf({...input,tables:[{...input.tables[0],rows:Array.from({length:50},(_,n)=>[String(n+1),`Referencia fila ${n+1}`])}]})),item,logo,location.origin);
    const checks={...item,status:'cashier_received',recipientDepartment:'Caja',title:'Prestaciones en cheque',
      administrativeRequest:{formType:'LABOR_BENEFITS_REQUEST',number:'SOL-ADM-CHEQUE-QA',formData:{requestDate:'2026-11-25',reference:'Prestaciones QA',rows:[]}},
      history:[{action:'benefits-receive',actor:'Caja QA',login:'caja@example.test',previousStatus:'pending_cashier',at:'2026-11-25T15:00:00Z',note:'Confirmar recepción de cheques. Nombre de quien recibe el cheque: María Pérez'}]};
    const check=await buildBenefitsSealedCopy(new Uint8Array(),checks,logo,location.origin);
    const pdfjs=await import('/vendor/pdfjs/pdf.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc='/vendor/pdfjs/pdf.worker.mjs';
    async function extract(bytes){
      const task=pdfjs.getDocument({data:bytes.slice()});
      try{
        const doc=await task.promise,pages=[];
        for(let i=1;i<=doc.numPages;i++){
          const page=await doc.getPage(i);
          const {items}=await page.getTextContent();
          pages.push(items.filter(item=>item.str).map(item=>({text:item.str,x:item.transform[4],y:item.transform[5],size:item.height})));
        }
        return pages;
      }finally{await task.destroy();}
    }
    return Object.fromEntries(await Promise.all(Object.entries(release==='V627'?{current,legacy,complete,check,compact,long}:{current,legacy,complete,check}).map(async([key,bytes])=>[key,{bytes:[...bytes],pages:await extract(bytes)}])));
  },{logo,original,release});
  for(const [kind,{bytes,pages}] of Object.entries(results)){
    const pdf=await PDFDocument.load(Uint8Array.from(bytes));
    if(release==='V627'){
      const sealPage=Number(pdf.getSubject().match(/ADMIN_SEAL=(\d+)/)?.[1]);
      const deliveryPage=Number(pdf.getSubject().match(/ADMIN_DELIVERY=(\d+)/)?.[1]);
      assert(sealPage>=1&&sealPage===deliveryPage);
      const sealed=pages[sealPage-1];
      assert(sealed.some(item=>item.text==='AUTORIZADO'));
      assert(sealed.some(item=>/ENTREGA|ENTREGADO/.test(item.text)));
      assert(sealed.some(item=>/RECIBIDO|RECIBE/.test(item.text)));
      assert(!pages.flat().some(item=>/IDENTIDAD Y FIRMAS|FIRMA DE QUIEN/.test(item.text)));
      if(kind==='compact')assert.equal(sealPage,1);
      if(kind==='current'||kind==='complete'||kind==='legacy')assert.equal(sealPage,2);
      if(kind==='current'){
        assert(pages[0].some(item=>item.text==='809-555-0142'));
        assert(pages[0].some(item=>item.text==='Reposición y activación'&&item.size>=9));
        assert(pages[0].some(item=>item.text==='Reposición y activación de las líneas indicadas.'));
        assert(!sealed.some(item=>item.text==='809-555-0142'));
      }
      if(kind==='legacy'){
        assert.deepEqual(pdf.getPage(0).getSize(),{width:612,height:792});
        assert(pages[0].some(item=>item.text.includes('FORMULARIO HISTORICO')&&item.size>=14));
      }
      if(kind==='long'){
        assert(sealPage>2);
        assert(pages.slice(0,sealPage-1).flat().some(item=>item.text==='Referencia fila 50'));
      }
      if(kind==='complete'||kind==='check')assert.equal(sealed.filter(item=>item.text==='FIRMA MANUAL').length,2);
      writeFileSync(path.join(output,`${kind}.pdf`),Buffer.from(bytes));
      continue;
    }
    assert.match(pdf.getSubject(),/ADMIN_SEAL=1,111,186,87,33/);
    assert.match(pdf.getSubject(),/ADMIN_DELIVERY=1,12,233,90,36/);
    const first=pages[0];
    assert(first.some(item=>item.text==='MOTIVO / OBSERVACIONES'&&item.x<100));
    assert(first.some(item=>item.text==='AUTORIZADO'&&item.x>315));
    assert(first.some(item=>/ENTREGA/.test(item.text)&&item.x<290));
    assert(first.some(item=>/RECIBIDO|RECIBE/.test(item.text)&&item.x>290));
    if(kind==='current')assert(first.some(item=>item.text==='Reposición y activación'&&item.size>=9));
    if(kind==='legacy'){
      assert.deepEqual(pdf.getPage(1).getSize(),{width:612,height:792});
      assert(pages[1].some(item=>item.text.includes('FORMULARIO HISTORICO')&&item.size>=14));
    }
    if(kind==='complete'||kind==='check')assert.equal(first.filter(item=>item.text==='FIRMA MANUAL').length,2);
    writeFileSync(path.join(output,`${kind}.pdf`),Buffer.from(bytes));
  }
  if(release==='V627'){
    await page.evaluate(async({main,bytes})=>{
      const [entry,{c:Canvas}]=await Promise.all([import(main),import('/assets/InstitutionalDocumentDetail-CJ2_ocuw-V589-V590-V599-V627.js')]);
      globalThis.qaRoot.render(entry.j.jsx(Canvas,{data:Uint8Array.from(bytes),showAdministrativeSeal:true}));
    },{main:main[1],bytes:results.complete.bytes});
    const jump=page.getByRole('button',{name:'Ver sello · página 2'});
    await jump.click({timeout:5500}).catch(async reason=>{
      throw new Error(`${await page.locator('body').innerText()} | ${browserErrors.join(' / ')}`,{cause:reason});
    });
    await page.getByText('Página 2 / 2',{exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelector('.id-pdf-scroll').scrollTop>0);
    await page.evaluate(async({main,bytes})=>{
      const [entry,{c:Canvas}]=await Promise.all([import(main),import('/assets/InstitutionalDocumentDetail-CJ2_ocuw-V589-V590-V599-V627.js')]);
      globalThis.qaRoot.render(entry.j.jsx(Canvas,{key:'checks',data:Uint8Array.from(bytes),showCustodySeals:true}));
    },{main:main[1],bytes:results.complete.bytes});
    await page.getByText('Página 2 / 2',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Ver QR autorizado'}).waitFor();
  }
  console.log('Formulario nuevo, histórico, entregado y cheque verificados.');
}finally{
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
