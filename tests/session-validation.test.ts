import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {passwordChangeEvent, startSessionValidation} from '../src/lib/session-validation';
let stop: (() => void) | undefined;
let windowEvents: EventTarget, documentEvents: EventTarget;
beforeEach(() => {
  vi.useFakeTimers(); windowEvents = new EventTarget(); documentEvents = new EventTarget();
  vi.stubGlobal('window', Object.assign(windowEvents, {setInterval,clearInterval}));
  vi.stubGlobal('document', Object.assign(documentEvents, {hidden:false}));
  vi.stubGlobal('navigator', {onLine:true});
});
afterEach(() => {stop?.();vi.useRealTimers();vi.unstubAllGlobals();});
it('checks periodically and closes revoked sessions even with a non-JSON 401', async () => {
  vi.stubGlobal('fetch', vi.fn(async()=>new Response('Unauthorized',{status:401})));
  const revoked=vi.fn(); stop=startSessionValidation(revoked,false);
  await vi.advanceTimersByTimeAsync(15000); expect(revoked).toHaveBeenCalledTimes(1);
});
it('does not log out on server/network errors or check hidden/offline tabs', async () => {
  const fetch=vi.fn(async()=>new Response('Unavailable',{status:503}));vi.stubGlobal('fetch',fetch);
  const revoked=vi.fn(); stop=startSessionValidation(revoked,false);
  await vi.advanceTimersByTimeAsync(16000); expect(revoked).not.toHaveBeenCalled();
  expect(fetch).toHaveBeenCalledTimes(2); // One bounded retry for the transient 503.
  Object.assign(document,{hidden:true}); await vi.advanceTimersByTimeAsync(15000);expect(fetch).toHaveBeenCalledTimes(2);
  Object.assign(document,{hidden:false});Object.assign(navigator,{onLine:false});await vi.advanceTimersByTimeAsync(15000);expect(fetch).toHaveBeenCalledTimes(2);
});
it('ignores an old validation response during a password change and checks again on focus', async () => {
  let finish!: (value: Response) => void;
  vi.stubGlobal('fetch',vi.fn(()=>new Promise<Response>(resolve=>{finish=resolve})));
  const revoked=vi.fn();stop=startSessionValidation(revoked,false);
  await vi.advanceTimersByTimeAsync(15000);
  windowEvents.dispatchEvent(Object.assign(new Event(passwordChangeEvent),{detail:true}));
  finish(new Response('{}',{status:401}));await vi.advanceTimersByTimeAsync(1);expect(revoked).not.toHaveBeenCalled();
  windowEvents.dispatchEvent(Object.assign(new Event(passwordChangeEvent),{detail:false}));
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({authenticated:false})));
  windowEvents.dispatchEvent(new Event('focus'));await vi.advanceTimersByTimeAsync(1);expect(revoked).toHaveBeenCalledTimes(1);
});
it('stops a denied presence pulse while keeping session checks active', async () => {
  const fetch=vi.fn(async (url:string)=>url.includes('/presence')
    ? Response.json({error:'Forbidden'},{status:403})
    : Response.json({authenticated:true}));
  vi.stubGlobal('fetch',fetch);
  const revoked=vi.fn();stop=startSessionValidation(revoked,true);
  await vi.advanceTimersByTimeAsync(60000);
  expect(fetch.mock.calls.filter(([url])=>url.includes('/presence'))).toHaveLength(1);
  expect(fetch.mock.calls.filter(([url])=>url==='/api/admin/session')).toHaveLength(4);
  expect(revoked).not.toHaveBeenCalled();
});
it('coalesces presence triggers and sends a fresh heartbeat after reconnecting', async () => {
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ authenticated: true }));
  vi.stubGlobal('fetch', fetch);
  stop = startSessionValidation(vi.fn(), true);
  windowEvents.dispatchEvent(new Event('focus'));
  documentEvents.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(1);
  const pulses = () => fetch.mock.calls.filter(([url]) => url.includes('/presence'));
  expect(pulses()).toHaveLength(1);
  expect(pulses()[0]?.[1]?.keepalive).toBeUndefined();
  windowEvents.dispatchEvent(new Event('online'));
  await vi.advanceTimersByTimeAsync(1);
  expect(pulses()).toHaveLength(2);
});
