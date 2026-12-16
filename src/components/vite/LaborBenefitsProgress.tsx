import {useEffect,useRef,useState} from 'react';
import {submitDocumentAction} from '@/lib/document-action';
import {benefitsRecipientNoteLabel,benefitsStatusLabel,isLaborBenefits,type BenefitsAction,type BenefitsDocument} from '@/lib/labor-benefits-workflow';
import type {DocumentDetail} from './DocumentSystemModule';

function BenefitsQrCamera({onRead,onClose}:{onRead:(code:string)=>boolean;onClose:()=>void}){
 const video=useRef<HTMLVideoElement>(null);
 const callback=useRef(onRead);
 const [error,setError]=useState('');
 callback.current=onRead;
 useEffect(()=>{
  let closed=false,frame=0,stream:MediaStream|undefined;
  void (async()=>{
   if(!navigator.mediaDevices?.getUserMedia)throw new Error('Este navegador no ofrece acceso a la cámara.');
   const element=video.current;
   if(!element)return;
   const reader=(await import('jsqr')).default;
   if(closed)return;
   stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'}}});
   if(closed){stream.getTracks().forEach(track=>track.stop());return;}
   element.srcObject=stream;
   await element.play();
   const canvas=window.document.createElement('canvas'),context=canvas.getContext('2d',{willReadFrequently:true});
   if(!context)throw new Error('No se pudo leer la imagen de la cámara.');
   let nextScan=0;
   const scan=(now:number)=>{
    if(closed)return;
    if(now>=nextScan&&element.videoWidth&&element.readyState>=2){
     nextScan=now+150;
     canvas.width=Math.min(element.videoWidth,1280);
     canvas.height=Math.round(canvas.width*element.videoHeight/element.videoWidth);
     context.drawImage(element,0,0,canvas.width,canvas.height);
     const image=context.getImageData(0,0,canvas.width,canvas.height);
     const qr=reader(image.data,image.width,image.height)?.data;
     if(qr&&callback.current(qr))return;
    }
    frame=requestAnimationFrame(scan);
   };
   frame=requestAnimationFrame(scan);
  })().catch(reason=>{
   stream?.getTracks().forEach(track=>track.stop());
   if(!closed)setError(reason.name==='NotAllowedError'?'Permite el acceso a la cámara para escanear el QR.':reason.message||'No se pudo abrir la cámara.');
  });
  return()=>{closed=true;cancelAnimationFrame(frame);stream?.getTracks().forEach(track=>track.stop());};
 },[]);
 return <div><video ref={video} autoPlay muted playsInline aria-label="Cámara para el QR de Caja" style={{width:'100%',maxWidth:360,display:'block'}}/>{error&&<p role="alert">{error}</p>}<button type="button" onClick={onClose}>Cerrar cámara</button></div>;
}

export default function LaborBenefitsProgress({item,onChanged}:{item:unknown;onChanged:(updated?:DocumentDetail)=>Promise<void>}){
 const [choice,setChoice]=useState<BenefitsAction|null>(null),[note,setNote]=useState(''),[sealQr,setSealQr]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [camera,setCamera]=useState(false);
 const [recipient,setRecipient]=useState('');
 const saving=useRef(false);
 const scanner=useRef<HTMLInputElement>(null);
 const recipientInput=useRef<HTMLInputElement>(null);
 const autoConfirm=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const receiveScan=useRef<(code:string)=>boolean>(()=>false);
 const [registeredFor,setRegisteredFor]=useState<number|null>(null);
 const document=item as BenefitsDocument;
 const scanning=isLaborBenefits(item)&&choice?.action==='benefits-receive'&&document.status==='pending_cashier';
 const receiver=recipient.trim().replace(/\s+/g,' ');
 const recipientReady=receiver.length>=3&&/\p{L}/u.test(receiver)&&!/REAL[-']CHEQUES/i.test(receiver);
 const scannerReady=scanning&&recipientReady;
 const expectedQr=scanning&&document.administrativeRequest?.number?`REAL-CHEQUES|${document.id}|${document.administrativeRequest.number}`:'';
 useEffect(()=>{
  if(!scannerReady)return;
  let buffer='',lastKey=0,complete:ReturnType<typeof setTimeout>|undefined;
  const finish=()=>{
   const start=Math.max(buffer.toUpperCase().lastIndexOf('REAL-CHEQUES'),buffer.toUpperCase().lastIndexOf("REAL'CHEQUES"));
   const code=start===-1?'':buffer.slice(start);
   buffer='';
   return !!code&&receiveScan.current(code);
  };
  const capture=(event:KeyboardEvent)=>{
   if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||event.repeat)return;
   const target=event.target;
   if(target instanceof HTMLElement&&(target.isContentEditable||target.closest('input,textarea,select,[role="textbox"]')))return;
   if(event.key==='Enter'||event.key==='Tab'){
    clearTimeout(complete);
    if(finish())event.preventDefault();
    return;
   }
   if(event.key.length!==1)return;
   const now=performance.now();
   if(now-lastKey>250)buffer='';
   lastKey=now;
   buffer=(buffer+event.key).slice(-512);
   clearTimeout(complete);
   complete=setTimeout(finish,150);
  };
  window.addEventListener('keydown',capture);
  return()=>{window.removeEventListener('keydown',capture);clearTimeout(complete);clearTimeout(autoConfirm.current);};
 },[scannerReady,expectedQr]);
 useEffect(()=>{
  if(choice?.action==='benefits-receive'&&(document?.status==='cashier_received'||document?.status==='paid')){
   setChoice(null);setCamera(false);setError('');
  }
 },[choice,document?.status]);
 if(!isLaborBenefits(item))return null;
 function matchQr(raw:string){
  const qr=raw.trim();
  if(!expectedQr)return '';
  if(qr.toUpperCase()===expectedQr.toUpperCase())return expectedQr;
  // Some USB scanners send US keystrokes that a Spanish keyboard maps to apostrophes and Ç.
  const adapted=/^REAL'CHEQUES[Çç]/i.test(qr)?qr.replaceAll("'",'-').replace(/[Çç]/g,'|'):qr;
  const parts=adapted.match(/^REAL-CHEQUES\s*([^\p{L}\p{N}\s])\s*(\d+)\s*\1\s*(.+)$/iu);
  if(!parts)return '';
  const canonical=`REAL-CHEQUES|${parts[2]}|${parts[3].trim()}`;
  return canonical.toUpperCase()===expectedQr.toUpperCase()?expectedQr:'';
 }
 function receiveCode(raw:string){
  const qr=matchQr(raw);
  if(!qr||!choice||!scannerReady||saving.current||registeredFor===document.id)return false;
  setSealQr(qr);
  setError('');
  clearTimeout(autoConfirm.current);
  autoConfirm.current=setTimeout(()=>void perform(choice,qr),150);
  return true;
 }
 receiveScan.current=receiveCode;
 async function perform(action:BenefitsAction,rawQr=sealQr){
  clearTimeout(autoConfirm.current);
  if(saving.current||action.action==='benefits-receive'&&registeredFor===document.id)return;
  const scan=action.action==='benefits-receive'&&document.status==='pending_cashier';
  if((action.requiresNote||scan)&&!choice){setChoice(action);setNote('');setSealQr('');setRecipient('');setError('');return;}
  if(scan&&!recipientReady){recipientInput.current?.focus();return;}
  const qr=matchQr(rawQr);
  if(scan&&!rawQr.trim())return;
  if(scan&&!qr){
   setError('Escanea el QR del sello verde AUTORIZADO de este mismo expediente. El QR de la cabecera identifica el formulario.');
   scanner.current?.focus();
   scanner.current?.select();
   return;
  }
  saving.current=true;setBusy(true);setError('');
  try{
   const updated=await submitDocumentAction<DocumentDetail>(document.id,action.action,{note:scan?benefitsRecipientNoteLabel+receiver:note.trim(),sealQr:scan?qr:undefined});
   if(scan)setRegisteredFor(document.id);
   try{
    await onChanged(updated);
    setChoice(null);setNote('');setSealQr('');setRecipient('');setCamera(false);
   }catch(reason){
    if(!scan)throw reason;
    setError('El retiro ya quedó registrado. Vuelve a abrir el expediente para ver la copia sellada.');
   }
   window.dispatchEvent(new Event('support-live-refresh'));
  }
  catch(reason){
   if(scan){
    if((reason as Error & {status?:number}).status===409){
     await onChanged().catch(()=>undefined);
    }
   }
   setError((reason as Error).message);
  }finally{saving.current=false;setBusy(false)}
 }
 return <section className="id-decision labor-benefits-progress" aria-label="Flujo de prestaciones y cheques">
  <small>EXPEDIENTE ÚNICO · PRESTACIONES EN CHEQUE</small><h3>{benefitsStatusLabel(document)}</h3>
  <p>Solicita: {document.department}. Recorrido: Contabilidad → Administrativo → Caja.</p>
  <p>Departamento actual: <strong>{document.benefitsWorkflow?.currentDepartment||document.recipientDepartment}</strong></p>
  {document.benefitsWorkflow?.actions.map(action=><button type="button" key={action.action} className="primary" disabled={busy||!!choice||action.action==='benefits-receive'&&registeredFor===document.id} onClick={()=>void perform(action)}>{document.status==='pending_cashier'&&action.action==='benefits-receive'?'Retiro de cheques por QR':action.label}</button>)}
  {choice&&<form className="labor-benefits-action-form" onSubmit={event=>{event.preventDefault();void perform(choice)}}>
   <h4>{scanning?'Retiro de cheques por QR':choice.label}</h4>
   {scanning&&<label>Nombre de quien recibe el cheque<input ref={recipientInput} autoFocus autoComplete="off" maxLength={160} required readOnly={busy||registeredFor===document.id} value={recipient} onChange={event=>{
    clearTimeout(autoConfirm.current);
    setCamera(false);setSealQr('');
    const raw=event.target.value;
    const barcodeIndex=raw.search(/REAL[-']CHEQUES/i);
    setRecipient(barcodeIndex===-1?raw:raw.slice(0,barcodeIndex).trimEnd());
    setError(barcodeIndex===-1?'':'Pasa al campo del QR antes de escanear el sello.');
   }} onKeyDown={event=>{
    if(event.key!=='Enter')return;
    event.preventDefault();
    if(recipientReady)scanner.current?.focus();
    else setError('Escribe el nombre de quien recibe el cheque.');
   }}/></label>}
   {scanning?<label>QR del sello verde AUTORIZADO<input ref={scanner} autoComplete="off" spellCheck={false} maxLength={512} required disabled={!scannerReady} readOnly={busy||registeredFor===document.id} value={sealQr} onChange={event=>{
    clearTimeout(autoConfirm.current);
    const raw=event.target.value;
    setSealQr(raw);setError('');
    const qr=matchQr(raw);
    if(qr)autoConfirm.current=setTimeout(()=>void perform(choice,qr),150);
   }} onKeyDown={event=>{
    if(event.key!=='Enter')return;
    event.preventDefault();
    if(event.currentTarget.value.trim())void perform(choice,event.currentTarget.value);
   }}/></label>:<label>{choice.action==='benefits-paid'?'Referencia del pago y comprobante':choice.action==='benefits-ready'?'Números de cheques y detalle de preparación':choice.action==='benefits-send-cashier'?'Cheques entregados y responsable de la entrega':'Motivo y detalle'}<textarea maxLength={2000} value={note} onChange={event=>setNote(event.target.value)}/></label>}
   {scanning&&<p>Escribe el nombre y pulsa Enter o Tab para pasar al QR. Escanea el sello verde para registrar el retiro automáticamente.</p>}
   {scanning&&busy&&<p role="status">QR leído. Registrando retiro…</p>}
   {scannerReady&&camera&&<BenefitsQrCamera onRead={raw=>{if(!receiveCode(raw))return false;setCamera(false);return true;}} onClose={()=>{setCamera(false);scanner.current?.focus();}}/>}
   <div className="labor-benefits-form-actions">{!scanning&&<button type="submit" className="primary" disabled={busy||note.trim().length<5}>{busy?'Registrando…':'Confirmar'}</button>}{scanning&&!camera&&registeredFor!==document.id&&<button type="button" disabled={!scannerReady||busy} onClick={()=>setCamera(true)}>Usar cámara</button>}<button type="button" disabled={busy} onClick={()=>{clearTimeout(autoConfirm.current);setCamera(false);setChoice(null);setNote('');setSealQr('');setError('')}}>{registeredFor===document.id?'Cerrar':'Cancelar'}</button></div>
  </form>}
  {error&&<p role="alert">{error}</p>}
  {!!document.history?.length&&<details><summary>Historial del expediente</summary><ol>{document.history.map((entry,index)=><li key={`${entry.at}-${index}`}><strong>{entry.note||entry.action}</strong><p>{entry.actor} · {new Date(entry.at).toLocaleString('es-DO')}</p></li>)}</ol></details>}
 </section>;
}
