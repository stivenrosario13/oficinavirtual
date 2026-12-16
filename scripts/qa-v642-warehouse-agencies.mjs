import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import path from 'node:path';
import ExcelJS from 'exceljs';

const require=createRequire(process.env.WAREHOUSE_QA_PLAYWRIGHT||'C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const {chromium}=require('playwright');
const [root,version='V642']=process.argv.slice(2);
const html=readFileSync(path.join(root,'index.html'),'utf8');
const main=html.match(/src="(\/assets\/index-V599-UNICO-V\d+\.js\?[^"]+)"/)[1];
const composer=readdirSync(path.join(root,'assets')).find(file=>file.startsWith('WarehouseRequestComposer-')&&file.endsWith(`-${version}.js`));
assert(composer);

const server=createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 try{
  if(pathname==='/loto-real-logo-transparent.png'){
   res.writeHead(200,{'Content-Type':'image/png'}).end(readFileSync(new URL('../public/loto-real-logo-transparent.png',import.meta.url)));
   return;
  }
  const file=path.join(root,pathname);
  let body=pathname==='/qa'?'<meta charset="utf-8"><div id="root"></div>':readFileSync(file);
  if(pathname===main.split('?')[0]){
   body=body.toString().replace(/(\w+)\.createRoot\(document\.getElementById\("root"\)\)/,'(globalThis.qaRoot=$1.createRoot(document.getElementById("root")))');
  }
  res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html'}).end(body);
 }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
 const page=await browser.newPage();
 const errors=[],posts=[];
 page.on('pageerror',error=>{errors.push(error.message);console.error(error.stack);});
 const workbook=new ExcelJS.Workbook();
 const template=path.join(root,'plantilla-agencias-nuevas.xlsx');
 await workbook.xlsx.readFile(template);
 const sheet=workbook.getWorksheet('Agencias'),articleSheet=workbook.getWorksheet('Artículos');
 assert.equal(sheet.getCell('C10007').text,'Agencia nueva (Tecnología)');
 assert.equal(sheet.getCell('B8').text,'');
 const inventory=Array.from({length:8},(_,index)=>({
  productId:articleSheet.getCell(`B${index+8}`).text,name:articleSheet.getCell(`C${index+8}`).text,
  group:'QA',warehouse:'QA',division:'QA',availableQuantity:20,
 }));
 assert.equal(inventory[0].productId,'00300318');
 const activeInventory=version==='V647'?inventory.map(article=>({...article,productId:article.productId.replace(/^0+/,'')})):inventory;
 assert.equal(inventory.reduce((sum,_,index)=>sum+articleSheet.getCell(`D${index+8}`).value,0),13);
 const agencies=Array.from({length:10001},(_,index)=>({id:'qa-'+index,codigo:String(800000+index),terminal:'Agencia de prueba '+index,grupo:'QA'}));
 for(const [index,agency] of agencies.slice(0,2).entries())sheet.getCell(`B${8+index}`).value=agency.codigo;
 const file=(buffer)=>({name:'agencias.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(buffer)});
 const two=file(await workbook.xlsx.writeBuffer());
 articleSheet.getCell('B16').value='300318';
 articleSheet.getCell('D16').value=1;
 const duplicate=file(await workbook.xlsx.writeBuffer());
 articleSheet.getCell('B16').value=null;
 articleSheet.getCell('D16').value=null;
 for(const [index,agency] of agencies.slice(2,10000).entries())sheet.getCell(`B${10+index}`).value=agency.codigo;
 const tenThousand=file(await workbook.xlsx.writeBuffer());
 sheet.getCell('B10008').value=agencies.at(-1).codigo;
 const tooMany=file(await workbook.xlsx.writeBuffer());
 let failSecond=true;
 await page.route('**/api/**',route=>{
  const {pathname}=new URL(route.request().url());
  if(pathname==='/api/tickets/agencies')return route.fulfill({json:{agencies}});
  if(pathname==='/api/warehouse/fulfillment/inventory')return route.fulfill({json:activeInventory});
  if(pathname==='/api/support/catalog')return route.fulfill({json:{departments:[{code:'TECHNOLOGY',categories:[{code:'NEW_AGENCY',name:'Agencia nueva',isActive:true}]}]}});
  if(pathname==='/api/institutional-documents'&&route.request().method()==='POST'){
   const multipart=route.request().postData();
   const request=JSON.parse(multipart.match(/name="warehouseRequest"\r\n\r\n([^\r]+)\r\n/)[1]);
   if(!multipart.includes('%PDF-'))throw new Error('No warehouse PDF was sent');
   posts.push(request);
   if(request.agencyCode===agencies[1].codigo&&failSecond){
    failSecond=false;
    return route.fulfill({status:409,json:{error:'Interrupción de prueba'}});
   }
   return route.fulfill({json:{id:4000+posts.length,warehouseRequest:{number:request.number,ticketNumber:5000+posts.length}}});
  }
  return route.fulfill({json:[]});
 });
 await page.goto(`http://127.0.0.1:${server.address().port}/qa`);
 await page.evaluate(async({main,composer})=>{
  const [entry,{default:Composer}]=await Promise.all([import(main),import('/assets/'+composer)]);
  globalThis.openWarehouseQA=(role,supportTeam=null,linkedTicket=null)=>{
   const session={id:role,email:'qa@example.test',role,displayName:'QA',supportTeam,permissions:{canCreateTickets:true}};
   globalThis.qaRoot.render(entry.j.jsx('main',{'data-testid':role,children:
    entry.j.jsx(Composer,{key:role,session,department:supportTeam||'TECHNOLOGY',agencies:[],linkedTicket,onClose(){},onSaved(){}})}));
  };
 },{main,composer});
 const open=async(role,team)=>{
  await page.evaluate(([role,team])=>globalThis.openWarehouseQA(role,team),[role,team]);
  await page.getByTestId(role).waitFor();
 };
 const button=page.getByRole('button',{name:'Importar agencias nuevas desde Excel'});
 await open('Administrative');
 await page.getByRole('heading',{name:'Solicitud de equipos y materiales'}).waitFor();
 assert.equal(await button.count(),0);
 await open('Technology');
 await button.waitFor();
 await open('Department','TECHNICAL_FAILURE');
 await button.waitFor();
 await open('Technology','WORKSHOP');
 assert.equal(await button.count(),0);
 await open('Administrator');
 await button.click();
 const input=page.getByLabel('Archivo Excel');
 if(version==='V647'){
  await input.setInputFiles(duplicate);
  await page.getByText('Artículos, fila 16. El código 300318 está repetido.').waitFor();
 }
 await input.setInputFiles(tooMany);
 await page.getByText('El Excel admite hasta 10,000 agencias por lote.').waitFor();
 await input.setInputFiles(tenThousand);
 await page.getByText('10000 agencias · 8 artículos por agencia',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Siguiente',exact:true}).click();
 await page.getByText('800050',{exact:true}).waitFor();
 assert.equal(posts.length,0);
 await input.setInputFiles(two);
 await page.getByText('2 agencias · 8 artículos por agencia',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Crear solicitudes y tickets'}).click();
 await page.getByRole('alert').waitFor({timeout:10000});
 assert.match(await page.getByRole('alert').innerText(),/Interrupción de prueba/);
 assert.equal(posts.length,2);
 await open('Technology');
 await open('Administrator');
 await button.click();
 await input.setInputFiles(two);
 await page.getByText('1 de 2 enviadas',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Continuar pendientes'}).click();
 await page.getByText('2 de 2 enviadas',{exact:true}).waitFor();
 await page.getByText(/Ticket #5003/).waitFor();
 assert.equal(posts.length,3);
 assert.equal(posts[2].number,posts[1].number);
 for(const request of posts){
  assert.equal(request.failureDepartment,'TECHNOLOGY');
  assert.equal(request.failureCategory,'NEW_AGENCY');
  assert.equal(request.lines.length,8);
  assert.deepEqual(request.lines.map(line=>line.productId),activeInventory.map(article=>article.productId));
  assert.equal(request.lines.reduce((sum,line)=>sum+line.quantity,0),13);
 }
 assert.deepEqual(errors,[]);
 console.log('Validated 10,000 rows, over-limit rejection, roles, PDF payload, two linked tickets, and resume with the same request number.');
}finally{
 await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
