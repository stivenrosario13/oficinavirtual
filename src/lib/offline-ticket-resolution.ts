import type { PortalSession } from './session';
import type { LicenseStatus } from './license-status';
import { cacheOfflineWorkspace, fieldAuditStorage } from './field-audit-offline';
import { ticketAssignedToSession } from './supervisor-support';

export const ticketOfflinePath = '/tickets-sin-conexion/';
export const standaloneTicketWorkspace = typeof location !== 'undefined' && location.pathname === ticketOfflinePath;

export type OfflineTicket = {
  id: string;
  ticketNumber: number;
  codigo: string;
  terminal: string;
  subject: string;
  description: string;
};

type AssignedTicket = OfflineTicket & {
  status: string;
  assignedTechnicianId?: string | null;
  isAssignedToCurrentUser?: boolean;
};

export type TicketResolutionJob = {
  id: string;
  ticketId: string;
  ticketNumber: number;
  owner: string;
  status: 'RESOLVED' | 'CLOSED';
  resolution: string;
  replacementSerial: string;
  removedSerial: string;
  evidence: File[];
  error?: string;
};

const sessionKey = 'ticket-offline-session';
const activeKey = 'ticket-active-owner';
const ticketsKey = (owner: string) => `ticket-list:${owner}`;
const jobPrefix = (owner: string) => `ticket-job:${owner}:`;

export function canResolveTicketsOffline(session?: PortalSession | null) {
  if (!session?.permissions.canResolveTickets || session.mustChangePassword || session.permissions.canManageDepartment ||
    session.permissions['profile:WAREHOUSE_REQUESTER'] || session.supportTeam === 'WAREHOUSE') return false;
  if (session.permissions['profile:TECHNICIAN'] && ['Technology', 'GeneralServices', 'HumanResources', 'Department'].includes(session.role)) return true;
  return session.role === 'Technology' && (session.supportTeam === 'TECHNICIANS' ||
    (!session.supportTeam || session.supportTeam === 'TECHNICAL_FAILURE') && !session.permissions.canAssignTickets) ||
    (session.role === 'GeneralServices' || session.role === 'HumanResources') && !session.permissions.canAssignTickets;
}

export async function prepareOfflineTickets(session: PortalSession, license: LicenseStatus, loadWorkspace: () => Promise<unknown>, signal: AbortSignal) {
  const response = await fetch('/api/tickets', { cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]) });
  if (!response.ok) throw new Error('No se pudo preparar la lista de tickets asignados.');
  const { tickets } = await response.json() as { tickets: AssignedTicket[] };
  await storeAssignedTickets(session, tickets);
  await cacheOfflineWorkspace('/', loadWorkspace, true);
  signal.throwIfAborted();
  const expires = Math.min(Date.now() + 7 * 86400000, license.expiresAt ? Date.parse(license.expiresAt) : Infinity);
  const storage = fieldAuditStorage();
  await storage.put(sessionKey, { session: { ...session, persistentSessionToken: undefined, avatarUrl: null }, license, expires });
  await storage.put(activeKey, session.id);
  window.dispatchEvent(new Event('ticket-queue-changed'));
  await requestTicketSync();
}

export async function storeAssignedTickets(session: PortalSession, tickets: AssignedTicket[]) {
  const assigned = tickets.filter(ticket => ticketAssignedToSession(ticket, session) && !['RESOLVED', 'CLOSED', 'CANCELLED'].includes(ticket.status));
  await fieldAuditStorage().put(ticketsKey(session.id), assigned.map(({ id, ticketNumber, codigo, terminal, subject, description }) =>
    ({ id, ticketNumber, codigo, terminal, subject, description })));
}

export async function offlineTicketSession() {
  const storage = fieldAuditStorage();
  const saved = await storage.get<{session:PortalSession;license:LicenseStatus;expires:number}>(sessionKey);
  if (!saved?.license.allowed || !(saved.expires > Date.now()) || !canResolveTicketsOffline(saved.session) ||
    await storage.get(activeKey) !== saved.session.id) return undefined;
  return saved;
}

export async function clearOfflineTicketSession() {
  const storage = fieldAuditStorage();
  await storage.remove(activeKey);
  await storage.remove(sessionKey);
}

export const readOfflineTickets = async (owner: string) =>
  await fieldAuditStorage().get<OfflineTicket[]>(ticketsKey(owner)) ?? [];

export const readTicketJobs = async (owner: string) => fieldAuditStorage().listLocal<TicketResolutionJob>(jobPrefix(owner));

export async function canStoreTicketResolution(owner: string) {
  try {
    return await fieldAuditStorage().get(activeKey) === owner;
  } catch {
    return false;
  }
}

export async function queueTicketResolution(input: Omit<TicketResolutionJob, 'id' | 'error'>) {
  const length = input.resolution.trim().length;
  if (length < 10 || length > 2000) throw new Error('Describe la solución con entre 10 y 2,000 caracteres.');
  if (input.replacementSerial.length > 120 || input.removedSerial.length > 120) throw new Error('Cada serial admite hasta 120 caracteres.');
  if (input.evidence.length < 1 || input.evidence.length > 8) throw new Error('Adjunta entre 1 y 8 fotografías de evidencia.');
  if (input.evidence.some(file => !['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type) || file.size === 0 || file.size > 8 * 1024 * 1024))
    throw new Error('Cada fotografía debe ser JPG, PNG o WebP y pesar hasta 8 MB.');
  if (input.evidence.reduce((total, file) => total + file.size, 0) > 48 * 1024 * 1024)
    throw new Error('El conjunto de fotografías debe pesar hasta 48 MB.');
  const storage = fieldAuditStorage();
  if (await storage.get(activeKey) !== input.owner) throw new Error('Abre primero la sesión con internet para preparar la resolución sin conexión.');
  const job = { ...input, id: crypto.randomUUID() };
  try { await storage.addLocal(jobPrefix(job.owner) + job.ticketId, job); }
  catch (error) {
    if (await storage.get(jobPrefix(job.owner) + job.ticketId)) throw new Error('Este ticket ya tiene una resolución pendiente en el dispositivo.');
    throw error;
  }
  window.dispatchEvent(new Event('ticket-queue-changed'));
  void requestTicketSync().catch(() => undefined);
}

export async function retryTicketResolution(job: TicketResolutionJob) {
  const { error, ...pending } = job;
  await fieldAuditStorage().put(jobPrefix(job.owner) + job.ticketId, pending);
  window.dispatchEvent(new Event('ticket-queue-changed'));
  await requestTicketSync();
}

export async function requestTicketSync() {
  const worker = await navigator.serviceWorker?.getRegistration('/');
  if (!worker?.active) return;
  void worker.sync?.register('ticket-resolutions').catch(() => undefined);
  if (navigator.onLine) worker.active.postMessage({ type: 'SYNC_TICKET_RESOLUTIONS' });
}
