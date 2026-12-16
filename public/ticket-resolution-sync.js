let ticketSync;

function syncTicketResolutions() {
  if (ticketSync) return ticketSync;
  ticketSync = (async () => {
    const storage = globalThis.fieldAuditStorage;
    const owner = await storage.get('ticket-active-owner');
    if (!owner) return;
    const session = await requestFieldAudit('/api/admin/session');
    if (!session.authenticated || session.id !== owner || session.mustChangePassword || !session.permissions?.canResolveTickets) return;

    for (const job of await storage.listLocal(`ticket-job:${owner}:`)) {
      if (await storage.get('ticket-active-owner') !== owner) return;
      if (job.error) continue;
      const key = `ticket-job:${owner}:${job.ticketId}`;
      let confirmed = false;
      try {
        const data = new FormData();
        data.append('submissionId', job.id);
        data.append('status', job.status);
        data.append('resolution', job.resolution);
        data.append('replacementSerial', job.replacementSerial);
        data.append('removedSerial', job.removedSerial);
        for (const file of job.evidence) data.append('evidence', file, file.name);
        const result = await requestFieldAudit(`/api/tickets/${encodeURIComponent(job.ticketId)}/resolve`, {
          method: 'POST', headers: { 'X-Ticket-Owner': owner }, body: data,
        });
        if (result.ok !== true) throw new Error('El servidor todavía no confirmó la resolución.');
        const tickets = await storage.get(`ticket-list:${owner}`) ?? [];
        await storage.put(`ticket-list:${owner}`, tickets.filter(ticket => ticket.id !== job.ticketId));
        await storage.remove(key);
        confirmed = true;
      } catch (error) {
        if (![400, 403, 404, 409, 413, 422].includes(error.status)) throw error;
        await storage.put(key, { ...job, error: error.message });
      } finally {
        for (const client of await self.clients.matchAll({ type: 'window' }))
          client.postMessage({ type: 'TICKET_QUEUE_UPDATED', owner, ticketNumber: job.ticketNumber, confirmed });
      }
    }
  })().finally(() => { ticketSync = undefined; });
  return ticketSync;
}

self.addEventListener('sync', event => {
  if (event.tag === 'ticket-resolutions') event.waitUntil(syncTicketResolutions());
});
self.addEventListener('message', event => {
  if (event.data?.type === 'SYNC_TICKET_RESOLUTIONS') event.waitUntil(syncTicketResolutions().catch(() => undefined));
});
