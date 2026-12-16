import {useDeferredValue,useMemo,useState} from 'react';
import {administrativeDateMatches,isGasolineRecord} from '@/lib/administrative-fuel';
import {benefitsStatusLabel,benefitsStatusNames,isLaborBenefits} from '@/lib/labor-benefits-workflow';
import type {DocumentDetail,DocumentItem} from './DocumentSystemModule';
import './administrativeRequestsBoard.css';
import './administrativeOwnerLookup.css';

export type AdministrativeRequestRow = DocumentItem & Pick<DocumentDetail,'administrativeRequest'|'administrativeRegistrationOnly'|'canEditAdministrativeForm'|'administrativeDelivery'>;
type Props = {
 items: AdministrativeRequestRow[];
 loading: boolean; refreshing: boolean; showChecks: boolean;
 gasolineOnly: boolean; incidentOnly: boolean; department: string; ownerLookup?:boolean;
 title: string; createLabel: string;
 onCreate: ()=>void; onRefresh: ()=>void; onOpen: (row:AdministrativeRequestRow)=>void;
 onEdit: (row:AdministrativeRequestRow)=>void; canEdit: (row:AdministrativeRequestRow)=>boolean;
 onArchive?: (row:AdministrativeRequestRow)=>void; busy: boolean;
 onDeliver: (row:AdministrativeRequestRow)=>void; canDeliver: (row:AdministrativeRequestRow)=>boolean;
 onPdf: (row:AdministrativeRequestRow,print?:boolean)=>void;
};

const formGroups = [
 ['assets','Equipos y activos',['FLEET','MODEM','SIM','DEVICE','MARBETE','INTERNET']],
 ['contracts','Contratos y alquileres',['CONTRACT_REQUEST','CONTRACT_RENEWAL','RENTAL_CONTRACT','RENT_RECEIPT','INCREASE_LETTER']],
 ['fuel','Combustible',['FUEL_LOG','GAS_LOG']],
 ['incidents','Informes de incidentes',['INCIDENT_REPORT']],
 ['payments','Pagos y entregas',['PAYMENT','BLANK_CHECKS_DELIVERY','SIGNED_BENEFITS_CHECKS_DELIVERY']],
] as const;
const generalStates = [['all','Todas'],['pending','Pendientes'],['received','Recibidas'],['approved','Autorizadas'],['correction_requested','Por corregir'],['rejected','Rechazadas']];
const checkStages = [
 ['Recursos Humanos',['correction_requested']],
 ['Contabilidad',['pending','accounting_review']],
 ['Administrativo',['pending_administration','preparing_checks','checks_ready','checks_authorized']],
 ['Caja',['pending_cashier','cashier_received','paid']],
] as const;
const statusLabels:Record<string,string> = {pending:'Pendiente',received:'Recibida',approved:'Autorizada',registered:'Registrada',rejected:'Rechazada',correction_requested:'Por corregir',cancelled:'Anulada'};
const normalize = (value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').trim();
const dateFormatter = new Intl.DateTimeFormat('es-DO',{day:'2-digit',month:'short',year:'numeric',timeZone:'America/Santo_Domingo'});
const pageSize = 18;
const ownerFormTypes=['CONTRACT_REQUEST','CONTRACT_RENEWAL','RENTAL_CONTRACT','RENT_RECEIPT','INCREASE_LETTER'];

export function matchesAgencyOwner(row:AdministrativeRequestRow,query:string){
 const form=row.administrativeRequest;
 if(!ownerFormTypes.includes(form?.formType||''))return false;
 const fields=form?.formData||{};
 const term=normalize(query);
 if(term.length<2)return false;
 const digits=query.replace(/\D/g,'');
 const fieldsToSearch=[fields.ownerName,form?.targetName,form?.agencyCode,fields.agencyCode,fields.agencyGroup,fields.supervisorGroup];
 return fieldsToSearch.some(value=>(typeof value==='string'||typeof value==='number')&&normalize(String(value)).includes(term))||
  (/^[\d\s.-]+$/.test(query)&&digits.length>=5&&String(fields.ownerId||'').replace(/\D/g,'')===digits);
}

export function contractProgress(row:AdministrativeRequestRow){
 const delivery=row.administrativeDelivery;
 const withdrawn=Boolean(delivery?.at&&delivery.receivedBy?.trim());
 const approved=row.status==='approved'||Boolean(delivery?.at);
 const received=row.status==='received'||Boolean(row.receivedUtc)||approved;
 const exception=({draft:'Borrador',correction_requested:'Por corregir',rejected:'Rechazada',cancelled:'Anulada',registered:'Registrada'} as Record<string,string>)[row.status];
 const stage=withdrawn?4:delivery?.at?3:approved?2:received?1:0;
 const label=exception||(withdrawn?'Retiro confirmado':delivery?.at?'Entregada · pendiente de retiro':approved?'Autorizada · pendiente de entrega':received?'En proceso':'Pendiente de recepción');
 return {stage,label,exception,steps:[
  {label:'Solicitud creada',date:row.sentUtc||row.createdUtc,description:row.status==='draft'?'Pendiente de envío':'Solicitud registrada'},
  {label:'En proceso',date:row.receivedUtc,description:received?'Recibida por '+(row.recipientDepartment||'Administración'):'Pendiente de recepción'},
  {label:'Autorizada',date:approved?row.decisionUtc:undefined,description:approved?'Lista para entrega':'Pendiente de autorización'},
  {label:'Entregada',date:delivery?.at,description:delivery?.at?'Entrega registrada':'Pendiente de entrega'},
  {label:'Retirada',date:withdrawn?delivery?.at:undefined,description:withdrawn?'Retiro confirmado':'Pendiente de retiro'},
 ]};
}

function contractDate(value:string){
 const date=new Date(value);
 return Number.isNaN(date.getTime())?'':dateFormatter.format(date);
}

export function AgencyOwnerLookup({items,loading,refreshing,onOpen,onRefresh}:Pick<Props,'items'|'loading'|'refreshing'|'onOpen'|'onRefresh'>){
 const [input,setInput]=useState(''),[query,setQuery]=useState('');
 const results=useMemo(()=>items.filter(row=>matchesAgencyOwner(row,query)).sort((a,b)=>
  (b.administrativeDelivery?.at||b.decisionUtc||b.receivedUtc||b.createdUtc).localeCompare(a.administrativeDelivery?.at||a.decisionUtc||a.receivedUtc||a.createdUtc)),[items,query]);
 const busy=loading||refreshing;
 return <section className="ar-owner-lookup" aria-label="Consulta de dueño de agencia" aria-busy={busy}>
  <form className="ar-owner-query" onSubmit={event=>{event.preventDefault();if(input.trim().length<2)return;setQuery(input.trim());onRefresh();}}>
   <label>Buscar solicitud de contrato<input type="search" maxLength={100} placeholder="Nombre, cédula, código de agencia o grupo" value={input} onChange={event=>setInput(event.target.value)}/></label>
   <button type="submit" disabled={input.trim().length<2||loading}>Buscar etapa</button>
  </form>
  {query&&<><p className="ar-owner-result-count" role="status">{loading?'Consultando etapas…':results.length>20?`20 de ${results.length} formularios. Precisa la búsqueda para ver los demás.`:results.length===1?'1 formulario encontrado':results.length?`${results.length} formularios encontrados`:'Sin formularios coincidentes'}</p>
   {!loading&&results.length>0&&<div className="ar-owner-results">{results.slice(0,20).map(row=>{
    const form=row.administrativeRequest!;
    const progress=contractProgress(row);
    const title=row.title.replace(` · ${form.number}`,'').trim();
    return <article className="ar-owner-card" key={row.id}>
     <header className="ar-owner-card-header">
      <div><p className="ar-owner-folio">{form.number}</p><h3>{title}</h3><p className="ar-owner-meta">{[form.formData?.ownerName||form.targetName,form.agencyCode||form.formData?.agencyCode,form.formData?.agencyGroup].filter(Boolean).join(' · ')}</p></div>
      <div className="ar-owner-actions"><span className="ar-owner-status" data-tone={progress.exception?'exception':progress.stage===4?'complete':'active'}>{progress.label}</span><button type="button" onClick={()=>onOpen(row)}>Ver formulario</button></div>
     </header>
     <ol className="ar-owner-steps" aria-label="Etapas del contrato">
      {progress.steps.map((step,index)=>{
       const current=!progress.exception&&index===progress.stage;
       const state=current?'current':index<progress.stage||(progress.exception&&step.date)?'complete':'pending';
       const date=step.date?contractDate(step.date):'';
       return <li key={step.label} data-step={state} aria-current={current?'step':undefined}>
        <span className="ar-owner-step-number" aria-hidden="true">{index+1}</span>
        <div><strong>{step.label}</strong><small>{progress.exception&&state==='pending'?'Sin registrar':step.description}</small>{date&&<time dateTime={step.date}>{date}</time>}</div>
       </li>;
      })}
     </ol>
    </article>;
   })}</div>}</>}
 </section>;
}
function formGroup(row:AdministrativeRequestRow) {
 const code=row.administrativeRequest?.formType||row.administrativeRequest?.assetType||'';
 return formGroups.find(([, ,types])=>(types as readonly string[]).includes(code))||['other','Otros formularios'] as const;
}

export function AdministrativeRequestsBoard(props:Props) {
 const {items,loading,refreshing,showChecks,gasolineOnly,incidentOnly,department,title,createLabel,busy}=props;
 const [view,setView]=useState<'general'|'checks'>('general');
 const [state,setState]=useState('all'),[category,setCategory]=useState('all'),[query,setQuery]=useState('');
 const [from,setFrom]=useState(''),[to,setTo]=useState(''),[sort,setSort]=useState('recent');
 const [layout,setLayout]=useState<'list'|'cards'>('list'),[page,setPage]=useState(1);
 const checks=view==='checks'&&showChecks;
 const dateInvalid=!!from&&!!to&&from>to;
 const deferredQuery=useDeferredValue(query);
 const indexed=useMemo(()=>items.map(row=>({
  row,checks:isLaborBenefits(row),group:formGroup(row),
  search:normalize([row.title,row.description,row.department,row.recipientDepartment,row.ownerDisplayName,row.originalFileName,row.administrativeRequest?.number,JSON.stringify(row.administrativeRequest?.formData||{})].join(' ')),
 })),[items]);
 const generalCount=indexed.filter(item=>!item.checks).length;
 const filtered=useMemo(()=>{
  const term=normalize(deferredQuery);
  return dateInvalid?[]:indexed.filter(item=>item.checks===checks&&(checks||category==='all'||item.group[0]===category)&&(!term||item.search.includes(term))&&
   ((!from&&!to)||administrativeDateMatches(item.row,from,to)));
 },[indexed,checks,category,deferredQuery,from,to,dateInvalid]);
 const counts=useMemo(()=>{
  const result:Record<string,number>={all:filtered.length};
  for(const {row} of filtered) result[row.status]=(result[row.status]||0)+1;
  return result;
 },[filtered]);
 const results=useMemo(()=>filtered.filter(({row})=>state==='all'||row.status===state).sort((a,b)=>
  sort==='title'?a.row.title.localeCompare(b.row.title,'es'):sort==='old'?a.row.createdUtc.localeCompare(b.row.createdUtc):b.row.createdUtc.localeCompare(a.row.createdUtc)
 ),[filtered,state,sort]);
 const pageCount=Math.max(1,Math.ceil(results.length/pageSize)),currentPage=Math.min(page,pageCount);
 const activeFilters=!!(query||from||to||state!=='all'||category!=='all');
 const clear=()=>{setQuery('');setFrom('');setTo('');setState('all');setCategory('all');setPage(1);};
 const selectState=(value:string)=>{setState(value);setPage(1);};
 const switchView=(value:'general'|'checks')=>{setView(value);setState('all');setCategory('all');setPage(1);};
 const formatCount=(count:number)=>loading&&!items.length?'—':count.toLocaleString('es-DO');
 const statusFilter=(value:string,label:string)=><button key={value} type="button" aria-pressed={state===value} onClick={()=>selectState(value)}><span>{label}</span><b>{formatCount(counts[value]||0)}</b></button>;
 const resultsTitle=state==='all'?(checks?'Solicitudes de cheques':'Solicitudes'):(checks?benefitsStatusNames[state]:generalStates.find(([key])=>key===state)?.[1])||'Solicitudes';

 return <div className="ar-board" aria-busy={loading||refreshing}>
  <header className="ar-hero">
   <div>{department&&<p className="ar-context">{department}</p>}<h2>{title}</h2><p>Consulta el estado, el responsable y el expediente de cada solicitud.</p></div>
   <div className="ar-hero-actions"><button type="button" onClick={props.onRefresh} disabled={loading||refreshing}>{refreshing?'Actualizando…':'Actualizar'}</button><button type="button" className="ar-primary" onClick={props.onCreate}>{createLabel}</button></div>
  </header>
  {props.ownerLookup&&<AgencyOwnerLookup items={items} loading={loading} refreshing={refreshing} onOpen={props.onOpen} onRefresh={props.onRefresh}/>}
  {showChecks&&<nav className="ar-tabs" aria-label="Bandejas de formularios">
   <button type="button" aria-pressed={!checks} onClick={()=>switchView('general')}>Bandeja general <b>{formatCount(generalCount)}</b></button>
   <button type="button" aria-pressed={checks} onClick={()=>switchView('checks')}>Flujo de cheques <b>{formatCount(items.length-generalCount)}</b></button>
  </nav>}
  <div className="ar-filters" aria-label="Filtros de solicitudes">
   <label className="ar-search">Buscar<input type="search" value={query} placeholder="Folio, formulario, agencia o remitente" onChange={event=>{setQuery(event.target.value);setPage(1);}}/></label>
   {!checks&&!gasolineOnly&&!incidentOnly&&<label>Proceso<select value={category} onChange={event=>{setCategory(event.target.value);setPage(1);}}><option value="all">Todos los procesos</option>{formGroups.map(([key,label])=><option value={key} key={key}>{label}</option>)}<option value="other">Otros formularios</option></select></label>}
   <label>Desde<input type="date" value={from} onChange={event=>{setFrom(event.target.value);setPage(1);}}/></label>
   <label>Hasta<input type="date" min={from||undefined} value={to} onChange={event=>{setTo(event.target.value);setPage(1);}}/></label>
   <button type="button" onClick={clear} disabled={!activeFilters}>Limpiar filtros</button>
   {dateInvalid&&<span role="alert" className="ar-date-error">La fecha final debe ser igual o posterior a la inicial.</span>}
  </div>
  {checks?<section className="ar-stages" aria-label="Etapas del flujo de cheques">
   <div className="ar-stage-heading"><h3>Estado de la solicitud</h3>{statusFilter('all','Todas las etapas')}</div>
   <div className="ar-stage-grid">{checkStages.map(([area,states])=><section key={area}><h4>{area}</h4>{states.map(value=>statusFilter(value,benefitsStatusNames[value]))}</section>)}</div>
  </section>:!gasolineOnly&&<nav className="ar-states" aria-label="Estado de la solicitud">{generalStates.map(([value,label])=>statusFilter(value,label))}</nav>}
  <section className="ar-results" aria-label="Resultados">
   <header className="ar-results-header">
    <div><h3>{resultsTitle}</h3><p role="status">{loading&&!items.length?'Cargando formularios…':`${results.length} ${results.length===1?'formulario':'formularios'}`}</p></div>
    <div className="ar-result-controls">
     <label>Ordenar<select value={sort} onChange={event=>{setSort(event.target.value);setPage(1);}}><option value="recent">Más recientes</option><option value="old">Más antiguos</option><option value="title">Nombre A–Z</option></select></label>
     <div className="ar-display" aria-label="Vista de resultados"><button aria-label="Vista de lista" type="button" aria-pressed={layout==='list'} onClick={()=>setLayout('list')}>Lista</button><button aria-label="Vista de tarjetas" type="button" aria-pressed={layout==='cards'} onClick={()=>setLayout('cards')}>Tarjetas</button></div>
    </div>
   </header>
   {results.length>0?<div className="ar-records" data-layout={layout}>{results.slice((currentPage-1)*pageSize,currentPage*pageSize).map(({row,group})=><article className="ar-record" key={row.id}>
    <div className="ar-record-main"><p>{row.administrativeRequest?.number||group[1]}</p><h4>{row.title}</h4><small>{[row.department,row.ownerDisplayName||row.ownerUserName].filter(Boolean).join(' · ')}</small></div>
    <div className="ar-record-meta"><span className="ar-badge" data-state={row.status}>{checks?benefitsStatusLabel(row):row.administrativeDelivery?'Entregada':isGasolineRecord(row)?'Registrada':statusLabels[row.status]||row.status}</span><small>{Number.isFinite(Date.parse(row.createdUtc))?<time dateTime={row.createdUtc}>{dateFormatter.format(new Date(row.createdUtc))}</time>:null}{checks&&row.recipientDepartment&&<> · {row.recipientDepartment}</>}</small></div>
    <div className="ar-record-actions">
     <button type="button" className="ar-open" onClick={()=>props.onOpen(row)}>Ver formulario</button>
     {props.canDeliver(row)&&<button type="button" disabled={busy} onClick={()=>props.onDeliver(row)}>Retiro por QR</button>}
     <details className="ar-more"><summary aria-label={`Más acciones para ${row.title}`}>···</summary><div>
      {props.canEdit(row)&&<button type="button" onClick={()=>props.onEdit(row)}>Editar formulario</button>}
      {props.onArchive&&<button type="button" disabled={busy} onClick={()=>props.onArchive?.(row)}>Guardar en Archivos</button>}
      <button type="button" onClick={()=>props.onPdf(row)}>Descargar comprobante PDF</button>
      <button type="button" onClick={()=>props.onPdf(row,true)}>Imprimir</button>
     </div></details>
    </div>
   </article>)}</div>:<div className="ar-empty">
    <h4>{loading?'Cargando formularios…':activeFilters?'Sin coincidencias':'Todavía no hay solicitudes aquí'}</h4>
    <p>{loading?'Consultando la bandeja.':activeFilters?'Prueba otro proceso, estado o período.':'Los expedientes aparecerán cuando se registren o lleguen a esta bandeja.'}</p>
    {!loading&&activeFilters&&<button type="button" onClick={clear}>Restablecer filtros</button>}
   </div>}
   {pageCount>1&&<nav className="ar-pagination" aria-label="Páginas de solicitudes"><span>Página {currentPage} de {pageCount}</span><button type="button" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}>Anterior</button><button type="button" disabled={currentPage===pageCount} onClick={()=>setPage(currentPage+1)}>Siguiente</button></nav>}
  </section>
 </div>;
}
