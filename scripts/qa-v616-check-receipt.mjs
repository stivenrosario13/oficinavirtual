import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import path from 'node:path';
import QRCode from 'qrcode';

const require=createRequire(process.env.WAREHOUSE_QA_PLAYWRIGHT||'C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const {chromium}=require('playwright');
const [root,output]=process.argv.slice(2);
const index=readFileSync(path.join(root,'index.html'),'utf8');
const main=index.match(/src="(\/assets\/index-V599-UNICO-V(?:61[56789]|62[123])\.js\?[^"]+)"/)[1];
const release=main.match(/-V(\d+)\.js/)[1];
const modernScanner=Number(release)>=618;
const spanishScanner=Number(release)>=619;
const preservesScan=Number(release)>=621;
const capturesRecipient=Number(release)>=622;
const nameFirst=release==='623';
const details=['CJ2_ocuw','V566'].map(name=>`/assets/InstitutionalDocumentDetail-${name}-V589-V590-V599-V${release}.js`);
if(modernScanner)details.push(details[0]);
if(spanishScanner)details.push(details[1]);
const server=createServer((req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  try{
    const file=path.join(root,pathname);
    let body;
    if(pathname==='/qa.html') body='<meta charset="utf-8"><style>.id-pdf-scroll{height:480px;overflow:auto}.id-pdf-paper canvas{width:100%;height:auto;display:block}</style><div id="root"></div>';
    else if(pathname.startsWith('/vendor/pdfjs/')||pathname==='/loto-real-logo-transparent.png') body=readFileSync(path.join('public',pathname));
    else body=readFileSync(file);
    if(pathname===main.split('?')[0]){
      const source=body.toString();
      body=source.replace(/(\w+)\.createRoot\(document\.getElementById\("root"\)\)/,'(globalThis.qaRoot=$1.createRoot(document.getElementById("root")))');
      assert.notEqual(body,source);
    }
    const type=/\.m?js$/.test(file)?'text/javascript':file.endsWith('.png')?'image/png':'text/html';
    res.writeHead(200,{'Content-Type':type}).end(body);
  }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
  for(const [variant,detail] of details.entries()){
    const page=await browser.newPage({viewport:{width:1250,height:900},acceptDownloads:true});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const diagnosticQr=spanishScanner&&variant===0;
    const number=diagnosticQr?'PRUEBA-LECTOR-618':'SOL-ADM-CHEQUES-QA616';
    const id=diagnosticQr?618:616;
    const doc={
      id,title:'Prestaciones QA',status:'pending_cashier',department:'Administración',recipientDepartment:'Caja',
      contentType:'application/pdf',originalFileName:'prestaciones-qa.pdf',fileUrl:`/api/institutional-documents/${id}/file`,filePreviewAvailable:false,
      ownerDisplayName:'Solicitante QA',ownerUserName:'qa',createdUtc:'2026-11-21T12:00:00Z',channel:'requirements',isRecipient:true,
      administrativeRequest:{number,formType:'LABOR_BENEFITS_REQUEST',assetType:'OTRO',targetType:'AGENCIA',
        targetName:'Contabilidad',formData:{requestDate:'2026-11-21',reference:'Prestaciones QA',
          rows:[{agency:'605418',beneficiaryName:'Persona de prueba',exitDate:'2026-11-13',exitReason:'Desahucio',amount:'50000',contact:'0000000000'}]}},
      history:[
        {action:'benefits-authorize-checks',actor:'Autorización QA',login:'autoriza@example.test',at:'2026-11-27T18:00:00Z',previousStatus:'checks_ready'},
        {action:'benefits-send-cashier',actor:'Entrega QA',login:'entrega@example.test',at:'2026-11-27T19:00:00Z',previousStatus:'checks_authorized'},
      ],
      benefitsWorkflow:{statusLabel:'Cheques enviados a Caja',currentDepartment:'Caja',actions:[{action:'benefits-receive',label:'Confirmar recepción de cheques'}]},
    };
    const receipt={action:'benefits-receive',actor:'Caja QA',login:'caja@example.test',previousStatus:'pending_cashier',at:'2026-11-27T20:00:00Z'};
    const recipient='María Pérez Santana';
    const updated={...doc,status:'cashier_received',history:[...doc.history,receipt],
      receivedUtc:receipt.at,receiverDisplayName:receipt.actor,receiverLogin:receipt.login,
      benefitsWorkflow:{statusLabel:'Recibidos en Caja · pendiente de pago',currentDepartment:'Caja',actions:[]}};
    let scans=0, archiveRequests=0, failed=0;
    let releaseFirstScan;
    const firstScanGate=new Promise(resolve=>{releaseFirstScan=resolve;});
    await page.route('**/api/**',async route=>{
      const pathname=new URL(route.request().url()).pathname;
      if(pathname===doc.fileUrl){archiveRequests++;return route.fulfill({status:503,json:{error:'Archivo no disponible'}});}
      if(pathname.endsWith('/actions/benefits-receive')){
        assert.equal(route.request().postDataJSON().sealQr,`REAL-CHEQUES|${id}|${number}`);
        if(capturesRecipient){
          const {note}=route.request().postDataJSON();
          assert.equal(note,`Nombre de quien recibe el cheque: ${recipient}`);
          receipt.note=`Confirmar recepción de cheques. ${note}`;
        }
        if(preservesScan&&variant===1&&failed===0){
          failed++;
          await firstScanGate;
          return route.fulfill({status:503,json:{error:'Error temporal de prueba.'}});
        }
        scans++;
        return route.fulfill({json:{ok:true}});
      }
      if(pathname===`/api/institutional-documents/${id}`)return route.fulfill({json:scans?updated:doc});
      return route.fulfill({json:{}});
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/qa.html`);
    await page.evaluate(async({main,detail,doc})=>{
      const [entry,{I:DocumentDetail}]=await Promise.all([import(main),import(detail)]);
      const show=item=>globalThis.qaRoot.render(entry.j.jsx(DocumentDetail,{item,onBack(){},onChanged:async()=>{
        const response=await fetch(`/api/institutional-documents/${item.id}`);
        show(await response.json());
      }}));
      show(doc);
    },{main,detail,doc});
    await page.getByRole('button',{name:'Retiro de cheques por QR'}).click();
    const scanner=page.getByLabel('QR del sello verde AUTORIZADO');
    const recipientField=page.getByLabel('Nombre de quien recibe el cheque');
    if(nameFirst){
      assert(await recipientField.evaluate(field=>document.activeElement===field));
      assert(await scanner.isDisabled());
      assert(await page.getByRole('button',{name:'Usar cámara'}).isDisabled());
      await recipientField.fill('A');
      await recipientField.press('Enter');
      assert(await scanner.isDisabled());
      assert(await recipientField.evaluate(field=>document.activeElement===field));
      assert.equal(scans,0);
    }
    if(capturesRecipient&&(variant!==0||nameFirst)){
      await recipientField.fill('  María   Pérez Santana  ');
      await recipientField.press(nameFirst&&variant===3?'Tab':'Enter');
      if(nameFirst){
        assert(await scanner.isEnabled());
        assert(await scanner.evaluate(field=>document.activeElement===field));
      }
    }
    const qr=`REAL-CHEQUES|${id}|${number}`;
    const spanishLayout=code=>code.replaceAll('-',"'").replaceAll('|','Ç');
    if(!modernScanner||variant===3){
      await scanner.fill(qr);
      await scanner.press('Enter');
    }else if(variant===0){
      // USB reader simulation. The PDF toolbar currently owns the focus.
      const toolbar=page.getByRole('button',{name:'Acercar documento'});
      await toolbar.focus();
      if(spanishScanner){
        await toolbar.evaluate((button,raw)=>{
          for(const key of [...raw,'Enter'])button.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
        },spanishLayout(qr));
      }else{
        await page.keyboard.type(qr.replaceAll('|','\\'),{delay:3});
        await page.keyboard.press('Enter');
      }
    }else if(variant===1){
      // Some readers type the code without an Enter suffix.
      if(spanishScanner){
        const wrong=spanishLayout(`REAL-CHEQUES|999|${number}`);
        await scanner.fill(wrong);
        await scanner.press('Enter');
        await page.getByRole('alert').getByText(/este mismo expediente/).waitFor();
        assert.equal(scans,0);
        if(preservesScan)assert.equal(await scanner.inputValue(),wrong);
      }
      const valid=spanishScanner?spanishLayout(qr):qr;
      await scanner.fill(valid);
      if(preservesScan){
        assert.equal(await page.getByRole('button',{name:'Confirmar',exact:true}).count(),0);
        await page.getByRole('status').getByText('QR leído. Registrando retiro…').waitFor();
        assert.equal(await scanner.inputValue(),valid);
        releaseFirstScan();
        await page.getByRole('alert').getByText('Error temporal de prueba.').waitFor();
        assert.equal(await scanner.inputValue(),valid);
        await scanner.fill('');
        await scanner.fill(valid);
      }
    }else{
      // Feed the actual camera decoder a synthetic video frame containing the QR.
      const image=await QRCode.toDataURL(qr,{width:320,margin:4});
      await page.evaluate(image=>{
        navigator.mediaDevices.getUserMedia=async()=>{
          const canvas=document.createElement('canvas');
          canvas.width=640;canvas.height=480;
          const qr=new Image();
          qr.src=image;await qr.decode();
          const draw=()=>{
            const context=canvas.getContext('2d');
            context.fillStyle='#fff';context.fillRect(0,0,640,480);
            context.drawImage(qr,160,80);
          };
          draw();
          const interval=setInterval(draw,80);
          const stream=canvas.captureStream(12);
          const track=stream.getTracks()[0],stop=track.stop.bind(track);
          track.stop=()=>{clearInterval(interval);globalThis.testCameraStopped=true;stop();};
          return stream;
        };
      },image);
      await page.getByRole('button',{name:'Usar cámara'}).click();
    }
    if(capturesRecipient&&!nameFirst&&variant===0){
      await page.getByRole('status').getByText(/Escribe el nombre de quien recibe/).waitFor();
      assert.equal(scans,0);
      assert.equal(await scanner.inputValue(),qr);
      await recipientField.fill(recipient);
      await recipientField.press('Tab');
    }
    await page.getByRole('heading',{name:'Recibidos en Caja · pendiente de pago'}).waitFor({timeout:6500}).catch(async error=>{
      throw new Error(`Scanner variant ${variant}, requests ${scans}, errors ${JSON.stringify(errors)}, alert ${(await page.getByRole('alert').allTextContents()).join(' | ')}`,{cause:error});
    });
    assert.equal(scans,1);
    if(modernScanner&&variant===2)await page.waitForFunction(()=>globalThis.testCameraStopped===true);
    if(release==='615'){
      await page.getByText('No se pudo cargar el documento.',{exact:true}).waitFor();
      assert(archiveRequests>0);
    }else{
      const seals=page.getByRole('button',{name:'Ver sellos de entrega y recepción'});
      await seals.waitFor();
      await page.waitForFunction(()=>{
        const scroller=document.querySelector('.id-pdf-scroll');
        const canvas=scroller?.querySelector('canvas');
        if(!canvas||scroller.scrollTop<=0||canvas.height<900)return false;
        const ctx=canvas.getContext('2d');
        return [0.057,0.515].every(ratio=>{
          const row=ctx.getImageData(Math.round(canvas.width*ratio),Math.round(canvas.height*0.8),7,1).data;
          return row.some((value,index)=>index%4===0&&value<50&&row[index+2]>130);
        });
      });
      assert.equal(archiveRequests,0);
      if(release==='617'||modernScanner&&variant!==0){
        const qrVisible=(alsoCustody)=>{
          const scroller=document.querySelector('.id-pdf-scroll');
          const canvas=scroller?.querySelector('canvas');
          if(!canvas)return false;
          const area=scroller.getBoundingClientRect(),paper=canvas.getBoundingClientRect();
          const qrTop=paper.top+paper.height*0.672;
          const regionBottom=paper.top+paper.height*(alsoCustody?0.894:0.724);
          return qrTop>=area.top&&regionBottom<=area.bottom;
        };
        await page.waitForFunction(qrVisible,true);
        await page.locator('.id-pdf-scroll').screenshot({path:path.join(output,`caja-visor-${variant}.png`)});
        const scroller=page.locator('.id-pdf-scroll');
        const initial=await scroller.evaluate(element=>element.scrollTop);
        await seals.click();
        assert((await scroller.evaluate(element=>element.scrollTop))>initial);
        await page.getByRole('button',{name:'Ver QR autorizado'}).click();
        await page.waitForFunction(qrVisible,true);
      }
      const download=page.waitForEvent('download');
      await page.getByRole('button',{name:'PDF entregado y recibido'}).click();
      const saved=path.join(output,`caja-sellado-${variant}.pdf`);
      await (await download).saveAs(saved);
      if(capturesRecipient){
        const seals=await page.evaluate(async base64=>{
          const pdfjs=await import('/vendor/pdfjs/pdf.mjs');
          pdfjs.GlobalWorkerOptions.workerSrc='/vendor/pdfjs/pdf.worker.mjs';
          const task=pdfjs.getDocument({data:Uint8Array.from(atob(base64),char=>char.charCodeAt(0))});
          try{
            const first=await (await task.promise).getPage(1);
            const {items}=await first.getTextContent();
            const bottom=items.filter(item=>item.transform?.[5]>75&&item.transform[5]<190);
            return {
              delivery:bottom.filter(item=>item.transform[4]<295).map(item=>item.str).join(' '),
              receipt:bottom.filter(item=>item.transform[4]>=295).map(item=>item.str).join(' '),
            };
          }finally{await task.destroy();}
        },readFileSync(saved).toString('base64'));
        assert.match(seals.delivery,/ENTREGADO POR CAJA.*Caja QA.*FIRMA MANUAL/);
        assert.match(seals.receipt,/RECIBIDO POR.*María Pérez Santana.*FIRMA MANUAL/);
        assert(!seals.receipt.includes('caja@example.test'));
      }
    }
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log(release==='615'?'Reproducido: Caja confirmó el QR y el PDF de archivo inaccesible impidió mostrar los sellos.':
    'Ambos visores mostraron los dos sellos tras la confirmación de Caja. Las copias descargadas se guardaron para revisión.');
}finally{
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
