import { apiFetch as fetch } from "@/lib/api-fetch";
import {useEffect,useRef,useState} from 'react';
import {ScanBarcode,X} from 'lucide-react';
import type {DocumentDetail,DocumentItem} from './DocumentSystemModule';
import './warehouseFulfillment.css';

export default function WarehouseRequestPickupButton({item,onCompleted}:{item:DocumentItem;onCompleted:(document:DocumentDetail)=>Promise<void>}){
 const [open,setOpen]=useState(false),[qr,setQr]=useState(''),[name,setName]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [completed,setCompleted]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);
 const scanner=useRef<HTMLInputElement>(null),receiver=useRef<HTMLInputElement>(null),inFlight=useRef(false);
 const retired=completed||Boolean((item as DocumentDetail).warehouseDelivery);
 useEffect(()=>{
  const element=dialog.current;
  if(!open||!element)return;
  element.showModal();
  scanner.current?.focus();
  return ()=>{if(element.open)element.close()};
 },[open]);
 function begin(){
  setError('');
  setQr('');
  setName('');
  setOpen(true);
 }
 async function retire(){
  if(inFlight.current||retired||name.trim().length<3||!qr.trim())return;
  inFlight.current=true;setBusy(true);setError('');
  try{
   const response=await fetch('/api/warehouse/fulfillment/withdraw',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({documentId:item.id,sealQr:qr,receivedBy:name.trim()})});
   const body=await response.json().catch(()=>({}));
   if(!response.ok||body.ok!==true)throw new Error(body.message||body.error||(response.status===403?'La sesión no tiene permiso para registrar retiros.':`El servidor no confirmó el retiro (HTTP ${response.status}). Actualiza la solicitud antes de intentarlo nuevamente.`));
   setCompleted(true);
   setOpen(false);
   window.dispatchEvent(new Event('support-live-refresh'));
   const detailResponse=await fetch(`/api/institutional-documents/${item.id}`,{credentials:'same-origin',cache:'no-store'});
   if(!detailResponse.ok)throw new Error('El retiro fue registrado. Abre el formulario para ver sus sellos actualizados.');
   await onCompleted(await detailResponse.json());
  }catch(reason){setError(reason instanceof Error?reason.message:'No se pudo completar el retiro.')}finally{inFlight.current=false;setBusy(false)}
 }
 return <>
  <button type="button" className="primary warehouse-request-pickup-button" disabled={item.status!=='approved'||retired} title={retired?'El retiro ya se registró; abre el formulario para ver los sellos':item.status==='approved'?'Registrar retiro de esta solicitud con su QR autorizado':'Primero recibe y autoriza esta solicitud'} onClick={()=>void begin()}><ScanBarcode/>{retired?'Equipo retirado':'Retiro de equipo por QR'}</button>
  {!open&&error&&<p className="warehouse-pickup-error" role="alert">{error}</p>}
  {open&&<dialog ref={dialog} className="warehouse-pickup-dialog warehouse-pickup-native" aria-labelledby={`pickup-title-${item.id}`} onCancel={event=>{event.preventDefault();if(!busy)setOpen(false)}}>
   <header><div><small>SOLICITUD AUTORIZADA · ALMACÉN</small><h3 id={`pickup-title-${item.id}`}>Retiro de equipo por QR</h3><p>{item.title}</p></div><button type="button" disabled={busy} aria-label="Cerrar retiro" onClick={()=>setOpen(false)}><X/></button></header>
   <form onSubmit={event=>{event.preventDefault();void retire()}}>
    <label>Escanear QR del formulario o del sello AUTORIZADO<input ref={scanner} autoFocus required data-warehouse-scanner="true" autoComplete="off" maxLength={2048} value={qr} onFocus={event=>event.currentTarget.select()} onChange={event=>{setQr(event.target.value);setError('')}} onKeyDown={event=>{if(event.key==='Enter'&&event.currentTarget.value.trim()){event.preventDefault();receiver.current?.focus()}}} placeholder="Escanea el formulario de esta solicitud y confirma con Enter"/></label>
    <label>Nombre de quien recibe<input ref={receiver} required minLength={3} maxLength={160} value={name} onChange={event=>setName(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!qr.trim()){event.preventDefault();scanner.current?.focus()}}} placeholder="Persona que retira el equipo"/></label>
    <p>Escanea primero el QR principal del formulario o el QR del sello autorizado. Al recibir Enter, el sistema pasará al nombre de quien recibe. El QR debe corresponder a esta tarjeta.</p>
    {error&&<p className="warehouse-pickup-error" role="alert">{error}</p>}
    <footer><button type="button" disabled={busy} onClick={()=>setOpen(false)}>Cancelar</button><button className="primary" disabled={busy||name.trim().length<3||!qr.trim()}>{busy?'Registrando retiro…':'Confirmar retiro y actualizar formulario'}</button></footer>
   </form>
  </dialog>}
 </>;
}
