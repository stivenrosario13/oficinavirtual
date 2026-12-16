import {useEffect,useState} from 'react';
import {apiFetch as fetch} from '@/lib/api-fetch';
import './administrativeIntake.css';

type AdministrativeNotice={id:number;title:string;number?:string;sentUtc:string};

export default function AdministrativeNotices({sessionId}:{sessionId:string}){
 const [notices,setNotices]=useState<AdministrativeNotice[]>([]);
 useEffect(()=>{
  const key=`administrative-notices:${sessionId}`;
  const seen=new Set<number>();
  try{
   const stored:unknown=JSON.parse(sessionStorage.getItem(key)||'[]');
   if(Array.isArray(stored))for(const id of stored)if(Number.isSafeInteger(id))seen.add(id);
  }catch{/* A session can run without browser storage. */}
  const controller=new AbortController();
  let inFlight=false;
  let lastRefresh=Number.NEGATIVE_INFINITY;
  async function refresh(){
   if(inFlight||controller.signal.aborted||document.visibilityState==='hidden'||!navigator.onLine||Date.now()-lastRefresh<15000)return;
   lastRefresh=Date.now();
   inFlight=true;
   try{
    const response=await fetch('/api/institutional-documents/administrative-notices',{cache:'no-store',signal:controller.signal});
    if(!response.ok)return;
    const rows=await response.json() as AdministrativeNotice[];
    if(!Array.isArray(rows)||controller.signal.aborted)return;
    const incoming=rows.filter(row=>Number.isSafeInteger(row.id)&&!seen.has(row.id));
    if(!incoming.length)return;
    for(const row of incoming)seen.add(row.id);
    try{sessionStorage.setItem(key,JSON.stringify([...seen].slice(-100)));}catch{/* Continue in memory. */}
    setNotices(current=>[...incoming,...current].slice(0,3));
   }catch{/* The live refresh retries temporary failures. */}
   finally{inFlight=false;}
  }
  const reconnect=()=>{lastRefresh=Number.NEGATIVE_INFINITY;void refresh()};
  const interval=window.setInterval(refresh,30000);
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('online',reconnect);
  window.addEventListener('support-live-refresh',refresh);
  void refresh();
  return ()=>{
   controller.abort();window.clearInterval(interval);
   document.removeEventListener('visibilitychange',refresh);window.removeEventListener('online',reconnect);
   window.removeEventListener('support-live-refresh',refresh);
  };
 },[sessionId]);
 return notices.length?<aside className="administrative-notice-stack" aria-live="polite" aria-label="Nuevos formularios administrativos">
  {notices.map(notice=><article key={notice.id}>
   <div><strong>Nuevo formulario administrativo</strong><p>{notice.title}</p>{notice.number&&<small>{notice.number}</small>}</div>
   <button type="button" aria-label="Cerrar aviso" onClick={()=>setNotices(current=>current.filter(row=>row.id!==notice.id))}>×</button>
  </article>)}
 </aside>:null;
}
