import {isGasolineRecord} from '@/lib/administrative-fuel';
import {isLaborBenefits,canSeeBenefitsInDepartment} from '@/lib/labor-benefits-workflow';
import {administrativeLogin,canConsultAgencyContracts,isAdministrativeProfile,isIncidentOperatorAccount} from '@/lib/administrative-profiles';
import {administrativePickupCode} from '@/lib/administrative-delivery-qr';
import {administrativeDraftFromDocument,administrativeDocumentKind} from '@/lib/administrative-form-save';
import {isAdministrativeFormKind,type AdministrativeFormKind} from '@/lib/administrative-form-excel';
import { apiFetch as fetch } from "@/lib/api-fetch";
import {administrativeBoardUrl, boardSnapshot, loadBoard} from '@/lib/request-board-cache';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {CheckCircle2,Inbox,Plus,RefreshCw,Search,Truck,Wifi,X} from 'lucide-react';
import type {PortalSession} from '@/lib/session';
import {administrativeDepartmentName,belongsToAdministrativeRequests} from '@/lib/administrative-requests';
import type {DocumentDetail,DocumentItem} from './DocumentSystemModule';
import InstitutionalDocumentDetail from './InstitutionalDocumentDetail';
import {buildReceiptCopy} from './institutionalReceiptPdf';
import {downloadDocument,realLogoData} from './institutionalDocumentAssets';
import AdministrativeRequestComposer from './AdministrativeRequestComposer';
import {AdministrativeRequestsBoard,AgencyOwnerLookup} from './AdministrativeRequestsBoard';
import './administrativeRequests.css';
import './administrativeFormAlerts.css';

type Asset={id:string;kind:'FLOTA'|'MODEM';label:string;identifier:string;status:'DISPONIBLE'|'ASIGNADO'|'MANTENIMIENTO'|'BAJA';holderType?:'AGENCIA'|'EMPLEADO';holderName?:string;agencyCode?:string;notes?:string;requestId?:number};
type Request=DocumentItem&{administrativeRegistrationOnly?:boolean;canEditAdministrativeForm?:boolean;ownerDisplayName?:string;receiverDisplayName?:string;decisionBy?:string;decisionUtc?:string;administrativeRequest?:DocumentDetail['administrativeRequest'];administrativeDelivery?:DocumentDetail['administrativeDelivery']};
const administrativeRequestsCache=new Map<string,Request[]>();
async function api<T>(url:string,init?:RequestInit):Promise<T>{const response=await fetch(url,{credentials:'same-origin',cache:'no-store',...init});if(!response.ok){const body=await response.json().catch(()=>({}));throw new Error(body.message||body.error||'No se pudo completar la operación.')}return response.json() as Promise<T>}
const json=(body:object):RequestInit=>({headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const focusAdministrativeDetail=(element:HTMLDivElement|null)=>element?.focus();
const isCheckForm=(row:Request)=>['LABOR_BENEFITS_REQUEST','BLANK_CHECKS_DELIVERY','SIGNED_BENEFITS_CHECKS_DELIVERY'].includes(row.administrativeRequest?.formType||'');

function AdministrativeFormAlerts({items,onOpen}:{items:Request[];onOpen:(row:Request)=>void}){
 const titles:Record<string,string>={pending:'Pendiente de recibir',received:'Recibido',approved:'Autorizado',rejected:'Rechazado',correction_requested:'Requiere corrección'};
 const deadline=Date.now()-7*86400000;
 const notices=items.flatMap(item=>{
  const pending=item.isRecipient===true&&['pending','received'].includes(item.status);
  const changedAt=item.administrativeDelivery?.at||item.decisionUtc||item.receivedUtc;
  if(!pending&&!(item.isOwner&&changedAt&&Date.parse(changedAt)>=deadline))return [];
  const label=item.administrativeDelivery?'Entregado':titles[item.status];
  return label?[{item,label,pending,at:Date.parse(changedAt||item.createdUtc)||0}]:[];
 }).sort((left,right)=>Number(right.pending)-Number(left.pending)||right.at-left.at);
 const pending=notices.filter(notice=>notice.pending).length;
 return <details className="ar-notifications">
  <summary>Notificaciones de formularios{pending>0&&<strong>{pending} pendientes</strong>}</summary>
  {notices.length?<ul>{notices.slice(0,10).map(({item,label})=>
   <li key={item.id}><button type="button" onClick={()=>onOpen(item)}>
    <span>{item.title}</span><small>{label} · {item.administrativeRequest?.number}</small>
   </button></li>)}</ul>:<p>Sin formularios pendientes ni cambios recientes.</p>}
 </details>;
}

type RequestsProps={session:PortalSession;department?:string;incidentOnly?:boolean;ownerLookup?:boolean};
export default function AdministrativeRequests(props:RequestsProps){
 if(props.session.permissions.canViewDocuments!==true||props.ownerLookup&&!canConsultAgencyContracts(props.session))return null;
 return <AdministrativeRequestsContent {...props}/>;
}

function AdministrativeRequestsContent({session,department,incidentOnly=false,ownerLookup=false}:RequestsProps){
 const gasolineOnly=administrativeLogin(session.email)==='sandra.ramirez';
 const incidentAccount=isIncidentOperatorAccount(session.email,session.displayName);
 const supervisor=session.role==='GroupAdministrator';
 const effectiveIncidentOnly=supervisor||incidentOnly||incidentAccount;
 const supervisorIncidentView=effectiveIncidentOnly&&supervisor;
 const globalAdministrator=session.role==='Administrator';
 const manager=globalAdministrator||!department,scopeDepartment=globalAdministrator?undefined:department,departmentName=administrativeDepartmentName(scopeDepartment);
 const showBenefits=!gasolineOnly&&!effectiveIncidentOnly&&canSeeBenefitsInDepartment(session,department);
 const boardUrl=ownerLookup?`${administrativeBoardUrl}&contractLookup=1`:administrativeBoardUrl;
 const cacheKey=`${session.id}:${scopeDepartment||'GLOBAL'}:${ownerLookup?'CONTRACT_LOOKUP':effectiveIncidentOnly?'INCIDENTS':'ALL'}:${showBenefits?'CHECKS':''}`;
 const scopeRows=useCallback((rows:Request[])=>rows.filter(row=>(!supervisor||row.isOwner===true)&&
  (showBenefits||!isCheckForm(row))&&(effectiveIncidentOnly?row.administrativeRequest?.formType==='INCIDENT_REPORT':manager?Boolean(row.administrativeRequest):belongsToAdministrativeRequests(row,scopeDepartment))),[supervisor,showBenefits,effectiveIncidentOnly,manager,scopeDepartment]);
 const preloaded = boardSnapshot<Request>(session.id,boardUrl);
 const cachedRows=administrativeRequestsCache.get(cacheKey) ?? preloaded;
 const cachedItems=cachedRows?scopeRows(cachedRows):undefined;
 const [editingForm,setEditingForm]=useState<DocumentDetail|null>(null);
 const [sealQr,setSealQr]=useState(''),[deliveryError,setDeliveryError]=useState('');
 const scanner=useRef<HTMLInputElement>(null),deliveryInFlight=useRef(false);
 const[items,setItems]=useState<Request[]>(()=>cachedItems||[]),[detail,setDetail]=useState<DocumentDetail|null>(null),[loading,setLoading]=useState(()=>!cachedItems),[refreshing,setRefreshing]=useState(false),[error,setError]=useState(''),[composer,setComposer]=useState(false),[delivery,setDelivery]=useState<Request|null>(null),[receivedBy,setReceivedBy]=useState(''),[busy,setBusy]=useState(false);
 const load=useCallback(async(reuse=false)=>{const foreground=!administrativeRequestsCache.has(cacheKey)&&!boardSnapshot(session.id,boardUrl);if(foreground)setLoading(true);else setRefreshing(true);try{const rows=await loadBoard(session.id,boardUrl,()=>api<Request[]>(boardUrl),reuse);const scoped=scopeRows(rows);administrativeRequestsCache.set(cacheKey,scoped);setItems(scoped);setError('')}catch(reason){setError((reason as Error).message)}finally{setLoading(false);setRefreshing(false)}},[cacheKey,boardUrl,scopeRows,session.id]);
 useEffect(()=>{void load(true);const refresh=()=>void load();window.addEventListener('support-live-refresh',refresh);return()=>window.removeEventListener('support-live-refresh',refresh)},[load]);
 async function open(item:Request){try{setDetail(await api<DocumentDetail>(`/api/institutional-documents/${item.id}`))}catch(reason){setError((reason as Error).message)}}
 async function editForm(item:Request){try{const document=await api<DocumentDetail>(`/api/institutional-documents/${item.id}`);if(!document.canEditAdministrativeForm)throw new Error('Este formulario ya no admite edición. Actualiza el listado.');setEditingForm(document);setComposer(true)}catch(reason){setError((reason as Error).message)}}
 async function refreshDetail(updated?:DocumentDetail){
  if(detail&&isLaborBenefits(detail)){
   setDetail(updated??await api<DocumentDetail>(`/api/institutional-documents/${detail.id}`));
   void load();
   return;
  }
  await load();
  if(detail)setDetail(await api<DocumentDetail>(`/api/institutional-documents/${detail.id}`));
 }
 async function pdf(item:Request){const document=await api<DocumentDetail>(`/api/institutional-documents/${item.id}`),response=await fetch(document.fileUrl,{credentials:'same-origin'});if(!response.ok)throw new Error('No se pudo abrir el PDF.');return {document,bytes:await buildReceiptCopy(new Uint8Array(await response.arrayBuffer()),document,await realLogoData(),window.location.origin)}}
 async function download(item:Request,print=false){try{const {document,bytes}=await pdf(item);if(print){const url=URL.createObjectURL(new Blob([bytes.slice().buffer],{type:'application/pdf'}));const popup=window.open(url,'_blank','noopener,noreferrer');if(popup)popup.addEventListener('load',()=>popup.print(),{once:true});window.setTimeout(()=>URL.revokeObjectURL(url),60000)}else downloadDocument(bytes,document.originalFileName)}catch(reason){setError((reason as Error).message)}}
 async function archive(item:Request){setBusy(true);try{await api(`/api/administrative-files/${item.id}/archive`,{method:'POST'});setError('');window.dispatchEvent(new Event('support-live-refresh'))}catch(reason){setError((reason as Error).message)}finally{setBusy(false)}}
 function startDelivery(item:Request){setDelivery(item);setSealQr('');setDeliveryError('');setReceivedBy(item.administrativeRequest?.targetName||'');}
 const pickupCode=administrativePickupCode(sealQr,delivery?.administrativeRequest?.number);
 const ready=receivedBy.trim().length>=3;
 const deliver=useCallback(async()=>{
  if(!delivery||!ready||!pickupCode||deliveryInFlight.current)return;
  deliveryInFlight.current=true;setBusy(true);setDeliveryError('');
  try{
   const result=await api<{ok:boolean}>(`/api/administrative-assets/requests/${delivery.id}/deliver`,{method:'POST',...json({receivedBy:receivedBy.trim(),sealQr:pickupCode})});
   if(result.ok!==true)throw new Error('El servidor no confirmó la entrega. Actualiza la solicitud antes de volver a intentar.');
   setDelivery(null);await load();window.dispatchEvent(new Event('support-live-refresh'));
   try{setDetail(await api<DocumentDetail>(`/api/institutional-documents/${delivery.id}`))}catch{setError('La entrega fue registrada. Abre el formulario para ver sus sellos actualizados.');}
  }catch(reason){
   const message=(reason as Error).message;
   setDeliveryError(message.startsWith('Selecciona exactamente ')
    ?'El servidor todavía pide seleccionar un activo. Actualiza la API y vuelve a escanear.'
    :message);
  }finally{deliveryInFlight.current=false;setBusy(false)}
 },[delivery,load,pickupCode,ready,receivedBy]);
 useEffect(()=>{
  if(!delivery||!pickupCode||!ready)return;
  const timer=window.setTimeout(()=>void deliver(),300);
  return ()=>window.clearTimeout(timer);
 },[deliver,delivery,pickupCode,ready,sealQr]);
 return <section className={`warehouse-pdf-management administrative-requests${gasolineOnly?" gasoline-register":""}${effectiveIncidentOnly?" incident-reports-view":""}${supervisorIncidentView?" supervisor-incident-view":""}${manager?" administrative-global-view":""}`} aria-label={effectiveIncidentOnly?'Informes de incidentes':'Solicitudes administrativas'} aria-busy={loading||refreshing}>
  {detail&&<div className="ar-detail-host" role="region" aria-label="Expediente del formulario" ref={focusAdministrativeDetail} tabIndex={-1}>
   <p className="ar-breadcrumb">{effectiveIncidentOnly?'Informes de incidentes':'Formularios administrativos'} <span aria-hidden="true">/</span> Expediente</p>
   <InstitutionalDocumentDetail item={detail} incidentOperatorAccess={incidentAccount} onBack={()=>setDetail(null)} onChanged={refreshDetail}/>
  </div>}
  <div className="ar-board-view" hidden={!!detail}>
   {error&&<p className="mw-error" role="alert">{error}</p>}
   {ownerLookup?<><div className="ar-board ar-contract-heading"><header className="ar-hero">
    <h2>Consulta de solicitudes de contratos</h2>
    <p>Consulta en qué etapa está una solicitud de contrato.</p>
   </header></div>
    <AgencyOwnerLookup items={items} loading={loading} refreshing={refreshing} onOpen={open} onRefresh={()=>void load()}/></>:<>
   {isAdministrativeProfile(session)&&!loading&&<AdministrativeFormAlerts items={items} onOpen={open}/>}
   <AdministrativeRequestsBoard key={cacheKey} items={items} loading={loading} refreshing={refreshing} showChecks={showBenefits}
    gasolineOnly={gasolineOnly} incidentOnly={effectiveIncidentOnly} department={departmentName}
    title={effectiveIncidentOnly?'Informes de incidentes':gasolineOnly?'Gasolina · gasto diario':scopeDepartment==='SUPERVISION'?'Contratos y renovaciones':'Formularios administrativos'}
    createLabel={effectiveIncidentOnly?'Nuevo informe':gasolineOnly?'Registrar gasolina':scopeDepartment==='SUPERVISION'?'Nueva solicitud de contrato':'Nueva solicitud'}
    onCreate={()=>{setEditingForm(null);setComposer(true)}} onRefresh={()=>void load()} onOpen={open} onEdit={editForm}
    canEdit={row=>!!row.canEditAdministrativeForm&&isAdministrativeFormKind(administrativeDocumentKind(row))}
    onArchive={manager?archive:undefined} busy={busy} onDeliver={startDelivery}
    canDeliver={row=>row.isRecipient===true&&row.recipientDepartment==='Administración'&&!isGasolineRecord(row)&&!isLaborBenefits(row)&&row.administrativeRequest?.formType!=='INCIDENT_REPORT'&&session.permissions.canManageAdministrativeAssets===true&&(session.role==='Administrator'||session.role==='Administrative')&&row.status==='approved'&&!row.administrativeDelivery}
    onPdf={download}/>
   {composer&&<AdministrativeRequestComposer session={session} department={editingForm?.department||departmentName||'Administración'} editing={editingForm||undefined} initialKind={editingForm?administrativeDocumentKind(editingForm) as AdministrativeFormKind:effectiveIncidentOnly?'incident_report':undefined} initialDraft={editingForm?administrativeDraftFromDocument(editingForm):undefined} supervisorOnly={scopeDepartment==='SUPERVISION'} onClose={()=>setComposer(false)} onSaved={async()=>{setComposer(false);await load()}}/>}
   {delivery&&<div className="adw-dialog-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget&&!busy)setDelivery(null)}}><section className="adw-dialog admin-delivery" role="dialog" aria-modal="true" aria-label="Registrar entrega">
    <header><h3>Entregar solicitud por QR</h3><button disabled={busy} onClick={()=>setDelivery(null)} aria-label="Cerrar"><X/></button></header>
    <form onSubmit={event=>event.preventDefault()}><p>El comprobante incluye los sellos de entregado y recibido.</p>
    <label>Nombre de quien recibe<input autoFocus={(delivery.administrativeRequest?.targetName||'').trim().length<3} required minLength={3} readOnly={busy} value={receivedBy} maxLength={160} onChange={event=>setReceivedBy(event.target.value)} onKeyDown={event=>{if(event.key==="Enter"){event.preventDefault();scanner.current?.focus()}}}/></label>
    <label>Escanear QR del formulario o del sello AUTORIZADO A RETIRAR<input ref={scanner} autoFocus={(delivery.administrativeRequest?.targetName||'').trim().length>=3} required readOnly={busy} spellCheck={false} autoComplete="off" data-administrative-scanner="true" maxLength={2048} value={sealQr} onFocus={event=>event.currentTarget.select()} onChange={event=>{setSealQr(event.target.value);setDeliveryError("")}} placeholder="Escanea el QR de esta solicitud"/></label><p>Con el nombre de quien recibe, escanea el QR de esta solicitud. El retiro se confirma automáticamente.</p>{deliveryError&&<p className="mw-error" role="alert">{deliveryError}</p>}<footer>
     {busy&&<span role="status">Registrando entrega…</span>}
     {deliveryError&&<button type="button" disabled={busy} onClick={()=>{setSealQr('');setDeliveryError('');scanner.current?.focus()}}>Volver a escanear</button>}
     <button type="button" disabled={busy} onClick={()=>setDelivery(null)}>Cancelar</button>
    </footer></form></section></div>}
   </>}
  </div>
 </section>;
}

export function AdministrativeInventory({initialKind='FLOTA'}:{initialKind?:'FLOTA'|'MODEM'}){
 const[assets,setAssets]=useState<Asset[]>([]),[kind,setKind]=useState<'FLOTA'|'MODEM'>(initialKind),[query,setQuery]=useState(''),[editing,setEditing]=useState<Asset|null>(null),[open,setOpen]=useState(false),[draft,setDraft]=useState<Omit<Asset,'id'>>({kind:initialKind,label:'',identifier:'',status:'DISPONIBLE',holderType:undefined,holderName:'',agencyCode:'',notes:''}),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{try{setAssets(await api<Asset[]>('/api/administrative-assets'));setError('')}catch(reason){setError((reason as Error).message)}},[]);useEffect(()=>{void load()},[load]);
 const filtered=assets.filter(asset=>asset.kind===kind&&`${asset.label} ${asset.identifier} ${asset.holderName||''} ${asset.agencyCode||''}`.toLocaleLowerCase('es').includes(query.toLocaleLowerCase('es')));
 function edit(asset?:Asset){setEditing(asset||null);setDraft(asset?{kind:asset.kind,label:asset.label,identifier:asset.identifier,status:asset.status,holderType:asset.holderType,holderName:asset.holderName||'',agencyCode:asset.agencyCode||'',notes:asset.notes||''}:{kind,label:'',identifier:'',status:'DISPONIBLE',holderType:undefined,holderName:'',agencyCode:'',notes:''});setOpen(true)}
 async function save(){setBusy(true);try{await api(`/api/administrative-assets${editing?`/${editing.id}`:''}`,{method:editing?'PUT':'POST',...json(draft)});setOpen(false);await load()}catch(reason){setError((reason as Error).message)}finally{setBusy(false)}}
 return <section className="admin-inventory"><header><div><small>CONTROL DE ACTIVOS · ADMINISTRACIÓN</small><h3>Inventario de flotas y módems</h3><p>Consulta líneas y seriales, custodia por agencia o empleado y disponibilidad para nuevas entregas.</p></div><button onClick={()=>void load()}><RefreshCw/> Actualizar</button></header><div className="admin-inventory-summary"><span><Truck/><strong>{assets.filter(asset=>asset.kind==='FLOTA').length}</strong><small>Flotas</small></span><span><Wifi/><strong>{assets.filter(asset=>asset.kind==='MODEM').length}</strong><small>Módems</small></span><span><CheckCircle2/><strong>{assets.filter(asset=>asset.status==='DISPONIBLE').length}</strong><small>Disponibles</small></span></div><div className="admin-inventory-toolbar"><div className="admin-inventory-switch"><button className={kind==='FLOTA'?'active':''} onClick={()=>setKind('FLOTA')}><Truck/> Flotas</button><button className={kind==='MODEM'?'active':''} onClick={()=>setKind('MODEM')}><Wifi/> Módems</button></div><label><Search/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Buscar línea, serial o responsable"/></label><button className="primary" onClick={()=>edit()}><Plus/> Registrar {kind==='FLOTA'?'flota':'módem'}</button></div>{error&&<p className="mw-error" role="alert">{error}</p>}<div className="admin-inventory-list">{filtered.map(asset=><article key={asset.id}><span className="admin-asset-icon">{asset.kind==='FLOTA'?<Truck/>:<Wifi/>}</span><div><strong>{asset.label}</strong><small>{asset.identifier} · {asset.holderName?`${asset.holderType==='AGENCIA'?'Agencia':'Empleado'}: ${asset.holderName}`:'Sin asignar'}{asset.agencyCode?` · ${asset.agencyCode}`:''}</small>{asset.notes&&<p>{asset.notes}</p>}</div><b className={`status ${asset.status.toLowerCase()}`}>{asset.status}</b><button onClick={()=>edit(asset)}>Editar</button></article>)}{!filtered.length&&<div className="mc-empty"><Inbox/><h4>Sin activos registrados</h4><p>Agrega el primer {kind==='FLOTA'?'teléfono':'módem'} a este inventario.</p></div>}</div>{open&&<div className="adw-dialog-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setOpen(false)}}><section className="adw-dialog admin-asset-form" role="dialog" aria-modal="true" aria-label="Registrar activo"><header><h3>{editing?'Editar activo':'Registrar activo'}</h3><button onClick={()=>setOpen(false)} aria-label="Cerrar"><X/></button></header><div className="admin-form-grid"><label>Tipo<select value={draft.kind} onChange={event=>setDraft({...draft,kind:event.target.value as Asset['kind']})}><option value="FLOTA">Flota / teléfono</option><option value="MODEM">Módem</option></select></label><label>Estado<select value={draft.status} onChange={event=>setDraft({...draft,status:event.target.value as Asset['status']})}><option value="DISPONIBLE">Disponible</option><option value="ASIGNADO">Asignado</option><option value="MANTENIMIENTO">Mantenimiento</option><option value="BAJA">Baja</option></select></label><label>Nombre o modelo<input value={draft.label} maxLength={160} onChange={event=>setDraft({...draft,label:event.target.value})}/></label><label>{draft.kind==='FLOTA'?'Línea / IMEI':'Serial / IMEI'}<input value={draft.identifier} maxLength={100} onChange={event=>setDraft({...draft,identifier:event.target.value})}/></label><label>Custodia<select value={draft.holderType||''} onChange={event=>setDraft({...draft,holderType:(event.target.value||undefined) as Asset['holderType']})}><option value="">Sin asignar</option><option value="AGENCIA">Agencia</option><option value="EMPLEADO">Empleado</option></select></label><label>Agencia o empleado<input value={draft.holderName||''} maxLength={160} onChange={event=>setDraft({...draft,holderName:event.target.value})}/></label><label>Código de agencia<input value={draft.agencyCode||''} maxLength={40} onChange={event=>setDraft({...draft,agencyCode:event.target.value})}/></label></div><label>Notas<textarea value={draft.notes||''} maxLength={2000} onChange={event=>setDraft({...draft,notes:event.target.value})}/></label><footer><button onClick={()=>setOpen(false)}>Cancelar</button><button className="primary" disabled={busy||!draft.label.trim()||!draft.identifier.trim()} onClick={()=>void save()}>Guardar activo</button></footer></section></div>}</section>;
}
