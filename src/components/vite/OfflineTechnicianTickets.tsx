import { useEffect, useState } from 'react';
import { offlineTicketSession, queueTicketResolution, readOfflineTickets, readTicketJobs, retryTicketResolution, type OfflineTicket, type TicketResolutionJob } from '@/lib/offline-ticket-resolution';

export default function OfflineTechnicianTickets({ owner }: { owner: string }) {
  const [tickets, setTickets] = useState<OfflineTicket[]>([]);
  const [jobs, setJobs] = useState<TicketResolutionJob[]>([]);
  const [selected, setSelected] = useState<OfflineTicket>();
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [prepared, setPrepared] = useState(false);

  useEffect(() => {
    let current = true;
    const read = () => void Promise.all([readOfflineTickets(owner), readTicketJobs(owner), offlineTicketSession()]).then(([saved, pending, cached]) => {
      if (current) { setTickets(saved); setJobs(pending); setPrepared(cached?.session.id === owner); }
    }).catch(() => { if (current) setError('No se pudieron leer los tickets guardados en este dispositivo.'); });
    const receive = (event: MessageEvent) => {
      if (event.data?.type !== 'TICKET_QUEUE_UPDATED' || event.data.owner !== owner) return;
      if (event.data.confirmed) setNotice(`Ticket #${event.data.ticketNumber} sincronizado con sus evidencias.`);
      read();
    };
    read();
    window.addEventListener('ticket-queue-changed', read);
    navigator.serviceWorker?.addEventListener('message', receive);
    return () => { current = false; window.removeEventListener('ticket-queue-changed', read); navigator.serviceWorker?.removeEventListener('message', receive); };
  }, [owner]);

  return <main className="workspace"><section className="panel" aria-label="Tickets asignados sin conexión">
    <h1>Mis tickets sin conexión</h1>
    <p>Guarda la solución y las fotografías. Se enviarán al recuperar internet.</p>
    <p><a href="/">Volver a Oficina Virtual</a></p>
    {prepared ? <p role="status">Dispositivo preparado para trabajar sin conexión.</p> : <p role="status">Preparando los tickets de este dispositivo. Mantén esta página abierta con internet.</p>}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    {!!jobs.length && <section aria-label="Resoluciones pendientes"><h2>Resoluciones pendientes</h2><ul>{jobs.map(job => <li key={job.id}>
      Ticket #{job.ticketNumber} · {job.error || 'Pendiente de sincronizar'}
      {job.error && <button type="button" onClick={() => void retryTicketResolution(job).catch(() => setError('No se pudo reintentar el envío.'))}>Reintentar</button>}
    </li>)}</ul></section>}
    {!selected && <section aria-label="Tickets disponibles">
      {tickets.filter(ticket => !jobs.some(job => job.ticketId === ticket.id)).map(ticket => <article key={ticket.id}>
        <button type="button" disabled={!prepared} onClick={() => { setSelected(ticket); setFiles([]); setError(''); }}>
          #{ticket.ticketNumber} · {ticket.subject}
        </button>
        <p>{ticket.codigo} · {ticket.terminal}</p>
      </article>)}
      {prepared && !tickets.length && <p>No hay tickets asignados guardados en este dispositivo.</p>}
    </section>}
    {selected && <form onSubmit={async event => {
      event.preventDefault();
      setBusy(true);
      setError('');
      const data = new FormData(event.currentTarget);
      const value = (key: string) => String(data.get(key) || '').trim();
      try {
        await queueTicketResolution({
          owner, ticketId: selected.id, ticketNumber: selected.ticketNumber,
          status: value('status') === 'CLOSED' ? 'CLOSED' : 'RESOLVED',
          resolution: value('resolution'), replacementSerial: value('replacementSerial'),
          removedSerial: value('removedSerial'), evidence: files,
        });
        setNotice(`Ticket #${selected.ticketNumber} guardado. Pendiente de sincronizar.`);
        setSelected(undefined);
        setFiles([]);
      } catch (reason) {
        setError((reason as Error).message);
      } finally { setBusy(false); }
    }}>
      <h2>#{selected.ticketNumber} · {selected.subject}</h2>
      <p>{selected.terminal}</p><p>{selected.description}</p>
      <p><label>Solución aplicada <textarea name="resolution" minLength={10} maxLength={2000} required /></label></p>
      <p><label>Estado <select name="status"><option value="RESOLVED">Resuelto</option><option value="CLOSED">Cerrado</option></select></label></p>
      <p><label>Serial del equipo reemplazado <input name="replacementSerial" maxLength={120} /></label></p>
      <p><label>Serial del equipo retirado <input name="removedSerial" maxLength={120} /></label></p>
      <p><label>Fotografías de evidencia <input type="file" accept="image/jpeg,image/png,image/webp" multiple
        onChange={event => { const added = Array.from(event.currentTarget.files || []); event.currentTarget.value = ''; setFiles(previous => [...previous, ...added]); }} /></label></p>
      {!!files.length && <ul>{files.map((file, index) => <li key={index}>{file.name} <button type="button"
        onClick={() => setFiles(previous => previous.filter((_, item) => item !== index))}>Quitar</button></li>)}</ul>}
      <button type="button" disabled={busy} onClick={() => setSelected(undefined)}>Volver a tickets</button>
      <button type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar resolución'}</button>
    </form>}
  </section></main>;
}
