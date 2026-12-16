import {useRef,useState} from 'react';
import type {PortalSession} from '@/lib/session';
import {apiFetch as fetch} from '@/lib/api-fetch';
import {saveWarehouseRequest} from '@/lib/save-warehouse-request';
import {warehouseRequestError} from '@/lib/warehouse-request-error';
import {newAgencyFailure,parseWarehouseAgencyWorkbook,warehouseAgencyBatchLimit,warehouseAgencyTemplate,type WarehouseBulkAgency} from '@/lib/warehouse-agency-excel';
import {buildWarehouseRequestPdf} from './warehouseRequestPdf';

type Preview=Awaited<ReturnType<typeof parseWarehouseAgencyWorkbook>>;
type Saved={folio:string;ticket?:number|null};
type Progress={saved:Saved[];pending?:string};

async function warehouseBatchKey(user:string,preview:Preview,originalCodes=false){
 const input=JSON.stringify([
  user,newAgencyFailure.code,preview.agencies.map(({agency,notes})=>[agency.id,notes]),
  preview.articles.map(({productId,quantity},index)=>[originalCodes?preview.articleSourceIds[index]:productId,quantity]),
 ]);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input));
 return 'warehouse-agencies:'+Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}

function readWarehouseProgress(key:string):Progress{
 const previous=localStorage.getItem(key);
 return previous?JSON.parse(previous) as Progress:{saved:[]};
}

export default function WarehouseAgencyExcelImport({session,department,nextNumber,onBack,onSaved}:{
 session:PortalSession;department:string;nextNumber:()=>string;onBack:()=>void;onSaved:(number:string)=>void|Promise<void>;
}){
 const[preview,setPreview]=useState<Preview|null>(null),[saved,setSaved]=useState<Saved[]>([]),[busy,setBusy]=useState(false),[active,setActive]=useState(''),[reading,setReading]=useState(false),[error,setError]=useState('');
 const [page,setPage]=useState(0),[pausing,setPausing]=useState(false);
 const [fileName,setFileName]=useState(''),[expectedCount,setExpectedCount]=useState('');
 const batch=useRef(''),stop=useRef(false),running=useRef(false);
 const pageSize=50;
 async function readJson<T>(url:string):Promise<T>{
  const response=await fetch(url,{credentials:'same-origin',cache:'no-store'});
  if(!response.ok)throw await warehouseRequestError(response,'No se pudieron consultar los catálogos para la importación.');
  return response.json() as Promise<T>;
 }
 async function read(file:File){
  setPreview(null);setPage(0);setFileName(file.name);setExpectedCount('');batch.current='';
  if(file.size>20*1024*1024){setError('Selecciona un Excel de hasta 20 MB.');return;}
  setReading(true);setError('');
  try{
   const [bytes,directory,inventory,catalog]=await Promise.all([
    file.arrayBuffer(),readJson<{agencies:WarehouseBulkAgency[]}>('/api/tickets/agencies'),
    readJson<{productId:string;name:string}[]>('/api/warehouse/fulfillment/inventory'),
    readJson<{departments:{code:string;categories:{code:string;isActive:boolean}[]}[]}>('/api/support/catalog'),
   ]);
   if(!catalog.departments.some(area=>area.code===newAgencyFailure.department&&area.categories.some(category=>category.code===newAgencyFailure.code&&category.isActive)))
    throw new Error('La falla Agencia nueva no está activa en el catálogo de Tecnología.');
   const parsed=await parseWarehouseAgencyWorkbook(bytes,directory.agencies,inventory);
   if(!parsed.errors.length){
    batch.current=await warehouseBatchKey(session.id,parsed);
    if(localStorage.getItem(batch.current)===null&&parsed.articles.some((article,index)=>article.productId!==parsed.articleSourceIds[index])){
     const previousKey=await warehouseBatchKey(session.id,parsed,true);
     if(localStorage.getItem(previousKey)!==null)batch.current=previousKey;
    }
    setSaved(readWarehouseProgress(batch.current).saved);
   }
   setPreview(parsed);
  }catch(reason){setError(reason instanceof Error?reason.message:'No se pudo leer el Excel.');}
  finally{setReading(false);}
 }
 async function send(){
  if(!preview?.agencies.length||preview.errors.length||!countMatches||running.current||!batch.current)return;
  const key=batch.current;
  running.current=true;stop.current=false;setBusy(true);setPausing(false);setError('');
  async function submitRows(){
   if(!preview)return;
   const {saved:completed,pending}=readWarehouseProgress(key);
   setSaved([...completed]);
   const lines=preview.articles.map(article=>({...article,kind:'EQUIPMENT' as const,serial:'',note:''}));
   const resumeAt=completed.length;
   for(let index=resumeAt;index<preview.agencies.length&&!stop.current;index++){
    const{agency,notes}=preview.agencies[index];
    const number=(index===resumeAt&&pending)||nextNumber();
    localStorage.setItem(key,JSON.stringify({saved:completed,pending:number}));
    setActive(agency.codigo);
    const summary=`${newAgencyFailure.label}. ${notes}`.trim();
    const bytes=await buildWarehouseRequestPdf({number,department,agency,priority:'MEDIUM',notes:summary,lines,createdBy:session.displayName,createdByLogin:session.email||session.id,origin:window.location.origin});
    const body=new FormData();
    body.append('file',new Blob([bytes],{type:'application/pdf'}),`${number}.pdf`);
    body.append('area','communications');body.append('channel','requirements');body.append('title',`Solicitud a Almacén ${number}`);
    body.append('description',`${lines.length} artículo(s) · Agencia ${agency.codigo} · Agencia nueva`);
    body.append('recipientDepartment','Almacén');body.append('sourceDepartment',department);
    body.append('warehouseRequest',JSON.stringify({
     destinationType:'AGENCY',number,agencyId:agency.id,agencyCode:agency.codigo,agencyName:agency.terminal,agencyGroup:agency.grupo,
     installerId:'',installerName:'',priority:'MEDIUM',lines,failureDepartment:newAgencyFailure.department,failureCategory:newAgencyFailure.code,
     failureDescription:`${summary} Artículos: ${lines.map(line=>`${line.name} × ${line.quantity}`).join(', ')}.`.slice(0,1200),
    }));
    const result=await saveWarehouseRequest(body,number);
    completed.push({folio:number,ticket:result.warehouseRequest?.ticketNumber});
    setSaved([...completed]);
    localStorage.setItem(key,JSON.stringify({saved:completed}));
    if(index+1<preview.agencies.length&&!stop.current)await new Promise(resolve=>window.setTimeout(resolve,1100));
   }
  }
  try{
   if(navigator.locks)await navigator.locks.request(key,{ifAvailable:true},async lock=>{
    if(!lock)throw new Error('Este lote se está enviando en otra pestaña.');
    await submitRows();
   });
   else await submitRows();
  }catch(reason){
   setError(reason instanceof Error?reason.message:'No se pudo completar el envío.');
  }finally{running.current=false;setBusy(false);setPausing(false);setActive('');}
 }
 const done=Boolean(preview?.agencies.length&&saved.length===preview.agencies.length);
 const remaining=preview ? Math.max(0,preview.agencies.length-saved.length) : 0;
 const countMatches=remaining>0&&/^\d+$/.test(expectedCount)&&Number(expectedCount)===preview?.agencies.length;
 const sendLabel=saved.length&&!done?'Continuar pendientes':'Crear solicitudes y tickets';
 return <div className="warehouse-request-backdrop" role="presentation"><section className="warehouse-request-composer" role="dialog" aria-modal="true" aria-labelledby="warehouse-agency-import">
  <header><div><h2 id="warehouse-agency-import">Importar solicitudes de agencias nuevas</h2>
   <p>Un formulario de Almacén y un ticket de Tecnología por agencia. Hasta {warehouseAgencyBatchLimit.toLocaleString('en-US')} agencias por Excel.</p></div></header>
  <section>
   <p><a className="secondary" href={warehouseAgencyTemplate} download>Descargar plantilla de Excel</a></p>
   <label>Archivo Excel <input type="file" accept=".xlsx" disabled={busy||reading||saved.length>0} onChange={event=>{
    const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void read(file);
   }}/></label>
   {reading&&<p role="status">Validando agencias y artículos…</p>}
  </section>
  {error&&<p className="warehouse-request-error" role="alert">{error}</p>}
  {preview&&<section className="warehouse-request-lines" aria-label="Vista previa de la importación">
   <p>Archivo: {fileName} · Hoja Agencias</p>
   <h3>{preview.agencies.length} agencias · {preview.articles.length} artículos por agencia</h3>
   {preview.hiddenAgencyRows>0&&<p>{preview.hiddenAgencyRows} filas ocultas o filtradas excluidas del envío.</p>}
   <p>Falla de cada ticket: {newAgencyFailure.label}.</p>
   {preview.errors.length>0&&<div role="alert">
    <p>{preview.errors.length} observaciones de validación</p>
    <ul>{preview.errors.slice(0,25).map((message,index)=><li key={index}>{message}</li>)}</ul>
    {preview.errors.length>25&&<p>Corrige estas filas y vuelve a cargar el Excel para revisar las demás.</p>}
   </div>}
   <details open><summary>Agencias y resultado del envío</summary><ul>{preview.agencies.slice(page*pageSize,(page+1)*pageSize).map(({agency,rowNumber},offset)=>{
    const index=page*pageSize+offset;
    return <li key={agency.id}>
    <strong>{agency.codigo}</strong> · {agency.terminal} · Fila {rowNumber} del Excel
    {saved[index]&&<> · {saved[index].folio}{saved[index].ticket&&<> · Ticket #{saved[index].ticket}</>}</>}
   </li>})}</ul>
   {preview.agencies.length>pageSize&&<div>
    <button type="button" disabled={page===0} onClick={()=>setPage(page-1)}>Anterior</button>
    {' '}{page+1} de {Math.ceil(preview.agencies.length/pageSize)}{' '}
    <button type="button" disabled={(page+1)*pageSize>=preview.agencies.length} onClick={()=>setPage(page+1)}>Siguiente</button>
   </div>}</details>
   <details><summary>Artículos del lote</summary><ul>{preview.articles.map(article=><li key={article.productId}>{article.productId} · {article.name} × {article.quantity}</li>)}</ul></details>
   {!done&&!preview.errors.length&&<label>Cantidad de agencias que esperas cargar
    <input type="text" inputMode="numeric" value={expectedCount} onChange={event=>setExpectedCount(event.target.value.trim())} disabled={busy} />
   </label>}
   {expectedCount&&!countMatches&&!done&&<p role="alert">El Excel contiene {preview.agencies.length} agencias. Revisa las filas indicadas antes de enviar.</p>}
   <p role="status">{saved.length} de {preview.agencies.length} enviadas{pausing?' · Pausando al finalizar la solicitud actual':active&&` · Enviando agencia ${active}`}</p>
  </section>}
  <footer>
   {busy?<button type="button" disabled={pausing} onClick={()=>{stop.current=true;setPausing(true);}}>Pausar envío</button>:
    <button type="button" disabled={reading} onClick={()=>saved.length?void onSaved(saved[0].folio):onBack()}>{saved.length?'Terminar':'Volver'}</button>}
   <button className="primary" type="button" disabled={!preview||preview.errors.length>0||!countMatches||busy||reading||done} onClick={()=>void send()}>
    {busy?'Enviando…':remaining>0?`${sendLabel} · ${remaining} ${remaining===1?'agencia':'agencias'}`:sendLabel}
   </button>
  </footer>
 </section></div>;
}
