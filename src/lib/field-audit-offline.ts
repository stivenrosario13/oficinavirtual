import type { PortalSession } from './session';
import type { LicenseStatus } from './license-status';

export const fieldAuditPath = '/auditoria-sin-conexion/';
export const standaloneFieldAudit = typeof location !== 'undefined' && location.pathname === fieldAuditPath;
export const fieldAuditScope = standaloneFieldAudit ? fieldAuditPath : '/';

type StoredAudit = {
  id: string;
  owner: string;
  agency: string;
  payload: object;
  photos: {key:string;file:File;capturedAt:string;geo?:{latitude:number;longitude:number;accuracy:number}}[];
  error?: string;
};

declare global {
  interface Window {
    fieldAuditStorage?: {
      get<T>(key: string): Promise<T | undefined>;
      put(key: string, value: unknown): Promise<void>;
      addLocal(key: string, value: unknown): Promise<void>;
      listLocal<T>(prefix: string): Promise<T[]>;
      remove(key: string): Promise<void>;
      list(owner:string): Promise<StoredAudit[]>;
      retry(id:string, owner:string): Promise<void>;
      enqueue(job: StoredAudit, draftKey: string): Promise<void>;
    };
  }
  interface ServiceWorkerRegistration {
    sync?: {register(tag:string):Promise<void>};
  }
}

export function technicianAudit(session?: PortalSession | null) {
  if (!session?.permissions.canAudit || session.permissions.canManageDepartment || session.mustChangePassword) return false;
  return session.role === 'Technology' && (session.supportTeam === 'TECHNICIANS' ||
    (!session.supportTeam || session.supportTeam === 'TECHNICAL_FAILURE') && !session.permissions.canAssignTickets) ||
    session.role === 'GeneralServices' && !session.permissions.canAssignTickets;
}

export function canUseOfflineFieldAudit(session?: PortalSession | null) {
  return technicianAudit(session) || (session?.role === 'GroupAdministrator' &&
    session.permissions.canAudit === true && !session.mustChangePassword);
}

export function fieldAuditStorage() {
  if (!window.fieldAuditStorage) throw new Error('El almacenamiento sin conexión no está disponible en este navegador.');
  return window.fieldAuditStorage;
}

export async function rememberAuditSession(session: PortalSession, license: LicenseStatus) {
  const snapshot = { ...session, persistentSessionToken: undefined, avatarUrl: null };
  const expiry = license.expiresAt ? Date.parse(license.expiresAt) : Infinity;
  const expires = Math.min(Date.now() + 7 * 86400000, Number.isNaN(expiry) ? Date.now() : expiry);
  await fieldAuditStorage().put('active-owner', session.id);
  await fieldAuditStorage().put('offline-session', { session: snapshot, license, expires });
}

export async function offlineAuditSession() {
  const saved = await fieldAuditStorage().get<{session:PortalSession;license:LicenseStatus;expires:number}>('offline-session');
  if (!saved?.license?.allowed || saved.expires < Date.now() || !canUseOfflineFieldAudit(saved.session)) return undefined;
  if (await fieldAuditStorage().get('active-owner') !== saved.session.id) return undefined;
  return saved;
}

export async function clearAuditSession() {
  await fieldAuditStorage().remove('active-owner');
  await fieldAuditStorage().remove('offline-session');
}

export async function syncFieldAudits() {
  if (!('serviceWorker' in navigator)) return;
  const registered = await navigator.serviceWorker.getRegistration(fieldAuditScope);
  if (!registered?.active) return;
  void registered.sync?.register('field-audits').catch(() => undefined);
  if (navigator.onLine) registered.active.postMessage({ type:'SYNC_FIELD_AUDITS' });
}

export async function cacheOfflineWorkspace(scope: string, loadWorkspace: () => Promise<unknown>, confirmCache = false) {
  if (!('serviceWorker' in navigator)) throw new Error('Este navegador no puede preparar el modo sin conexión.');
  const registration = await navigator.serviceWorker.register(`${scope}sw.js`, { updateViaCache: 'none' });
  await loadWorkspace();
  const worker = registration.installing ?? registration.waiting ?? registration.active;
  if (worker && worker.state !== 'activated') {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => finish(new Error('El modo sin conexión todavía se está preparando.')), 15000);
      function finish(error?: Error) {
        window.clearTimeout(timer);
        worker!.removeEventListener('statechange', ready);
        if (error) reject(error);
        else resolve();
      }
      function ready() {
        if (worker!.state === 'activated') finish();
        if (worker!.state === 'redundant') finish(new Error('No se pudo preparar el modo sin conexión.'));
      }
      worker.addEventListener('statechange', ready);
      ready();
    });
  }
  const urls = performance.getEntriesByType('resource').map(entry => entry.name);
  if (confirmCache) {
    const activeWorker = registration.active;
    if (!activeWorker) throw new Error('El modo sin conexión todavía se está preparando.');
    await new Promise<void>((resolve, reject) => {
      const channel = new MessageChannel();
      const timer = window.setTimeout(() => finish(false), 20000);
      function finish(ready: boolean) {
        window.clearTimeout(timer);
        channel.port1.close();
        if (ready) resolve();
        else reject(new Error('No se pudieron guardar los archivos necesarios para abrir la sección sin conexión.'));
      }
      channel.port1.onmessage = event => finish(event.data?.ready === true);
      activeWorker.postMessage({ type: 'PREPARE_FIELD_AUDIT', urls }, [channel.port2]);
    });
    return;
  }
  registration.active?.postMessage({ type:'PREPARE_FIELD_AUDIT', urls });
}

export async function prepareOfflineFieldAudit(loadForm: () => Promise<unknown>) {
  await cacheOfflineWorkspace(fieldAuditScope, loadForm);
  await syncFieldAudits();
}
