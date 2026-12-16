import {apiFetch} from './api-fetch';

export const passwordChangeEvent = 'account-password-change';

/** Revoke the UI only on an authoritative session response, never on a network error. */
export function startSessionValidation(onRevoked: () => void, presenceAllowed: boolean) {
  let active = true, checking = false, changingPassword = false, generation = 0;
  let lastInteraction=Date.now(),presencePending=false;
  let lastPulse = Number.NEGATIVE_INFINITY;
  const controller = new AbortController();
  const check = async () => {
    if (checking || changingPassword || document.hidden || !navigator.onLine) return;
    checking = true;
    const current = generation;
    try {
      const response = await apiFetch('/api/admin/session', {cache:'no-store',signal:controller.signal});
      const revoked = response.status === 401 || response.ok && (await response.json()).authenticated === false;
      if (active && current === generation && revoked) onRevoked();
    } catch { /* Keep the current session during network/server outages. */ }
    finally { checking = false; }
  };
  const passwordChange = (event: Event) => { changingPassword = Boolean((event as CustomEvent<boolean>).detail); generation++; };
  const refresh = () => void check();
  const markInteraction=()=>{lastInteraction=Date.now()};
  const pulse=async()=>{
    if(!active||!presenceAllowed||changingPassword||presencePending||!navigator.onLine||Date.now()-lastPulse<5000)return;
    lastPulse=Date.now();
    presencePending=true;
    const isActive=!document.hidden&&Date.now()-lastInteraction<60000;
    try{
      const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(9000)]);
      const response=await apiFetch(`/api/admin/presence?active=${isActive}`,{method:'POST',cache:'no-store',signal});
      if(response.status===401||response.status===403)presenceAllowed=false;
    }catch{/* El siguiente pulso restablece la presencia. */}finally{presencePending=false}
  };
  const visibilityRefresh=()=>{refresh();void pulse()};
  const reconnect=()=>{lastPulse=Number.NEGATIVE_INFINITY;visibilityRefresh()};
  const timer = window.setInterval(refresh,15000);
  const presenceTimer=window.setInterval(()=>void pulse(),20000);
  for(const event of ['pointerdown','keydown','touchstart','scroll'] as const)window.addEventListener(event,markInteraction,{passive:true});
  window.addEventListener('focus',visibilityRefresh);
  window.addEventListener('online',reconnect);
  document.addEventListener('visibilitychange',visibilityRefresh);
  window.addEventListener(passwordChangeEvent,passwordChange);
  void pulse();
  return () => {
    active=false;controller.abort();window.clearInterval(timer);window.clearInterval(presenceTimer);
    for(const event of ['pointerdown','keydown','touchstart','scroll'] as const)window.removeEventListener(event,markInteraction);
    window.removeEventListener('focus',visibilityRefresh);window.removeEventListener('online',reconnect);document.removeEventListener('visibilitychange',visibilityRefresh);
    window.removeEventListener(passwordChangeEvent,passwordChange);
  };
}
