import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { CalendarDays, CheckCircle2, ClipboardList, History, LogOut, Plus, Printer, RefreshCw, Search, Trash2, Users } from 'lucide-react';
import { apiFetch } from '@/lib/api-fetch';
import { exportOperationalTable } from '@/lib/operational-table-export';
import QRCode from 'qrcode';
import './receptionRegister.css';

type Visit = {
  id: string; visitor: string; organization?: string; department?: string; host: string; purpose: string;
  arrivedAt: string; departedAt?: string; arrivedBy: string; departedBy?: string;
  cedula?: string; badge?: Badge; hasPhoto?: boolean;
};
type ReceptionEvent = {
  id: string; kind: 'event' | 'activity'; title: string; location?: string;
  startsAt: string; endsAt?: string; notes?: string; recordedAt?: string; recordedBy: string;
  expected?: number | null; attended?: number | null; attendanceRecordedAt?: string; attendanceRecordedBy?: string;
  concludedAt?: string;
};
const badgeLabels = {
  visitor: 'Visitante', vip: 'VIP', lead: 'Encargado', manager: 'Gerente', assistant: 'Asistente', secretary: 'Secretario',
  technology: 'Tecnología', 'general-services': 'Servicios Generales',
};
type Badge = keyof typeof badgeLabels;
type Page<T> = { items: T[]; hasMore: boolean };
type Attendee = {
  id: string; cedula: string; name: string; registeredAt: string; registeredBy: string; hasPhoto: boolean;
  departedAt?: string; departedBy?: string;
};
type ReceptionLabel = { name: string; category: string; destination: string; destinationTitle: string; time: string; code: string; kind: 'visit' | 'event' };
type Tab = 'visits' | 'history' | 'events';
type Status = 'present' | 'departed' | '';

const localDateTime = new Intl.DateTimeFormat('es-DO', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Santo_Domingo',
});
const dateText = (value: string) => localDateTime.format(new Date(value));
const dominicanTime = (value: string) => value ? `${value}${value.length === 16 ? ':00' : ''}-04:00` : null;
const cedulaText = (value: string) => `${value.slice(0, 3)}-${value.slice(3, 10)}-${value.slice(10)}`;
const absent = (entry: ReceptionEvent) => entry.attended == null || entry.expected == null
  ? null : Math.max(0, entry.expected - entry.attended);

const receptionCode = (kind: 'visit' | 'event', id: string) =>
  (kind === 'visit' ? 'REALVISITA' : 'REALASISTENTE') + id.replaceAll('-', '').toUpperCase();

function qrPattern(code: string) {
  const { modules } = QRCode.create(code, { errorCorrectionLevel: 'M' });
  const path = [];
  for (let row = 0; row < modules.size; row++) {
    for (let column = 0; column < modules.size; column++) {
      if (modules.get(row, column)) path.push(`M${column + 4} ${row + 4}h1v1h-1z`);
    }
  }
  return { size: modules.size + 8, path: path.join('') };
}

function ReceptionQr({ code }: { code: string }) {
  const { size, path } = useMemo(() => qrPattern(code), [code]);
  return <svg className="reception-qr" role="img" aria-label="Código QR del registro" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges">
    <rect width={size} height={size} fill="white" /><path d={path} fill="black" />
  </svg>;
}

function labelDocument(label: ReceptionLabel) {
  const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const nameSize = label.name.length > 110 ? 8.5 : label.name.length > 66 ? 10.5 : label.name.length > 28 ? 13 : 17;
  const destinationSize = label.destination.length > 70 ? 7.5 : label.destination.length > 34 ? 8.5 : 10;
  const { size, path } = qrPattern(label.code);
  return `<!doctype html><html lang="es"><meta charset="utf-8"><title>Etiqueta de Recepción</title>
    <style>
      @page { size: 90mm 50mm; margin: 0; }
      * { box-sizing: border-box; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
      body { margin: 0; width: 90mm; padding: 2mm; color: #0c2036; font: 9pt Arial, sans-serif; }
      main { padding: 0 2.5mm 2mm; min-height: 46mm; border: .3mm solid #315374;
        border-radius: 2.5mm; display: grid; gap: 1mm; break-inside: avoid; }
      header, .brand { display: flex; align-items: center; }
      header { justify-content: space-between; gap: 2mm; margin: 0 -2.5mm; padding: 1.8mm 2.5mm;
        border-radius: 2.2mm 2.2mm 0 0; border-bottom: .65mm solid #8ac5f6; background: #0d2238; color: #edf6ff; }
      .brand { gap: 2mm; }
      .brand img { width: 15mm; height: 5.5mm; object-fit: contain; }
      .brand b, .brand small { display: block; white-space: nowrap; }
      .brand b { font-size: 9pt; }
      .brand small { color: #b5ddff; font-size: 6pt; font-weight: bold; letter-spacing: .25mm; }
      .badge { border: .25mm solid #b5ddff; border-radius: 3mm; padding: 1mm 2mm; background: #8ac5f6; color: #0d2238; font-size: 7pt; font-weight: bold;
        letter-spacing: .18mm; text-transform: uppercase; text-align: center; }
      .name { align-self: center; font-size: ${nameSize}pt; line-height: 1.04; overflow-wrap: anywhere; }
      .destination { display: grid; gap: .3mm; padding: 1mm 2mm; border-left: .7mm solid #367bb3; border-radius: 1mm; background: #e0f0ff; }
      .destination span, .entry span { font-size: 6.7pt; font-weight: bold; letter-spacing: .18mm; text-transform: uppercase; }
      .destination b { font-size: ${destinationSize}pt; line-height: 1.05; overflow-wrap: anywhere; }
      .entry { display: flex; align-items: baseline; gap: 2mm; color: #22496a; font-size: 8pt; }
      .label-content { display: grid; grid-template-columns: minmax(0, 1fr) 26mm; gap: 2mm; align-items: center; }
      .label-details { display: grid; gap: 1.2mm; }
      .label-qr { display: block; width: 26mm; height: 26mm; }
      @media screen { body { width: 100%; } .name { padding-block: 1.5mm; } }
    </style>
    <main><header><div class="brand"><img src="/loto-real-logo-transparent.png" alt="Loto Real" />
    <div><b>Grupo Tejeda</b><small>OFICINA VIRTUAL</small></div></div><span class="badge">${escape(label.category)}</span></header>
    <div class="label-content"><div class="label-details"><strong class="name">${escape(label.name)}</strong>
    <div class="destination"><span>${escape(label.destinationTitle)}</span><b>${escape(label.destination)}</b></div>
    <div class="entry"><span>${label.kind === 'visit' ? 'Entrada' : 'Registro'}</span><time>${escape(dateText(label.time))}</time></div></div>
    <svg class="label-qr" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Código QR del registro" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="white"/><path d="${path}" fill="black"/></svg>
    </div></main></html>`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(`/api/reception-register/${path}`, { cache: 'no-store', ...init });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || (response.status === 403 ? 'Esta sección es de uso exclusivo de Recepción.' : 'No se pudo completar la operación.'));
  }
  return response.json() as Promise<T>;
}

function lookupCedula(cedula: string, signal: AbortSignal) {
  return request<{ name: string; photo?: string }>('padron', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cedula }), signal,
  });
}

function validCedula(value: string) {
  return /^[0-9 -]{11,16}$/.test(value) && value.replace(/[^0-9]/g, '').length === 11;
}

function ReceptionEventAttendees({ entry, onSaved, onPrint }: {
  entry: ReceptionEvent; onSaved: (updated: ReceptionEvent) => void; onPrint: (label: ReceptionLabel) => void;
}) {
  const [open, setOpen] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [editing, setEditing] = useState<string>();
  const [cedula, setCedula] = useState('');
  const [name, setName] = useState('');
  const [photo, setPhoto] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [roster, setRoster] = useState<Page<Attendee>>();
  const [rosterError, setRosterError] = useState('');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const pending = useRef<AbortController | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const endpoint = `events/${encodeURIComponent(entry.id)}/attendees`;

  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setRoster(undefined);
    setRosterError('');
    const params = new URLSearchParams({ page: String(page), search });
    void request<Page<Attendee>>(`${endpoint}?${params}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setRoster(result); })
      .catch(error => { if (!controller.signal.aborted) setRosterError(error.message); });
    return () => controller.abort();
  }, [endpoint, open, page, revision, search]);

  async function run(operation: 'lookup' | 'save') {
    if (pending.current) return;
    setMessage('');
    setError('');
    const number = cedula.trim();
    if (operation === 'lookup' && /^REALASISTENTE[0-9a-f]{32}$/i.test(number)) {
      setCedula('');
      setQuery(number);
      setSearch(number);
      setPage(0);
      setRevision(value => value + 1);
      setRegistering(false);
      return;
    }
    if (!validCedula(number)) { setError('Escribe los 11 dígitos de la cédula.'); return; }
    if (operation === 'save' && !name.trim()) { setError('Escribe el nombre de la persona.'); return; }
    const controller = new AbortController();
    pending.current = controller;
    setWorking(operation);
    try {
      if (operation === 'lookup') {
        const result = await lookupCedula(number, controller.signal);
        if (controller.signal.aborted) return;
        setName(result.name);
        setPhoto(result.photo ?? '');
      } else {
        const updated = await request<ReceptionEvent>(editing ? `${endpoint}/${encodeURIComponent(editing)}` : endpoint, {
          method: editing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cedula: number, name: name.trim(), photo: editing ? null : photo || null }), signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setMessage(editing ? 'Datos del asistente actualizados.' : `Asistencia registrada para ${name.trim()}.`);
        if (editing) { setEditing(undefined); setRegistering(false); }
        setCedula('');
        setName('');
        setPhoto('');
        setQuery('');
        setSearch('');
        setPage(0);
        setRevision(value => value + 1);
        onSaved(updated);
      }
    } catch (error) {
      if (!controller.signal.aborted) setError((error as Error).message);
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) {
        setWorking('');
        if (operation === 'save') requestAnimationFrame(() => input.current?.focus());
      }
    }
  }

  function resetAttendeeForm() {
    setEditing(undefined);
    setCedula('');
    setName('');
    setPhoto('');
    setError('');
  }

  function editAttendee(item: Attendee) {
    resetAttendeeForm();
    setEditing(item.id);
    setCedula(cedulaText(item.cedula));
    setName(item.name);
    setMessage('');
    setRegistering(true);
    requestAnimationFrame(() => input.current?.focus());
  }

  async function changeAttendance(path: string, notice: string, method: 'PUT' | 'DELETE' = 'PUT') {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setWorking('change');
    setError('');
    setMessage('');
    try {
      const updated = await request<ReceptionEvent>(path, { method, signal: controller.signal });
      if (controller.signal.aborted) return;
      if (method === 'DELETE' && roster?.items.length === 1 && page > 0) setPage(value => value - 1);
      if (updated.concludedAt) { resetAttendeeForm(); setRegistering(false); }
      onSaved(updated);
      setMessage(notice);
      setRevision(value => value + 1);
    } catch (reason) {
      if (!controller.signal.aborted) setError((reason as Error).message);
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setWorking('');
    }
  }

  function closeAttendees() {
    setOpen(false);
    setRegistering(false);
    resetAttendeeForm();
    setMessage('');
    setQuery('');
    setSearch('');
    setPage(0);
    setRoster(undefined);
  }

  return <>
    <div className="reception-attendee-actions">
      <button type="button" className="reception-primary" aria-haspopup="dialog" aria-controls="reception-event-attendees"
        onClick={() => setOpen(true)}><Users aria-hidden="true"/>Asistentes registrados</button>
    </div>
    <dialog id="reception-event-attendees" ref={dialog} className="reception-attendees-dialog" aria-labelledby="reception-event-attendees-title"
      onClose={closeAttendees} onCancel={event => { if (working) event.preventDefault(); }}>
    {open && <>
    <header className="reception-attendees-header">
      <div><small>Asistentes registrados</small><h2 id="reception-event-attendees-title">{entry.title}</h2>
        {entry.concludedAt && <p className="reception-event-concluded">Evento concluido · {dateText(entry.concludedAt)}</p>}</div>
      <button type="button" disabled={!!working} onClick={() => dialog.current?.close()}>Cerrar asistentes</button>
    </header>
    <div className="reception-attendees-content">
    <div className="reception-attendee-actions">
      {(!entry.concludedAt || registering) && <button type="button" className="reception-primary" aria-expanded={registering} aria-controls="reception-event-register"
        disabled={!!working} onClick={() => { resetAttendeeForm(); setRegistering(value => !value); }}><Plus aria-hidden="true"/>{registering ? 'Cerrar formulario' : 'Registrar persona'}</button>}
      {!entry.concludedAt && <>
        <button type="button" disabled={!!working} onClick={() => {
          if (window.confirm('¿Registrar la salida de todos los asistentes que siguen presentes?'))
            void changeAttendance(`${endpoint}/exit-all`, 'Salidas de los asistentes presentes registradas.');
        }}><LogOut aria-hidden="true"/>Marcar salida de todos</button>
        <button type="button" disabled={!!working} onClick={() => {
          if (window.confirm('¿Concluir el evento? Se registrarán las salidas pendientes y se cerrará el registro de nuevas entradas.'))
            void changeAttendance(`events/${encodeURIComponent(entry.id)}/conclude`, 'Evento concluido.');
        }}><CheckCircle2 aria-hidden="true"/>Concluir evento</button>
      </>}
    </div>
    {message && <p className="reception-notice" role="status">{message}</p>}
    {error && <p className="reception-error" role="alert">{error}</p>}
    <div id="reception-event-register" hidden={!registering}>
    {registering && <form className="reception-attendee-form" aria-label={editing ? 'Editar asistente' : 'Registrar una persona'} onSubmit={event => { event.preventDefault(); void run('save'); }}>
      <h3>{editing ? 'Editar asistente' : 'Registrar una persona'}</h3>
      <div className="reception-padron">
        <label>{editing ? 'Cédula del asistente' : 'Cédula del asistente o código QR'}<input ref={input} value={cedula} maxLength={editing ? 16 : 45} autoComplete="off"
          placeholder={editing ? '000-0000000-0' : 'Escribe la cédula o escanea el QR'} disabled={!!working} onChange={event => {
            setCedula(event.target.value); if (!editing) { setName(''); setPhoto(''); } setMessage(''); setError('');
          }} onKeyDown={event => { if (!editing && event.key === 'Enter' && !name) { event.preventDefault(); void run('lookup'); } }} required /></label>
        {!editing && <button type="button" disabled={!!working || !cedula.trim()} onClick={() => void run('lookup')}><Search aria-hidden="true"/>
          {working === 'lookup' ? 'Consultando…' : 'Buscar persona'}
        </button>}
      </div>
      <div className="reception-attendee-identity">
        {photo && <img src={photo} alt="Foto del asistente" />}
        <label>Nombre del asistente<input value={name} onChange={event => setName(event.target.value)} maxLength={150}
          disabled={!!working} required /></label>
        <button type="submit" className="reception-primary" disabled={!!working}>
          {working === 'save' ? 'Guardando…' : editing ? 'Guardar cambios' : 'Marcar presente'}
        </button>
      </div>
    </form>}
    </div>
    <section className="reception-roster" aria-label="Listado de asistentes" aria-busy={!roster && !rosterError}>
      <form className="reception-filters" onSubmit={event => { event.preventDefault(); setPage(0); setSearch(query.trim()); }}>
        <label>Buscar asistente<input type="search" value={query} onChange={event => setQuery(event.target.value)} maxLength={150}
          placeholder="Nombre, cédula o escanear QR" /></label>
        <button type="submit"><Search aria-hidden="true"/>Buscar</button>
      </form>
      {rosterError && <p className="reception-error" role="alert">{rosterError}</p>}
      {!roster && !rosterError && <p role="status">Cargando asistentes…</p>}
      {roster && (roster.items.length ? <div className="reception-attendee-list">
        {roster.items.map(item => <article className="reception-row reception-visit-row" key={item.id}>
        <div className="reception-visit-person">
          {item.hasPhoto ? <img src={`/api/reception-register/${endpoint}/${encodeURIComponent(item.id)}/photo`} alt="Foto del asistente" loading="lazy" />
            : <span className="reception-photo-placeholder"><Users aria-hidden="true"/></span>}
          <div><span className={`reception-visit-status${item.departedAt ? ' is-departed' : ''}`}>{item.departedAt ? 'Salida registrada' : 'Presente'}</span>
            <h3>{item.name}</h3><small>Cédula · {cedulaText(item.cedula)}</small></div>
        </div>
        <div className="reception-visit-time"><strong><History aria-hidden="true"/>Entrada</strong>
          <time dateTime={item.registeredAt}>{dateText(item.registeredAt)}</time><small>{item.registeredBy}</small></div>
        <div className="reception-visit-time"><strong><LogOut aria-hidden="true"/>Salida</strong>
          {item.departedAt ? <><time dateTime={item.departedAt}>{dateText(item.departedAt)}</time><small>{item.departedBy}</small></> : <small>Pendiente de salida</small>}</div>
        {item.id && <div className="reception-card-credential">
          <ReceptionQr code={receptionCode('event', item.id)}/>
          <button type="button" aria-label={`Imprimir etiqueta de ${item.name}`} onClick={() => onPrint({
            name: item.name, category: 'Asistente', destination: entry.title,
            destinationTitle: entry.kind === 'event' ? 'Evento' : 'Actividad',
            time: item.registeredAt, code: receptionCode('event', item.id), kind: 'event',
          })}><Printer aria-hidden="true"/>Etiqueta</button>
        </div>}
        <div className="reception-row-actions reception-visit-actions">
          {!item.departedAt && <button type="button" disabled={!!working} aria-label={`Registrar salida de ${item.name}`}
            onClick={() => void changeAttendance(`${endpoint}/${encodeURIComponent(item.id)}/exit`, 'Salida registrada.')}><LogOut aria-hidden="true"/>Registrar salida</button>}
          <button type="button" disabled={!!working} aria-label={`Editar asistente ${item.name}`} onClick={() => editAttendee(item)}>Editar</button>
          <button type="button" className="reception-delete-visit" disabled={!!working} aria-label={`Eliminar asistente ${item.name}`} onClick={() => {
            if (window.confirm(`¿Eliminar definitivamente el registro de ${item.name} en este evento?`))
              void changeAttendance(`${endpoint}/${encodeURIComponent(item.id)}`, 'Asistente eliminado.', 'DELETE');
          }}><Trash2 aria-hidden="true"/>Eliminar</button>
        </div>
      </article>)}</div> : <p>{search ? 'No se encontraron asistentes con esa búsqueda.' : 'Aún no hay asistentes registrados en este evento.'}</p>)}
      {(page > 0 || roster?.hasMore) && <div className="reception-pages">
        <button type="button" disabled={page === 0} onClick={() => setPage(value => value - 1)}>Anterior</button>
        <span>Página {page + 1}</span><button type="button" disabled={!roster?.hasMore} onClick={() => setPage(value => value + 1)}>Siguiente</button>
      </div>}
    </section>
    </div>
    </>}
    </dialog>
  </>;
}

export default function ReceptionRegister() {
  const [tab, setTab] = useState<Tab>('visits');
  const [status, setStatus] = useState<Status>('present');
  const [date, setDate] = useState('');
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState({ date: '', search: '' });
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [visits, setVisits] = useState<Page<Visit>>();
  const [events, setEvents] = useState<Page<ReceptionEvent>>();
  const [formOpen, setFormOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const [readError, setReadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [notice, setNotice] = useState('');
  const [cedula, setCedula] = useState('');
  const [photo, setPhoto] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [photoReading, setPhotoReading] = useState(false);
  const [lookup, setLookup] = useState({ pending: false, message: '', matched: false });
  const [label, setLabel] = useState<ReceptionLabel>();
  const [labelReady, setLabelReady] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [attendanceError, setAttendanceError] = useState('');
  const visitorInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const matchedName = useRef('');
  const lookupRequest = useRef<AbortController | null>(null);
  const labelDialog = useRef<HTMLDialogElement>(null);
  const labelFrame = useRef<HTMLIFrameElement>(null);
  const submission = useRef<string | undefined>(undefined);
  const inFlight = useRef(false);
  const isVisitTab = tab !== 'events';
  const current = isVisitTab ? visits : events;
  const attendance = events?.items.find(entry => entry.id === selectedEventId) ?? events?.items[0];

  function openLabel(next: ReceptionLabel) {
    setLabelReady(false);
    setLabel(next);
  }

  useEffect(() => () => lookupRequest.current?.abort(), []);
  useEffect(() => {
    if (label && !labelDialog.current?.open) labelDialog.current?.showModal();
  }, [label]);

  useEffect(() => {
    const controller = new AbortController();
    setReadError('');
    const params = new URLSearchParams({ ...filters, page: String(page) });
    if (isVisitTab) {
      setVisits(undefined);
      params.set('status', status);
      void request<Page<Visit>>(`visits?${params}`, { signal: controller.signal })
        .then(value => { if (!controller.signal.aborted) setVisits(value); })
        .catch(error => { if (!controller.signal.aborted) setReadError(error.message); });
    } else {
      setEvents(undefined);
      void request<Page<ReceptionEvent>>(`events?${params}`, { signal: controller.signal })
        .then(value => { if (!controller.signal.aborted) setEvents(value); })
        .catch(error => { if (!controller.signal.aborted) setReadError(error.message); });
    }
    return () => controller.abort();
  }, [tab, isVisitTab, status, filters, page, refresh]);

  function resetLookup() {
    lookupRequest.current?.abort();
    matchedName.current = '';
    setCedula('');
    setPhoto('');
    setPhotoError('');
    setPhotoReading(false);
    setLookup({ pending: false, message: '', matched: false });
  }

  async function loadPhoto(input: HTMLInputElement) {
    setPhotoError('');
    const file = input.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 512 * 1024) {
      input.value = '';
      setPhotoError('Selecciona una foto JPG o PNG de hasta 512 KB.');
      return;
    }
    setPhotoReading(true);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      if (input.isConnected && input.files?.[0] === file) setPhoto(data);
    } catch {
      setPhotoError('No se pudo cargar la foto. Vuelve a seleccionarla.');
    } finally {
      if (input.files?.[0] === file) setPhotoReading(false);
    }
  }

  async function findVisitor() {
    const number = cedula.trim();
    const input = visitorInput.current;
    if (lookup.pending || !input) return;
    if (!validCedula(number)) {
      setLookup({ pending: false, message: 'Escribe los 11 dígitos de la cédula.', matched: false });
      return;
    }
    const original = input.value;
    const controller = new AbortController();
    lookupRequest.current = controller;
    setLookup({ pending: true, message: 'Consultando el padrón…', matched: false });
    try {
      const result = await lookupCedula(number, controller.signal);
      if (controller.signal.aborted) return;
      if (input.value === original) {
        input.value = result.name;
        matchedName.current = result.name;
        if (result.photo && !photoInput.current?.files?.length) setPhoto(result.photo);
        setLookup({ pending: false, message: result.photo ? 'Nombre y foto encontrados en el padrón.' : 'Nombre encontrado. El padrón no devolvió una foto.', matched: true });
      } else {
        setLookup({ pending: false, message: 'La consulta terminó. Se conservó el nombre que escribiste.', matched: false });
      }
    } catch (error) {
      if (!controller.signal.aborted) setLookup({ pending: false, message: (error as Error).message, matched: false });
    }
  }

  function selectTab(next: Tab) {
    setTab(next);
    setStatus(next === 'visits' ? 'present' : '');
    setPage(0);
    setFormOpen(false);
    setSelectedEventId('');
    setAttendanceError('');
    setSaveError('');
    setNotice('');
    resetLookup();
    submission.current = undefined;
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lookup.pending || photoReading || inFlight.current) return;
    const data = new FormData(event.currentTarget);
    const get = (key: string) => String(data.get(key) || '').trim();
    const id = submission.current ??= crypto.randomUUID();
    const department = get('department');
    const body = isVisitTab
      ? { id, visitor: get('visitor'), organization: get('organization'), department, host: get('host') || department,
        purpose: get('purpose'), cedula: cedula.trim() || null, photo: photo || null, badge: get('badge') }
      : { id, kind: get('kind'), title: get('title'), location: get('location'), startsAt: dominicanTime(get('startsAt')),
        endsAt: dominicanTime(get('endsAt')), notes: get('notes'), expected: Number(get('expected')) };
    inFlight.current = true;
    setBusy('form');
    setSaveError('');
    try {
      await request(isVisitTab ? 'visits' : 'events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      setNotice(isVisitTab ? 'Entrada registrada.' : 'Registro guardado.');
      setFormOpen(false);
      resetLookup();
      if (isVisitTab) { setTab('visits'); setStatus('present'); }
      else setSelectedEventId(id);
      setDate('');
      setQuery('');
      setFilters({ date: '', search: '' });
      setPage(0);
      setRefresh(value => value + 1);
      submission.current = undefined;
    } catch (error) {
      setSaveError((error as Error).message);
    } finally { inFlight.current = false; setBusy(''); }
  }

  async function saveAttendance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!attendance || inFlight.current) return;
    const data = new FormData(event.currentTarget);
    const body = { expected: Number(data.get('expected')), attended: Number(data.get('attended')),
      attendanceRecordedAt: attendance.attendanceRecordedAt ?? null };
    inFlight.current = true;
    setBusy('attendance');
    setAttendanceError('');
    try {
      const updated = await request<ReceptionEvent>(`events/${encodeURIComponent(attendance.id)}/attendance`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      setEvents(current => current && { ...current, items: current.items.map(item => item.id === updated.id ? updated : item) });
      setNotice('Asistencia actualizada.');
    } catch (error) {
      setAttendanceError((error as Error).message);
      setRefresh(value => value + 1);
    } finally { inFlight.current = false; setBusy(''); }
  }

  async function downloadAttendance(entry: ReceptionEvent, format: 'xlsx' | 'pdf') {
    if (inFlight.current || entry.attended == null || entry.expected == null) return;
    inFlight.current = true;
    setBusy('export');
    setSaveError('');
    try {
      await exportOperationalTable({
        title: 'Reporte de asistencia', subtitle: `${entry.title} · ${dateText(entry.startsAt)}`,
        filename: `asistencia-${entry.id}`, worksheet: 'Asistencia',
        headings: ['Evento o actividad', 'Fecha y hora', 'Previstos', 'Asistieron', 'No asistieron', 'Adicionales'],
        rows: [[entry.title, dateText(entry.startsAt), entry.expected, entry.attended,
          absent(entry)!, Math.max(0, entry.attended - entry.expected)]], widths: [42, 26, 14, 14, 16, 15],
      }, format);
    } catch {
      setSaveError('No se pudo descargar el reporte de asistencia. Inténtalo de nuevo.');
    } finally { inFlight.current = false; setBusy(''); }
  }

  async function registerExit(visit: Visit) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(visit.id);
    setSaveError('');
    try {
      const updated = await request<Visit>(`visits/${encodeURIComponent(visit.id)}/exit`, { method: 'PUT' });
      setNotice(`Salida de ${updated.visitor} registrada${updated.departedAt ? ` · ${dateText(updated.departedAt)}` : ''}.`);
      if (visits?.items.length === 1 && page > 0 && status === 'present') setPage(page - 1);
      setRefresh(value => value + 1);
    } catch (error) {
      setSaveError((error as Error).message);
    } finally { inFlight.current = false; setBusy(''); }
  }

  async function deleteVisit(visit: Visit) {
    if (inFlight.current || !window.confirm(`¿Eliminar definitivamente la visita de ${visit.visitor} del ${dateText(visit.arrivedAt)}?`)) return;
    inFlight.current = true;
    setBusy(`delete:${visit.id}`);
    setSaveError('');
    setNotice('');
    try {
      await request(`visits/${encodeURIComponent(visit.id)}`, { method: 'DELETE' });
      if (visits?.items.length === 1 && page > 0) setPage(page - 1);
      setRefresh(value => value + 1);
      setNotice('Visita eliminada.');
    } catch (error) {
      setSaveError((error as Error).message);
    } finally { inFlight.current = false; setBusy(''); }
  }

  return <section className="reception-register" aria-labelledby="reception-register-title">
    <header className="reception-register-header">
      <div className="reception-heading">
        <span className="reception-heading-icon"><ClipboardList aria-hidden="true"/></span>
        <h1 id="reception-register-title">Registro de Recepción</h1>
        <p>Registra visitas y organiza la asistencia a eventos y actividades.</p>
      </div>
      <button type="button" className="reception-primary" disabled={!!busy} onClick={() => {
        setFormOpen(value => !value); setSaveError(''); setNotice(''); resetLookup(); submission.current = undefined;
      }}><Plus aria-hidden="true"/>{formOpen ? 'Cerrar formulario' : isVisitTab ? 'Registrar entrada' : 'Nuevo evento'}</button>
    </header>
    <nav className="reception-register-tabs" aria-label="Registro de Recepción">
      <button type="button" aria-pressed={tab === 'visits'} onClick={() => selectTab('visits')} disabled={!!busy}><Users aria-hidden="true"/>Visitantes</button>
      <button type="button" aria-pressed={tab === 'history'} onClick={() => selectTab('history')} disabled={!!busy}><History aria-hidden="true"/>Historial de visitas</button>
      <button type="button" aria-pressed={tab === 'events'} onClick={() => selectTab('events')} disabled={!!busy}><CalendarDays aria-hidden="true"/>Eventos y actividades</button>
    </nav>
    {notice && <p className="reception-notice" role="status">{notice}</p>}
    {saveError && <p className="reception-error" role="alert">{saveError}</p>}
    {formOpen && <form className="reception-form" onSubmit={create} key={tab}>
      <h2>{isVisitTab ? 'Entrada de visitante' : 'Evento o actividad'}</h2>
      <div className="reception-form-grid">
        {isVisitTab ? <>
          <div className="reception-padron">
            <label>Cédula del visitante <small>Opcional si no presenta cédula</small>
              <input value={cedula} onChange={event => {
                lookupRequest.current?.abort();
                const name = visitorInput.current;
                if (name && name.value === matchedName.current) name.value = '';
                matchedName.current = '';
                setPhoto(''); setPhotoError(''); setPhotoReading(false);
                if (photoInput.current) photoInput.current.value = '';
                setCedula(event.target.value); setLookup({ pending: false, message: '', matched: false });
              }} onKeyDown={event => {
                if (event.key !== 'Enter') return;
                event.preventDefault(); if (!lookup.pending) void findVisitor();
              }} inputMode="numeric" autoComplete="off" maxLength={16} placeholder="000-0000000-0" autoFocus />
            </label>
            <button type="button" onClick={() => void findVisitor()} disabled={!cedula.trim() || lookup.pending || !!busy}>
              <Search aria-hidden="true"/>{lookup.pending ? 'Consultando…' : 'Buscar en padrón'}
            </button>
            {lookup.message && <p className={lookup.matched ? 'reception-padron-match' : ''} role="status">{lookup.message}</p>}
          </div>
          <div className="reception-photo-input">
            {photo && <img src={photo} alt="Foto del visitante" />}
            <label>Foto del visitante <small>JPG o PNG, hasta 512 KB</small><input ref={photoInput} type="file" accept="image/jpeg,image/png"
              onChange={event => void loadPhoto(event.currentTarget)} /></label>
            {photo && <button type="button" disabled={!!busy} onClick={() => {
              if (photoInput.current) photoInput.current.value = '';
              setPhoto(''); setPhotoError(''); setPhotoReading(false);
            }}>Quitar foto</button>}
            {photoError && <p role="alert">{photoError}</p>}
          </div>
          <label>Nombre del visitante<input ref={visitorInput} name="visitor" maxLength={150} required /></label>
          <label>Empresa u organización<input name="organization" maxLength={150} /></label>
          <label>Departamento que visita<input name="department" maxLength={150} required /></label>
          <label>Persona que visita <small>Opcional</small><input name="host" maxLength={150} /></label>
          <label>Motivo de la visita<input name="purpose" maxLength={300} required /></label>
          <label>Tipo de etiqueta<select name="badge">{Object.entries(badgeLabels).map(([value, label]) =>
            <option key={value} value={value}>{label}</option>)}</select></label>
        </> : <>
          <label>Tipo<select name="kind" autoFocus><option value="event">Evento</option><option value="activity">Actividad</option></select></label>
          <label>Título<input name="title" maxLength={150} required /></label>
          <label>Fecha y hora de inicio<input name="startsAt" type="datetime-local" required /><small>Hora de Santo Domingo</small></label>
          <label>Fecha y hora de fin<input name="endsAt" type="datetime-local" /></label>
          <label>Lugar<input name="location" maxLength={150} /></label>
          <label>Personas previstas<input name="expected" type="number" min="0" max="1000000" step="1" required /></label>
          <label>Observaciones<textarea name="notes" rows={2} maxLength={1000} /></label>
        </>}
      </div>
      <div className="reception-form-actions">
        <button type="button" disabled={!!busy} onClick={() => { setFormOpen(false); resetLookup(); submission.current = undefined; setSaveError(''); }}>Cancelar</button>
        <button type="submit" className="reception-primary" disabled={!!busy || lookup.pending || photoReading}>{busy === 'form' ? 'Guardando…' : isVisitTab ? 'Guardar entrada' : 'Guardar registro'}</button>
      </div>
    </form>}
    <section className="reception-register-list" aria-labelledby="reception-list-title">
      <div className="reception-list-heading">
        <h2 id="reception-list-title">{tab === 'visits' ? 'Visitantes en recepción' : tab === 'history' ? 'Historial de entradas y salidas' : 'Agenda de eventos y actividades'}</h2>
        <small className="reception-timezone"><History aria-hidden="true"/>Hora de Santo Domingo</small>
      </div>
      <form className="reception-filters" onSubmit={event => { event.preventDefault(); setPage(0); setFilters({ date, search: query.trim() }); }}>
        <label>Buscar<input type="search" value={query} maxLength={150} onChange={event => setQuery(event.target.value)}
          placeholder={isVisitTab ? 'Visitante, empresa, cédula o escanear QR' : 'Título, lugar u observaciones'} /></label>
        <label>Fecha<input type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
        {tab === 'history' && <label>Estado<select value={status} onChange={event => { setStatus(event.target.value as Status); setPage(0); }}>
          <option value="">Todas las visitas</option><option value="present">En recepción</option><option value="departed">Salidas registradas</option>
        </select></label>}
        <div className="reception-filter-actions">
          <button type="submit"><Search aria-hidden="true"/>Buscar</button>
          <button type="button" onClick={() => setRefresh(value => value + 1)}><RefreshCw aria-hidden="true"/>Actualizar</button>
        </div>
      </form>
      {readError ? <p className="reception-error" role="alert">{readError}</p>
        : !current ? <p className="reception-list-state" role="status">Cargando registros…</p>
        : current.items.length === 0 ? <div className="reception-list-state" role="status">
          {isVisitTab ? <Users aria-hidden="true"/> : <CalendarDays aria-hidden="true"/>}
          <p>{tab === 'visits' && status === 'present' && !filters.date && !filters.search
            ? 'No hay visitantes en recepción.'
            : !isVisitTab && !filters.date && !filters.search
              ? 'Aún no hay eventos ni actividades.'
              : 'No hay registros para los filtros seleccionados.'}</p>
        </div> : <>
          {isVisitTab ? visits?.items.map(visit => <article className="reception-row reception-visit-row" key={visit.id}>
            <div className="reception-visit-person">
              {visit.hasPhoto ? <img src={`/api/reception-register/visits/${encodeURIComponent(visit.id)}/photo`} alt="Foto del visitante" loading="lazy" />
                : <span className="reception-photo-placeholder"><Users aria-hidden="true" /></span>}
              <div><span className={`reception-visit-status${visit.departedAt ? ' is-departed' : ''}`}>{visit.departedAt ? 'Salida registrada' : 'En recepción'}</span>
                <h3>{visit.visitor}</h3>{visit.cedula && <p>Cédula · {cedulaText(visit.cedula)}</p>}
                <p className="reception-visit-destination">{[...new Set([visit.organization, visit.department, visit.host].filter(Boolean))].join(' · ')}</p>
                <p className="reception-visit-purpose">{visit.purpose}</p>
              </div>
            </div>
            <div className="reception-visit-time"><strong><History aria-hidden="true" />Entrada</strong><time dateTime={visit.arrivedAt}>{dateText(visit.arrivedAt)}</time><small>{visit.arrivedBy}</small></div>
            <div className="reception-visit-time"><strong><LogOut aria-hidden="true" />Salida</strong>{visit.departedAt
              ? <><time dateTime={visit.departedAt}>{dateText(visit.departedAt)}</time><small>{visit.departedBy}</small></>
              : <small>Pendiente de salida</small>}</div>
            <div className="reception-card-credential">
              <ReceptionQr code={receptionCode('visit', visit.id)}/>
              <button type="button" aria-label={`Imprimir etiqueta de ${visit.visitor}`} onClick={() => openLabel({
                name: visit.visitor, category: badgeLabels[visit.badge ?? 'visitor'] ?? badgeLabels.visitor,
                destination: visit.department || visit.host, destinationTitle: visit.department ? 'Departamento que visita' : 'Destino registrado',
                time: visit.arrivedAt, code: receptionCode('visit', visit.id), kind: 'visit',
              })}>
                <Printer aria-hidden="true"/>Etiqueta
              </button>
            </div>
            <div className="reception-row-actions reception-visit-actions">
              {!visit.departedAt && <button type="button" aria-label={`Registrar salida de ${visit.visitor}`} disabled={!!busy} onClick={() => void registerExit(visit)}>
                <LogOut aria-hidden="true"/>{busy === visit.id ? 'Registrando…' : 'Registrar salida'}
              </button>}
              <button type="button" className="reception-delete-visit" aria-label={`Eliminar visita de ${visit.visitor}`} disabled={!!busy} onClick={() => void deleteVisit(visit)}>
                <Trash2 aria-hidden="true"/>{busy === `delete:${visit.id}` ? 'Eliminando…' : 'Eliminar'}
              </button>
            </div>
          </article>) : attendance && <div className="reception-event-desk">
            <nav className="reception-event-queue" aria-label="Elegir evento">
              <h3>Agenda</h3>
              {events?.items.map(entry => <button type="button" key={entry.id} disabled={!!busy}
                aria-pressed={entry.id === attendance.id} onClick={() => { setSelectedEventId(entry.id); setAttendanceError(''); }}>
                <strong>{entry.title}</strong><time dateTime={entry.startsAt}>{dateText(entry.startsAt)}</time>
              </button>)}
            </nav>
            <label className="reception-event-select">Evento o actividad
              <select value={attendance.id} disabled={!!busy} onChange={event => { setSelectedEventId(event.target.value); setAttendanceError(''); }}>
                {events?.items.map(entry => <option key={entry.id} value={entry.id}>{entry.title} · {dateText(entry.startsAt)}</option>)}
              </select>
            </label>
            <section className="reception-event-detail" key={attendance.id} aria-label="Registro de asistencia">
              <header className="reception-event-name">
                <span className="reception-record-kind">{attendance.kind === 'event' ? 'Evento' : 'Actividad'}</span>
                <h3>{attendance.title}</h3>
                {attendance.concludedAt && <p className="reception-event-concluded">Evento concluido · {dateText(attendance.concludedAt)}</p>}
                <p><CalendarDays aria-hidden="true"/><time dateTime={attendance.startsAt}>{dateText(attendance.startsAt)}</time>
                  {attendance.endsAt && <> a <time dateTime={attendance.endsAt}>{dateText(attendance.endsAt)}</time></>}
                  {attendance.location && <> · {attendance.location}</>}</p>
                {attendance.notes && <p>{attendance.notes}</p>}
                <small>Registró {attendance.recordedBy}{attendance.recordedAt && ` · ${dateText(attendance.recordedAt)}`}</small>
              </header>
              <div className="reception-attendance-summary">
                <dl>
                  <div><dt>Previstos</dt><dd>{attendance.expected ?? '—'}</dd></div>
                  <div><dt>Asistieron</dt><dd>{attendance.attended ?? '—'}</dd></div>
                  <div><dt>No asistieron</dt><dd>{absent(attendance) ?? '—'}</dd></div>
                </dl>
                {attendance.attendanceRecordedAt && <small>Asistencia actualizada por {attendance.attendanceRecordedBy} · {dateText(attendance.attendanceRecordedAt)}</small>}
              </div>
              <ReceptionEventAttendees entry={attendance} onPrint={openLabel} onSaved={updated => {
                setEvents(current => current && { ...current, items: current.items.map(item => item.id === updated.id ? updated : item) });
              }} />
              <footer className="reception-desk-footer">
                <div className="reception-row-actions" aria-label="Reportes de asistencia">
                  <button type="button" disabled={!!busy || attendance.attended == null || attendance.expected == null} onClick={() => void downloadAttendance(attendance, 'xlsx')}>Descargar Excel</button>
                  <button type="button" disabled={!!busy || attendance.attended == null || attendance.expected == null} onClick={() => void downloadAttendance(attendance, 'pdf')}>Descargar PDF</button>
                </div>
                <details className="reception-manual-attendance">
                  <summary>Ajustar total manual</summary>
                  <form key={attendance.attendanceRecordedAt} className="reception-form-grid" onSubmit={saveAttendance}>
                    {attendanceError && <p className="reception-error" role="alert">{attendanceError}</p>}
                    <label>Personas previstas<input name="expected" type="number" min="0" max="1000000" step="1"
                      defaultValue={attendance.expected ?? ''} required /></label>
                    <label>Personas que asistieron<input name="attended" type="number" min="0" max="1000000" step="1"
                      defaultValue={attendance.attended ?? ''} required /></label>
                    <div className="reception-form-actions"><button type="submit" disabled={!!busy}>Guardar total</button></div>
                  </form>
                </details>
              </footer>
            </section>
          </div>}
        </>}
      {(page > 0 || current?.hasMore) && <footer className="reception-pages"><button type="button" disabled={page === 0} onClick={() => setPage(value => value - 1)}>Anterior</button>
        <span>Página {page + 1}</span><button type="button" disabled={!current?.hasMore} onClick={() => setPage(value => value + 1)}>Siguiente</button></footer>}
    </section>
    <dialog ref={labelDialog} className="reception-label-dialog" aria-labelledby="reception-label-title" onClose={() => setLabel(undefined)}>
      {label && <>
        <header className="reception-label-heading">
          <h2 id="reception-label-title">{label.kind === 'event' ? 'Etiqueta de asistente' : 'Etiqueta de visitante'}</h2>
          <small>90 × 50 mm</small>
        </header>
        <iframe ref={labelFrame} title="Vista previa de la etiqueta" srcDoc={labelDocument(label)}
          sandbox="allow-same-origin allow-modals" onLoad={() => setLabelReady(true)} />
        <div className="reception-form-actions">
          <button type="button" onClick={() => labelDialog.current?.close()}>Cerrar</button>
          <button type="button" className="reception-primary" disabled={!labelReady} onClick={() => labelFrame.current?.contentWindow?.print()}>
            <Printer aria-hidden="true"/>Imprimir etiqueta
          </button>
        </div>
      </>}
    </dialog>
  </section>;
}
