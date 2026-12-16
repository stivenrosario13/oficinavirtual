importScripts('/field-audit-storage.js');

let syncing;

async function requestFieldAudit(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...options, signal: controller.signal });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      throw Object.assign(new Error(data?.error || 'El servidor no confirmó el envío.'), { status: response.status });
    }
    return data;
  } finally { clearTimeout(timer); }
}

async function notifyFieldAuditClients() {
  const tabs = await self.clients.matchAll({ type: 'window' });
  for (const tab of tabs) tab.postMessage({ type: 'FIELD_AUDIT_UPDATED' });
}

function syncFieldAudits() {
  if (syncing) return syncing;
  syncing = (async () => {
    const storage = globalThis.fieldAuditStorage;
    const session = await requestFieldAudit('/api/admin/session');
    if (!session.authenticated || session.mustChangePassword || !session.id || !session.permissions?.canAudit) return;
    for (const job of await storage.list(session.id)) {
      const activeOwner = await storage.get('active-owner');
      if (activeOwner !== job.owner) return;
      if (job.error) continue;

      const headers = { 'X-Audit-Owner': job.owner };
      try {
        if (!job.profileId) {
          const result = await requestFieldAudit('/api/submit', {
            method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...job.payload, submissionId: job.id }),
          });
          if (!result.profileId) throw new Error('El servidor no devolvió el registro.');
          job.profileId = result.profileId;
          await storage.update(job);
        }
        while (job.photos.length) {
          if (await storage.get('active-owner') !== job.owner) return;
          const photo = job.photos[0];
          const data = new FormData();
          data.append('profileId', job.profileId);
          data.append('photoType', photo.key);
          data.append('photoCapturedAt', photo.capturedAt);
          if (photo.geo) {
            data.append('photoLatitude', String(photo.geo.latitude));
            data.append('photoLongitude', String(photo.geo.longitude));
            data.append('photoAccuracy', String(photo.geo.accuracy));
          }
          data.append('image', photo.file, photo.file.name);
          await requestFieldAudit('/api/image', { method: 'POST', headers, body: data });
          job.photos.shift();
          await storage.update(job);
        }
        await storage.complete(job);
      } catch (error) {
        if ([400, 403, 404, 409, 413, 422].includes(error.status)) {
          job.error = error.message;
          await storage.update(job);
        } else throw error;
      } finally { await notifyFieldAuditClients(); }
    }
  })().finally(() => { syncing = undefined; });
  return syncing;
}

self.addEventListener('sync', event => {
  if (event.tag === 'field-audits') event.waitUntil(syncFieldAudits());
});
self.addEventListener('message', event => {
  if (event.data?.type === 'SYNC_FIELD_AUDITS') event.waitUntil(syncFieldAudits().catch(() => undefined));
});
