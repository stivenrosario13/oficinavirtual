import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Activity, Clock3, LogIn } from "lucide-react";
import { accessTitles, elapsedTime, operationalDate, operationalDateTime, operationalDepartmentLabel, operationalReportTable, rankOperationalAccess, type AccessView, type OperationalMember } from "../../lib/operational-access-reports";
import { exportOperationalTable } from "../../lib/operational-table-export";
import OperationalUserCard from "./OperationalUserCard";

type AuditEvent = { id: string; at: string; action: string; actor?: string; login?: string; module: string; department?: string; reference?: string; detail?: string; resolvedAt?: string; resolvedBy?: string; resolutionNote?: string };
type Props = { members: OperationalMember[]; scope: string; now: number; from: string; to: string; fetcher: typeof fetch; onSessionExpired: () => void; onDownloadUser: (id: string) => void; userPdfBusy: string | null; onOpenReference: (number: number) => void; visibleTicketNumbers: number[]; canResolveErrors?: boolean };
const actionName = (value = "") => value.replaceAll("_", " ").toLocaleLowerCase("es").replace(/^\p{L}/u, letter => letter.toLocaleUpperCase("es"));
const normalized = (value = "") => value.toLocaleLowerCase("es").normalize("NFD").replace(/\p{Mark}/gu, "").trim();
const actionLabels: Record<string, string> = {
  CREATED: "Ticket creado", RESOLVED: "Ticket resuelto", CLOSED: "Ticket cerrado",
  ASSIGNED: "Responsable asignado", REASSIGNED: "Responsable reasignado", ROUTED: "Ticket transferido",
  ESCALATED: "Ticket escalado", SUPERVISOR_ESCALATED: "Escalado a supervisor",
  ESCALATED_TO_SUPERVISOR: "Escalado a supervisor", PENDING: "Marcado como pendiente",
  PROFILE_CREATED: "Auditoría de campo completada",
  SESSION_LOGIN: "Inicio de sesión", SESSION_LOGOUT: "Cierre de sesión",
  API_POST: "Solicitud registrada", API_PUT: "Registro actualizado", API_PATCH: "Cambio aplicado", API_DELETE: "Registro eliminado",
  API_FAILURE: "Error de operación", API_ERROR: "Error de conexión", API_TIMEOUT: "Tiempo de espera agotado",
  INTERFACE_ERROR: "Error de interfaz", ASYNC_ERROR: "Error en segundo plano",
};
const moduleLabels: Record<string, string> = { SUPPORT: "Soporte y tickets", FIELD_AUDIT: "Auditoría de campo", WAREHOUSE: "Almacén", DOCUMENT: "Documentos", FINDING: "Hallazgos", WORKSHOP: "Taller", SESSION: "Acceso al sistema", PORTAL_OPERATION: "Operación del sistema", SYSTEM_AUDIT: "Registro de auditoría", OPERATION_ERROR: "Error operativo" };

function AuditDialog({ title, subtitle, close, children }: { title: string; subtitle: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return <dialog ref={ref} className="operational-audit-dialog" aria-labelledby="operational-dialog-title" onClose={close}>
    <header>
      <div><h2 id="operational-dialog-title">{title}</h2><p>{subtitle}</p></div>
      <button type="button" onClick={() => ref.current?.close()}>Cerrar</button>
    </header>
    <div className="operational-dialog-content">{children}</div>
  </dialog>;
}

type ErrorStatus = "pending" | "resolved";
type LoadAuditPage = (cancel: AbortController, from: string, to: string, offset: number, userId?: string, errorStatus?: ErrorStatus, limit?: number) => Promise<AuditEvent[]>;
function AuditMovements({ user, from, to, load, close, onOpenReference, visibleTicketNumbers, saveResolution }: Pick<Props, "from" | "to" | "onOpenReference" | "visibleTicketNumbers"> & {
  user?: { id: string; name: string }; load: LoadAuditPage; close: () => void;
  saveResolution?: (id: string, resolved: boolean, note: string) => Promise<void>;
}) {
  const [errorsOnly, setErrorsOnly] = useState(!user);
  const [errorStatus, setErrorStatus] = useState<ErrorStatus>("pending");
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [entries, setEntries] = useState<AuditEvent[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState("");
  const [resolution, setResolution] = useState<{ id: string; resolved: boolean } | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const userId = user?.id;
  const pageSize = 25;
  useEffect(() => {
    const cancel = new AbortController();
    setBusy(true);
    setEntries([]);
    setError("");
    setSelected("");
    void load(cancel, from, to, page * pageSize, userId, errorsOnly ? errorStatus : undefined, pageSize).then(result => {
      if (!cancel.signal.aborted) setEntries(result);
    }).catch(cause => {
      if (!cancel.signal.aborted) setError(cause instanceof Error ? cause.message : "No se pudo consultar la auditoría.");
    }).finally(() => {
      if (!cancel.signal.aborted) setBusy(false);
    });
    return () => cancel.abort();
  }, [load, from, to, page, userId, errorsOnly, errorStatus, refresh]);

  const changeStatus = async () => {
    if (!resolution || !saveResolution || saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await saveResolution(resolution.id, resolution.resolved, note.trim());
      setNotice(resolution.resolved ? "Error marcado como solucionado." : "Error devuelto a pendientes.");
      setResolution(null);
      setPage(0);
      setRefresh(value => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar el estado del error.");
    } finally { setSaving(false); }
  };

  return <AuditDialog title={user ? `Movimientos de ${user.name}` : "Errores operativos"}
    subtitle={`${dayLabel(from)} al ${dayLabel(to)} · Hora de Santo Domingo`} close={close}>
    <div className="operational-report-controls operational-dialog-actions">
      {user && <button type="button" aria-pressed={errorsOnly} disabled={saving} onClick={() => { setErrorsOnly(!errorsOnly); setPage(0); setResolution(null); }}>Solo errores</button>}
      {errorsOnly && <div className="operational-report-controls" role="group" aria-label="Estado del error">
        <button type="button" aria-pressed={errorStatus === "pending"} disabled={saving} onClick={() => { setErrorStatus("pending"); setPage(0); setResolution(null); }}>Pendientes</button>
        <button type="button" aria-pressed={errorStatus === "resolved"} disabled={saving} onClick={() => { setErrorStatus("resolved"); setPage(0); setResolution(null); }}>Solucionados</button>
      </div>}
      <button type="button" disabled={busy || saving} onClick={() => { setRefresh(refresh + 1); setPage(0); setResolution(null); }}>Actualizar</button>
    </div>
    {notice && <p role="status">{notice}</p>}
    {busy && <p role="status">Consultando {errorsOnly ? "errores" : "movimientos"}…</p>}
    {error && <p role="alert">{error}</p>}
    {!busy && !error && entries.length === 0 && <p>{errorsOnly ? `Sin errores ${errorStatus === "resolved" ? "solucionados" : "pendientes"} en este período.` : "Sin movimientos registrados en este período."}</p>}
    {entries.length > 0 && <div className="operational-dialog-ledger">
      {entries.slice(0, pageSize).map(event => {
        const action = event.action.toUpperCase();
        const module = event.module.toUpperCase();
        const isError = module === "OPERATION_ERROR";
        const ticket = module === "SUPPORT" && /^#\d+$/.test(event.reference || "") ? Number(event.reference?.slice(1)) : 0;
        const label = (module === "SUPPORT" || module === "SESSION" || module === "PORTAL_OPERATION" || isError || action === "PROFILE_CREATED")
          ? actionLabels[action] : undefined;
        const markable = isError && saveResolution && /^operation-error:\d+$/.test(event.id);
        return <article className={`operational-dialog-event${isError ? event.resolvedAt ? " is-resolved" : " is-error" : ""}`} key={event.id}>
          <div><small>{moduleLabels[module] || actionName(event.module)}</small><h3>{label || actionName(event.action)}</h3>
            <p>{event.actor || event.login || user?.name || "Sistema"} · {operationalDepartmentLabel(event.department)}</p></div>
          <time dateTime={event.at}>{operationalDateTime(event.at)}</time>
          {event.reference && <p className="operational-event-reference">{event.reference}</p>}
          {isError ? <div className="operational-event-detail">
            <p>{event.detail || "Sin detalle registrado."}</p>
            {event.resolvedAt && <p>Solucionado el {operationalDateTime(event.resolvedAt)}{event.resolvedBy ? ` · ${event.resolvedBy}` : ""}</p>}
            {event.resolutionNote && <p>{event.resolutionNote}</p>}
            {markable && (resolution?.id === event.id ? <form className="operational-report-controls" onSubmit={event => { event.preventDefault(); void changeStatus(); }}>
              {resolution.resolved && <label>Nota de la solución (opcional)<input maxLength={300} value={note} required={false} onChange={event => setNote(event.target.value)} /></label>}
              <button type="submit" disabled={saving}>Confirmar {resolution.resolved ? "solución" : "reapertura"}</button>
              <button type="button" disabled={saving} onClick={() => setResolution(null)}>Cancelar</button>
            </form> : <button type="button" disabled={saving} onClick={() => { setResolution({ id: event.id, resolved: !event.resolvedAt }); setNote(""); }}>
              {event.resolvedAt ? "Volver a pendiente" : "Marcar como solucionado"}
            </button>)}
          </div> :
            <button type="button" aria-expanded={selected === event.id} onClick={() => setSelected(selected === event.id ? "" : event.id)}>{selected === event.id ? "Ocultar detalle" : "Ver detalle"}</button>}
          {!isError && selected === event.id && <div className="operational-event-detail"><p>{event.detail || "Sin comentario registrado."}</p>
            {ticket > 0 && visibleTicketNumbers.includes(ticket) && <button type="button" onClick={() => { close(); onOpenReference(ticket); }}>Abrir ticket completo</button>}
          </div>}
        </article>;
      })}
    </div>}
    {(page > 0 || entries.length > pageSize) && <div className="operational-report-controls">
      <button type="button" disabled={busy || saving || page === 0} onClick={() => { setPage(page - 1); setResolution(null); }}>Anterior</button>
      <span>Página {page + 1}</span>
      <button type="button" disabled={busy || saving || entries.length <= pageSize} onClick={() => { setPage(page + 1); setResolution(null); }}>Siguiente</button>
    </div>}
  </AuditDialog>;
}

type AccessDay = { date: string; loginCount: number; connectedSeconds?: number; firstLoginAt?: string; lastLoginAt?: string; lastSeenAt?: string };
const dailyHeadings = ["Fecha", "Entradas", "Primer inicio", "Último inicio", "Última señal", "Tiempo conectado"];
const dayLabel = (day: string) => day.split("-").reverse().join("/");

function DailyAccess({ user, scope, now, fetcher, onSessionExpired }: Pick<Props, "scope" | "now" | "fetcher" | "onSessionExpired"> & { user: { id: string; name: string } }) {
  const today = operationalDate(now);
  const [range, setRange] = useState(() => ({ from: operationalDate(now - 6 * 86400000), to: today }));
  const [loaded, setLoaded] = useState<{ rows: AccessDay[]; from: string; to: string } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const load = async () => {
    const cancel = new AbortController();
    request.current?.abort();
    request.current = cancel;
    setLoading(true);
    setError("");
    setLoaded(null);
    try {
      const params = new URLSearchParams({ area: scope, userId: user.id, ...range });
      const response = await fetcher(`/api/department-audit/daily-access?${params}`, { signal: cancel.signal, cache: "no-store" });
      if (response.status === 401) onSessionExpired();
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || "No se pudo consultar el historial de conexiones.");
      }
      const rows = await response.json();
      if (!cancel.signal.aborted) setLoaded({ rows, ...range });
    } catch (cause) {
      if (!cancel.signal.aborted) setError(cause instanceof Error ? cause.message : "No se pudo consultar el historial de conexiones.");
    } finally {
      if (!cancel.signal.aborted) setLoading(false);
    }
  };
  const rows = loaded?.rows.map(day => [dayLabel(day.date), day.loginCount, operationalDateTime(day.firstLoginAt), operationalDateTime(day.lastLoginAt),
    operationalDateTime(day.lastSeenAt), day.connectedSeconds == null ? "Sin tiempo registrado" : elapsedTime(day.connectedSeconds)]) ?? [];
  const download = async (format: "xlsx" | "pdf") => {
    if (!loaded) return;
    setError("");
    try {
      await exportOperationalTable({
        title: `Conexiones diarias · ${user.name}`,
        subtitle: `${dayLabel(loaded.from)} al ${dayLabel(loaded.to)} · Hora de Santo Domingo`,
        filename: `Conexiones_${loaded.from}_${loaded.to}`,
        headings: dailyHeadings, widths: [17, 12, 25, 25, 25, 25], rows,
      }, format);
    } catch { setError("No se pudo generar el informe de conexiones."); }
  };
  return <section className="operational-report-history" aria-label={`Conexiones diarias de ${user.name}`}>
    <h3>Conexiones por día</h3>
    <p>Hasta 31 días · Hora de Santo Domingo. El tiempo se mide entre señales registradas del navegador.</p>
    <form className="operational-report-controls" onSubmit={event => { event.preventDefault(); void load(); }}>
      <label>Desde<input type="date" required max={range.to || today} value={range.from} onChange={e => setRange({ ...range, from: e.target.value })} /></label>
      <label>Hasta<input type="date" required min={range.from} max={today} value={range.to} onChange={e => setRange({ ...range, to: e.target.value })} /></label>
      <button type="submit" disabled={loading}>{loading ? "Consultando…" : "Consultar conexiones"}</button>
      {loaded && <Fragment><button type="button" onClick={() => void download("xlsx")}>Conexiones en Excel</button><button type="button" onClick={() => void download("pdf")}>Conexiones en PDF</button></Fragment>}
    </form>
    {error && <p role="alert">{error}</p>}
    {loaded && <Fragment><p aria-live="polite">{dayLabel(loaded.from)} al {dayLabel(loaded.to)}</p><div className="operational-report-scroll">
      <table><thead><tr>{dailyHeadings.map(heading => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
        <tbody>{rows.map(values => <tr key={values[0]}>{values.map((value, index) => <td key={dailyHeadings[index]}>{value}</td>)}</tr>)}</tbody>
      </table></div></Fragment>}
  </section>;
}

export default function OperationalAccessReports({ members, scope, now, from, to, fetcher, onSessionExpired, onDownloadUser, userPdfBusy, onOpenReference, visibleTicketNumbers, canResolveErrors }: Props) {
  const [view, setView] = useState<AccessView>("directory");
  const [layout, setLayout] = useState<"list" | "grid">("list");
  const [dialog, setDialog] = useState<{ kind: "profile" | "movements"; id: string } | { kind: "errors" } | null>(null);
  const [presence, setPresence] = useState("");
  const [days, setDays] = useState(7);
  const [role, setRole] = useState("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(25);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const directory = useMemo(() => new Map(members.map(member => [member.id, member])), [members]);
  const rankings = useMemo(() => rankOperationalAccess(members, now, days), [members, now, days]);
  const active = rankings.directory.filter(user => user.presence === "online").length;
  const idle = rankings.directory.filter(user => user.presence === "idle").length;
  const offline = rankings.directory.filter(user => user.presence === "offline").length;
  const never = rankings.directory.filter(user => user.presence === "never").length;
  const roles = [...new Set(rankings.directory.map(user => user.role))].sort((a, b) => a.localeCompare(b, "es"));
  const users = rankings[view].filter(user => (!role || user.role === role) &&
    (view !== "directory" || !presence || (presence === "connected" ? ["online", "idle"].includes(user.presence) : user.presence === presence)) &&
    normalized(`${user.name} ${user.email} ${user.department}`).includes(normalized(query)));
  const table = operationalReportTable(users, view);
  const area = scope === "ALL" ? "Todos los departamentos" : operationalDepartmentLabel(scope);
  const criteria = view === "directory" ? "Cuentas conectadas primero"
    : view === "connections" ? "Ordenado por inicios de sesión registrados"
    : `Sin acceso registrado o desconectado desde hace ${days} ${days === 1 ? "día" : "días"} o más`;
  const updated = operationalDateTime(new Date(now).toISOString());
  const validRange = !!from && !!to && from <= to;
  const run = async (status: string, operation: () => Promise<void>) => {
    setBusy(status);
    setError("");
    try { await operation(); }
    catch (cause) {
      if (!(cause instanceof Error && cause.name === "AbortError")) {
        setError(cause instanceof Error ? cause.message : "No se pudo completar la consulta.");
      }
    } finally { setBusy(""); }
  };
  const download = (format: "xlsx" | "pdf") => run("Preparando informe…", () => exportOperationalTable({
    ...table,
    title: `Auditoría operativa · ${accessTitles[view]}`,
    subtitle: `${area} · ${criteria} · Corte: ${updated}${role ? ` · Perfil: ${role}` : ""}`,
    filename: view === "directory" ? "Auditoria_todos_los_usuarios" : view === "connections" ? "Auditoria_mas_conexiones" : "Auditoria_sin_acceso_reciente",
    widths: view === "absence" ? [9, 30, 35, 22, 23, 26, 28, 30] : [9, 27, 34, 23, 20, 24, 24, 18, 16, 18, 18],
  }, format));
  const expiry = useRef(onSessionExpired);
  expiry.current = onSessionExpired;
  const getEventsPage: LoadAuditPage = useCallback(async (cancel, start, end, offset, userId, errorStatus, limit = 200) => {
    const parameters = new URLSearchParams({ from: start, to: end, area: scope, offset: String(offset), limit: String(limit) });
    if (userId) parameters.set("userId", userId);
    if (errorStatus) { parameters.set("mode", "errors"); parameters.set("status", errorStatus); }
    const response = await fetcher(`/api/department-audit?${parameters}`, { cache: "no-store", signal: cancel.signal });
    if (response.status === 401) expiry.current();
    const payload = await response.json();
    if (!response.ok || !Array.isArray(payload)) throw new Error(payload?.error || "No se pudo consultar el historial de movimientos.");
    return payload;
  }, [scope, fetcher]);
  const saveResolution = async (id: string, resolved: boolean, note: string) => {
    const response = await fetcher(`/api/operational-errors/${id.slice("operation-error:".length)}/resolution`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ resolved, note }),
    });
    if (response.status === 401) expiry.current();
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(body?.error || "No se pudo guardar el estado del error.");
    }
  };
  const getEvents = async () => {
    const cancel = new AbortController();
    controller.current = cancel;
    const result: AuditEvent[] = [];
    for (let offset = 0; offset <= 1_000_000; offset += 200) {
      const payload = await getEventsPage(cancel, from, to, offset);
      result.push(...payload.slice(0, 200));
      if (payload.length <= 200) return result;
    }
    throw new Error("Selecciona un período más corto para exportar todos los movimientos.");
  };
  const downloadActivity = () => run("Preparando movimientos…", async () => {
    const events = await getEvents();
    await exportOperationalTable({
      title: "Auditoría operativa · Movimientos registrados",
      subtitle: `${area} · ${from} al ${to}`,
      filename: `Auditoria_movimientos_${from}_${to}`,
      headings: ["Fecha y hora", "Usuario", "Acción", "Módulo", "Departamento", "Referencia", "Detalle"],
      widths: [23, 30, 24, 22, 22, 26, 68],
      rows: events.map(event => [operationalDateTime(event.at), event.actor || event.login || "Sistema", actionName(event.action),
        actionName(event.module), operationalDepartmentLabel(event.department), event.reference || "—", event.detail || "—"]),
    }, "xlsx");
  });

  const selectedUser = dialog && "id" in dialog ? rankings.directory.find(user => user.id === dialog.id) : undefined;
  const selectedMember = selectedUser && directory.get(selectedUser.id);
  const userActions = (id: string) => <div className="operational-row-actions">
    <button type="button" aria-haspopup="dialog" onClick={() => setDialog({ kind: "profile", id })}>Ver ficha</button>
    <button type="button" aria-haspopup="dialog" disabled={!validRange} onClick={() => setDialog({ kind: "movements", id })}>Ver movimientos</button>
  </div>;

  return (
    <section className="operational-access-reports" aria-label="Reportes de acceso y actividad">
      <header className="operational-access-header">
        <h2>Acceso y actividad de usuarios</h2>
        <p>{area} · {directory.size} cuentas · Hora de Santo Domingo</p>
      </header>
      <dl className="operational-presence-overview">
        <div><dt>Conectados ahora</dt><dd>{active + idle}</dd><small>{active} activos · {idle} sin actividad</small></div>
        <div><dt>Desconectados</dt><dd>{offline}</dd></div>
        <div><dt>Sin acceso registrado</dt><dd>{never}</dd></div>
        <div><dt>Cuentas desactivadas</dt><dd>{directory.size - active - idle - offline - never}</dd></div>
      </dl>
      <div className="operational-report-controls" role="group" aria-label="Tipo de reporte">
        {(["directory", "connections", "absence"] as const).map(option => (
          <button type="button" key={option} aria-pressed={view === option} onClick={() => { setView(option); setLimit(option === "directory" ? 25 : 10); }}>{accessTitles[option]}</button>
        ))}
      </div>
      <p>{criteria}. {users.length} resultados.</p>
      <div className="operational-report-controls">
        <label>Buscar usuario<input type="search" value={query} onChange={event => { setQuery(event.target.value); setLimit(view === "directory" ? 25 : 10); }} /></label>
        <label>Perfil<select value={role} onChange={event => { setRole(event.target.value); setLimit(view === "directory" ? 25 : 10); }}>
          <option value="">Todos los perfiles</option>
          {roles.map(value => <option key={value}>{value}</option>)}
        </select></label>
        {view === "directory" && <label>Estado<select aria-label="Estado de conexión" value={presence} onChange={event => { setPresence(event.target.value); setLimit(25); }}>
          <option value="">Todos los estados</option>
          <option value="connected">Conectados</option>
          <option value="offline">Desconectados</option>
          <option value="never">Sin acceso registrado</option>
          <option value="disabled">Cuentas desactivadas</option>
        </select></label>}
        {view === "absence" && <label>Días sin conexión<select value={days} onChange={event => { setDays(Number(event.target.value)); setLimit(10); }}>
          {[1, 7, 15, 30, 60].map(value => <option key={value} value={value}>{value} días o más</option>)}
        </select></label>}
        <button type="button" disabled={!!busy || !users.length} onClick={() => void download("xlsx")}>Exportar informe a Excel</button>
        <button type="button" disabled={!!busy || !users.length} onClick={() => void download("pdf")}>Exportar informe a PDF</button>
        <button type="button" className="operational-errors-trigger" aria-haspopup="dialog" disabled={!validRange} onClick={() => setDialog({ kind: "errors" })}>Ver errores operativos</button>
      </div>
      <div className="operational-report-controls" role="group" aria-label="Vista de usuarios">
        <button type="button" aria-pressed={layout === "list"} onClick={() => setLayout("list")}>Lista</button>
        <button type="button" aria-pressed={layout === "grid"} onClick={() => setLayout("grid")}>Cuadrícula</button>
      </div>
      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert">{error}</p>}
      {users.length > 0 ? (layout === "grid" ? <div className="queue-user-grid">
        {users.slice(0, limit).map((user, index) => {
          const member = directory.get(user.id);
          return <OperationalUserCard key={user.id} name={user.name} email={user.email}
            area={user.department === user.role ? user.department : `${user.department} · ${user.role}`}
            presence={user.presence}
            metrics={[
              { label: "Entradas hoy", value: user.today },
              { label: "Conectado hoy", value: user.todaySeconds == null ? "—" : elapsedTime(user.todaySeconds) },
              { label: "Entradas históricas", value: user.connections },
            ]}
            details={[
              { label: "Última conexión", value: user.lastSeen === null ? "Sin fecha" : operationalDateTime(new Date(user.lastSeen).toISOString()), icon: <LogIn aria-hidden="true" /> },
              { label: "Última actividad", value: operationalDateTime(member?.lastActivityAt), icon: <Activity aria-hidden="true" /> },
              { label: "Tiempo sin conexión", value: user.offlineSeconds === null ? (user.knownAccess ? "—" : "Sin acceso registrado") : elapsedTime(user.offlineSeconds), icon: <Clock3 aria-hidden="true" /> },
              { label: "Tickets activos / creados / resueltos", value: `${member?.active ?? "—"} / ${member?.created ?? "—"} / ${member?.resolved ?? "—"}` },
              ...(view === "directory" ? [] : [{ label: "Puesto", value: index + 1 }]),
            ]}
          >
            {userActions(user.id)}
          </OperationalUserCard>;
        })}
      </div> : <div className="operational-report-scroll operational-user-directory">
        <table>
          <thead><tr>{table.headings.map(heading => <th key={heading} scope="col">{heading}</th>)}<th scope="col">Actividad</th></tr></thead>
          <tbody>{table.rows.slice(0, limit).map((values, index) => {
            const user = users[index];
            return <tr key={user.id}>
              {values.map((value, column) => <td key={column} data-label={table.headings[column]}>{column === 5
                ? <span className={`operational-user-status status-${user.presence}`}>{value}</span> : value}</td>)}
              <td>{userActions(user.id)}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>) : <p>No hay registros disponibles con estos filtros.</p>}
      {users.length > limit && <button type="button" onClick={() => setLimit(limit + 20)}>Ver otros usuarios</button>}
      <div className="operational-report-controls operational-report-movements">
        <p>Movimientos registrados · {validRange ? `${from} al ${to}` : "Selecciona el período en los controles de auditoría."}</p>
        <button type="button" disabled={!!busy || !validRange} onClick={() => void downloadActivity()}>Exportar movimientos a Excel</button>
      </div>
      {dialog?.kind === "profile" && selectedUser && selectedMember && <AuditDialog title={`Ficha de ${selectedUser.name}`}
        subtitle={`${selectedUser.role} · ${selectedUser.department} · ${selectedUser.email}`} close={() => setDialog(null)}>
        <dl className="operational-user-facts">
          <div><dt>Estado</dt><dd>{selectedUser.accessState}</dd></div>
          <div><dt>Último inicio</dt><dd>{operationalDateTime(selectedMember.lastLoginAt)}</dd></div>
          <div><dt>Última actividad</dt><dd>{operationalDateTime(selectedMember.lastActivityAt)}</dd></div>
          <div><dt>Tiempo sin actividad</dt><dd>{selectedMember.inactiveSeconds == null ? "—" : elapsedTime(selectedMember.inactiveSeconds)}</dd></div>
          <div><dt>Tickets activos / creados / resueltos</dt><dd>{selectedMember.active ?? "—"} / {selectedMember.created ?? "—"} / {selectedMember.resolved ?? "—"}</dd></div>
          <div><dt>Auditorías completadas</dt><dd>{selectedMember.auditsCompleted ?? "—"}</dd></div>
          <div><dt>Movimientos en esta página</dt><dd>{selectedMember.movements ?? "—"}</dd></div>
          <div><dt>Agencias completadas / pendientes</dt><dd>{selectedMember.agenciesCompleted ?? "—"} / {selectedMember.agenciesPending ?? "—"}</dd></div>
        </dl>
        {selectedMember.isActive !== false && <button type="button" disabled={userPdfBusy !== null} onClick={() => onDownloadUser(selectedUser.id)}>
          {userPdfBusy === selectedUser.id ? "Preparando expediente…" : "Descargar PDF completo"}
        </button>}
        <DailyAccess user={selectedUser} scope={scope} now={now} fetcher={fetcher} onSessionExpired={onSessionExpired} />
      </AuditDialog>}
      {(dialog?.kind === "errors" || (dialog?.kind === "movements" && selectedUser)) && <AuditMovements
        key={dialog.kind === "errors" ? "errors" : selectedUser?.id}
        user={dialog.kind === "errors" ? undefined : selectedUser} from={from} to={to} load={getEventsPage}
        close={() => setDialog(null)} onOpenReference={onOpenReference} visibleTicketNumbers={visibleTicketNumbers}
        saveResolution={canResolveErrors ? saveResolution : undefined} />}
    </section>
  );
}
