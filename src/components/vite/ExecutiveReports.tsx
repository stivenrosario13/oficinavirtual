import { useEffect, useMemo, useState } from "react";
import { BarChart3, Building2, CalendarDays, Download, FileText, Globe2, LoaderCircle, RefreshCw, Wrench } from "lucide-react";
import { apiFetch as fetch } from "@/lib/api-fetch";
import { downloadDocument, realLogoData } from "./institutionalDocumentAssets";
import { buildExecutiveReportPdf } from "./executiveReportPdf";
import { buildExecutiveSectionPdf, type ExecutivePdfSection } from "./executiveSectionPdf";
import {agentReportRange} from "@/lib/call-center-report";
import {exportIncidentTicketsExcel,exportIncidentTicketsPdf,incidentTicketCells,incidentTicketGroups,incidentTicketHeaders,type IncidentTicketReportRow} from "@/lib/incident-ticket-report";
import "./executiveReports.css";
import "./executiveReportsRange.css";
import "./executiveAreaTheme.css";
import ExecutiveFindingsDisclosure from "./ExecutiveFindingsDisclosure";
import ExecutiveWarehouseAgencyReport from "./ExecutiveWarehouseAgencyReport";

export type ExecutiveReport = {
  period: string; fromUtc: string; toUtc: string; generatedUtc: string;
  tickets: { area: string; team: string; status: string; total: number }[];
  findings: { area: string; team: string; status: string; total: number }[];
  findingPeople: { role: string; person: string; department: string; status: string; total: number }[];
  findingDetails: { id: string; agencyCode: string; agency: string; group: string; department: string; title: string; detail: string; priority: string; status: string; diagnosis?: string; solution?: string; verification?: string; recommendations?: string; createdAt: string; resolvedAt?: string; resolutionMinutes?: number; resolvedBy?: string; assignedTechnician?: string; supervisor: string; evidenceCount: number; address: string; findingKey?: string; sourceQuestion?: string; sourceAnswer?: string; triggerReason?: string }[];
  warehouse: { department: string; status: string; total: number }[];
  workshop: { department: string; status: string; equipment: number; movements: number }[];
  auditGroups: { group: string; total: number; completed: number; pending: number; review: number; completedInPeriod: number }[];
  agencies: { code: string; agency: string; group: string; status: string; completedAt?: string; submittedBy?: string }[];
  incidentTickets: IncidentTicketReportRow[];
};
type Metric = { key: string; label: string; value: number };
const sum = (rows: { total: number }[]) => rows.reduce((total, row) => total + row.total, 0);
const solved = (rows: { status: string; total: number }[]) => rows.filter(row => ["RESOLVED", "CLOSED"].includes(row.status)).reduce((total, row) => total + row.total, 0);
const labels: Record<string, string> = { TECHNOLOGY: "Tecnología", GENERAL_SERVICES: "Servicios Generales", HUMAN_RESOURCES: "Recursos Humanos", ADMINISTRATIVE: "Administración", COMMUNICATION: "Comunicación", COMMERCIALIZATION: "Comercialización", TREASURY: "Tesorería", ACCOUNTING: "Contabilidad", GENERAL_AUDIT: "Auditoría General", VAULT: "Bóveda", CASHIER: "Caja", WAREHOUSE: "Almacén", WORKSHOP: "Taller", CALL_CENTER: "Call Center", TECHNICAL_FAILURE: "Avería Técnica", TECHNICIANS: "Técnicos", GENERAL: "Otros soportes", SUPERVISOR: "Supervisores", TECNICO: "Técnicos", SOPORTE: "Soportes", OPEN: "Abiertos", IN_PROGRESS: "En proceso", PENDING: "Pendientes", RESOLVED: "Resueltos", CLOSED: "Cerrados", REVIEW_REQUIRED: "En revisión", pending: "Pendientes", received: "Recibidas", approved: "Autorizadas", rejected: "Rechazadas" };
const departmentKey = (value: string) => { const key = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase().replaceAll(" ", "_"); return ({ TECNOLOGIA: "TECHNOLOGY", SERVICIOS_GENERALES: "GENERAL_SERVICES", RECURSOS_HUMANOS: "HUMAN_RESOURCES", ADMINISTRACION: "ADMINISTRATIVE", COMUNICACION: "COMMUNICATION", COMERCIALIZACION: "COMMERCIALIZATION", TESORERIA: "TREASURY", CONTABILIDAD: "ACCOUNTING", AUDITORIA_GENERAL: "GENERAL_AUDIT", BOVEDA: "VAULT", CAJA: "CASHIER", ALMACEN: "WAREHOUSE", TALLER: "WORKSHOP" } as Record<string, string>)[key] || key; };
const label = (value: string) => labels[departmentKey(value)] || labels[value] || value.replaceAll("_", " ");
const safeName = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
const today = () => new Date().toISOString().slice(0, 10);




export default function ExecutiveReports() {
  const [report, setReport] = useState<ExecutiveReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState("");
  const [error, setError] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState(today());
  const load = async (selectedFrom=from,selectedTo=to) => {
    if (selectedFrom && selectedTo && selectedFrom > selectedTo) { setError("La fecha Desde no puede ser posterior a la fecha Hasta."); return; }
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams(); if (selectedFrom) params.set("from", selectedFrom); if (selectedTo) params.set("to", selectedTo);
      const response = await fetch(`/api/executive-report${params.size ? `?${params}` : ""}`, { credentials: "same-origin", cache: "no-store" });
      const body = await response.json(); if (!response.ok) throw Error(body.error || "No se pudo preparar el reporte global."); setReport(body);
    } catch (reason) { setError((reason as Error).message); } finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  const applyQuickRange=(days:1|7|15|30)=>{const range=agentReportRange(today(),days);setFrom(range.from);setTo(range.to);void load(range.from,range.to)};

  const metrics = useMemo<Metric[]>(() => report ? [
    { key: "tickets", label: "Tickets registrados", value: sum(report.tickets) }, { key: "solved", label: "Casos solucionados", value: solved(report.tickets) },
    { key: "findings", label: "Hallazgos registrados", value: sum(report.findings) }, { key: "warehouse", label: "Solicitudes de Almacén", value: sum(report.warehouse) },
    { key: "workshop", label: "Movimientos de Taller", value: (report.workshop || []).reduce((total, row) => total + row.movements, 0) },
    { key: "completed", label: "Agencias completadas", value: report.agencies.filter(row => row.status === "COMPLETED").length },
    { key: "pending", label: "Agencias pendientes", value: report.agencies.filter(row => row.status === "PENDING").length },
    { key: "review", label: "En revisión", value: report.agencies.filter(row => row.status === "REVIEW_REQUIRED").length },
  ] : [], [report]);
  const departments = useMemo(() => { if (!report) return []; const keys = new Set<string>(); report.tickets.forEach(row => keys.add(departmentKey(row.area))); report.findings.forEach(row => keys.add(departmentKey(row.area))); report.findingPeople.forEach(row => keys.add(departmentKey(row.department))); report.warehouse.forEach(row => keys.add(departmentKey(row.department))); (report.workshop || []).forEach(row => keys.add(departmentKey(row.department))); return [...keys].filter(Boolean).sort((a, b) => label(a).localeCompare(label(b), "es")); }, [report]);
  const areaTotals = useMemo(() => { if (!report) return []; const totals = new Map<string, number>(); report.tickets.forEach(row => { const key = departmentKey(row.area); totals.set(key, (totals.get(key) || 0) + row.total); }); const workshopMovements = (report.workshop || []).reduce((total, row) => total + row.movements, 0); totals.set("WORKSHOP", (totals.get("WORKSHOP") || 0) + workshopMovements); return [...totals].filter(([key]) => !!key).map(([key, value]) => ({ key, label: label(key), value })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, "es")); }, [report]);
  const maximumAreaTotal = Math.max(1, ...areaTotals.map(row => row.value));
  const incidentGroups=useMemo(()=>incidentTicketGroups(report?.incidentTickets||[]),[report]);

  const periodText = report ? `${from ? new Date(`${from}T12:00:00`).toLocaleDateString("es-DO") : "Primer registro"} — ${new Date(report.toUtc).toLocaleDateString("es-DO", { timeZone: "America/Santo_Domingo" })}` : "";
  const downloadGlobal = async () => { if (!report || downloading) return; setDownloading("global"); setError(""); try { downloadDocument(await buildExecutiveReportPdf(report, await realLogoData()), `Reporte-ejecutivo-Global-${from || "inicio"}-${to || today()}.pdf`); } catch (reason) { setError((reason as Error).message); } finally { setDownloading(""); } };
  const downloadIncidents=async(kind:'excel'|'pdf')=>{if(!report||downloading)return;setDownloading(`incidents-${kind}`);setError('');try{await(kind==='excel'?exportIncidentTicketsExcel:exportIncidentTicketsPdf)(report.incidentTickets||[],from||report.fromUtc.slice(0,10),to||report.toUtc.slice(0,10))}catch(reason){setError((reason as Error).message)}finally{setDownloading('')}};
  const downloadSection = async (key: string, section: ExecutivePdfSection) => { if (!report || downloading) return; setDownloading(key); setError(""); try { downloadDocument(await buildExecutiveSectionPdf(section, await realLogoData()), `${safeName(section.title)}-${from || "inicio"}-${to || today()}.pdf`); } catch (reason) { setError((reason as Error).message); } finally { setDownloading(""); } };
  const metricPdf = (metric: Metric): ExecutivePdfSection => ({ title: metric.label, subtitle: "Indicador ejecutivo individual", period: periodText, metrics: [{ label: metric.label, value: metric.value }] });
  const departmentPdf = (department: string): ExecutivePdfSection => {
    if (!report) return { title: label(department), subtitle: "Departamento", period: periodText };
    const tickets = report.tickets.filter(row => departmentKey(row.area) === department), findings = report.findings.filter(row => departmentKey(row.area) === department), warehouse = report.warehouse.filter(row => departmentKey(row.department) === department), workshop = (report.workshop || []).filter(row => departmentKey(row.department) === department);
    return { title: `Departamento · ${label(department)}`, subtitle: "Reporte ejecutivo individual", period: periodText,
      metrics: [{ label: "Tickets", value: sum(tickets) }, { label: "Solucionados", value: solved(tickets) }, { label: "Hallazgos", value: sum(findings) }, { label: "Almacén", value: sum(warehouse) }, { label: "Taller", value: workshop.reduce((total, row) => total + row.movements, 0) }],
      columns: ["Origen", "Equipo / estado", "Estado", "Cantidad"], rows: [...tickets.map(row => ["Tickets", label(row.team), label(row.status), String(row.total)]), ...findings.map(row => ["Hallazgos", label(row.team), label(row.status), String(row.total)]), ...warehouse.map(row => ["Almacén", "Solicitudes", label(row.status), String(row.total)]), ...workshop.map(row => ["Taller", `${row.equipment} equipos`, label(row.status), String(row.movements)])] };
  };
  const auditGroupPdf = (group: ExecutiveReport["auditGroups"][number]): ExecutivePdfSection => ({
    title: `Auditorías · ${group.group}`,
    subtitle: "Reporte individual del grupo",
    period: periodText,
    metrics: [{ label: "Agencias", value: group.total }, { label: "Completadas", value: group.completed }, { label: "Pendientes", value: group.pending }, { label: "En revisión", value: group.review }],
    columns: ["Código", "Agencia", "Estado", "Fecha", "Realizada por"],
    rows: report?.agencies.filter(row => row.group === group.group).map(row => [row.code, row.agency, label(row.status), row.completedAt ? new Date(row.completedAt).toLocaleDateString("es-DO", { timeZone: "America/Santo_Domingo" }) : "—", row.submittedBy || "—"]) || [],
  });


  return <section className="executive-reports">
    <header><div><small>ADMINISTRADOR PRINCIPAL · CONSOLIDADO GLOBAL</small><h2>Reporte ejecutivo global</h2><p>Consulta por rango de fechas y descarga cada resultado de manera individual.</p></div><button className="executive-download" disabled={!report || loading || !!downloading} onClick={() => void downloadGlobal()}>{downloading === "global" ? <LoaderCircle className="spin" /> : <Download />}{downloading === "global" ? "Generando PDF…" : "Descargar PDF global"}</button></header>
    <nav className="executive-date-toolbar" aria-label="Rango del reporte"><span className="executive-global-scope"><Globe2 /> {periodText || "Preparando período"}</span><div className="executive-quick-ranges">{([[1,'Diario'],[7,'7 días'],[15,'15 días'],[30,'30 días']] as const).map(([days,text])=><button key={days} disabled={loading} onClick={()=>applyQuickRange(days)}>{text}</button>)}</div><label><span><CalendarDays /> Desde</span><input type="date" value={from} max={to || today()} onChange={event => setFrom(event.target.value)} /></label><label><span><CalendarDays /> Hasta</span><input type="date" value={to} min={from || undefined} max={today()} onChange={event => setTo(event.target.value)} /></label><button className="executive-apply-range" disabled={loading} onClick={() => void load()}>{loading ? <LoaderCircle className="spin" /> : <RefreshCw />} Aplicar fechas</button></nav>
    <ExecutiveWarehouseAgencyReport />
    {error && <p className="executive-error" role="alert">{error}</p>}
    {loading ? <div className="executive-loading"><LoaderCircle className="spin" /><span>Consolidando los datos del período seleccionado…</span></div> : report && <>
      <div className="executive-metrics">{metrics.map(metric => <article key={metric.key}><BarChart3 /><strong>{metric.value}</strong><span>{metric.label}</span><button className="executive-inline-download" title={`Descargar ${metric.label} en PDF`} disabled={!!downloading} onClick={() => void downloadSection(`metric-${metric.key}`, metricPdf(metric))}>{downloading === `metric-${metric.key}` ? <LoaderCircle className="spin" /> : <Download />} PDF</button></article>)}</div>
      <div className="executive-report-sections"><article><Building2 /><div><strong>Departamentos separados</strong><p>Cada departamento conserva sus tickets, hallazgos y solicitudes sin mezclarse.</p></div></article><article><Wrench /><div><strong>Taller incluido</strong><p>Equipos y movimientos organizados por departamento y estado.</p></div></article><article><FileText /><div><strong>Auditorías institucionales</strong><p>Agencias completadas, pendientes y en revisión organizadas por grupo.</p></div></article></div>
      <section className="executive-area-totals"><header><div><small>CONSOLIDADO OPERATIVO</small><h3>Totales por área</h3><p>Actividad registrada dentro del período seleccionado.</p></div><button className="executive-inline-download" disabled={!!downloading} onClick={() => void downloadSection("areas", { title: "Totales por área", subtitle: "Consolidado operativo", period: periodText, columns: ["Área", "Total"], rows: areaTotals.map(row => [row.label, String(row.value)]) })}>{downloading === "areas" ? <LoaderCircle className="spin" /> : <Download />} Descargar PDF</button></header><div>{areaTotals.map(row => <article key={row.key}><strong>{row.label}</strong><span><i style={{ width: `${row.value ? Math.max(1.5, row.value * 100 / maximumAreaTotal) : 0}%` }} /></span><b>{row.value}</b></article>)}</div></section>
      <ExecutiveFindingsDisclosure report={report} periodText={periodText} downloading={downloading} downloadSection={downloadSection} label={label} />
      <section className="executive-incidents"><header><div><small>INFORMES DE INCIDENTES</small><h3>Tickets por grupo</h3><p>Fechas individuales, decisiones y montos de compensación.</p></div><div><button disabled={!!downloading} onClick={()=>void downloadIncidents('excel')}>Excel</button><button disabled={!!downloading} onClick={()=>void downloadIncidents('pdf')}>PDF</button></div></header><div className="executive-incident-table"><table><thead><tr>{['Grupo','Total','Aprobados','Rechazados','Pendientes','Compensación RD$'].map(value=><th key={value}>{value}</th>)}</tr></thead><tbody>{incidentGroups.map(group=><tr key={group.group}><td>{group.group}</td><td>{group.total}</td><td>{group.approved}</td><td>{group.rejected}</td><td>{group.pending}</td><td>{group.compensation.toLocaleString('es-DO',{minimumFractionDigits:2})}</td></tr>)}</tbody></table></div><details><summary>Detalle de tickets ({report.incidentTickets?.length||0})</summary><div className="executive-incident-table"><table><thead><tr>{incidentTicketHeaders.map(value=><th key={value}>{value}</th>)}</tr></thead><tbody>{(report.incidentTickets||[]).map((row,index)=><tr key={`${row.documentId}-${row.ticketCode}-${index}`}>{incidentTicketCells(row).map((value,cell)=><td key={cell}>{value}</td>)}</tr>)}</tbody></table></div></details>{!report.incidentTickets?.length&&<p>No hay tickets de incidentes en el período seleccionado.</p>}</section>
      <section className="executive-departments"><header><div><small>DESGLOSE OPERATIVO</small><h3>Información por departamento</h3><p>Cada ficha puede descargarse por separado.</p></div><span>{departments.length} departamentos</span></header><div>{departments.map(department => { const tickets = report.tickets.filter(row => departmentKey(row.area) === department), findings = report.findings.filter(row => departmentKey(row.area) === department), warehouse = report.warehouse.filter(row => departmentKey(row.department) === department), workshop = (report.workshop || []).filter(row => departmentKey(row.department) === department); return <article key={department}><header><Building2 /><div><strong>{label(department)}</strong><small>Resumen exclusivo del departamento</small></div><button className="executive-card-download" title={`Descargar ${label(department)} en PDF`} disabled={!!downloading} onClick={() => void downloadSection(`department-${department}`, departmentPdf(department))}>{downloading === `department-${department}` ? <LoaderCircle className="spin" /> : <Download />} PDF</button></header><dl><div><dt>Tickets</dt><dd>{sum(tickets)}</dd><small>Casos registrados</small></div><div><dt>Solucionados</dt><dd>{solved(tickets)}</dd><small>Cerrados o resueltos</small></div><div><dt>Hallazgos</dt><dd>{sum(findings)}</dd><small>Detectados</small></div><div><dt>Almacén</dt><dd>{sum(warehouse)}</dd><small>Solicitudes</small></div><div><dt>Taller</dt><dd>{workshop.reduce((n, row) => n + row.movements, 0)}</dd><small>{workshop.reduce((n, row) => n + row.equipment, 0)} equipos</small></div></dl></article>; })}</div></section>
      <section className="executive-group-progress"><header><div><h3>Auditorías por grupo y agencia</h3><span>{report.auditGroups.length} grupos · {report.agencies.length} agencias</span></div><button className="executive-inline-download" disabled={!!downloading} onClick={() => void downloadSection("audits", { title: "Auditorías por grupo", subtitle: "Avance institucional", period: periodText, columns: ["Grupo", "Agencias", "Completadas", "Pendientes", "Revisión"], rows: report.auditGroups.map(row => [row.group, String(row.total), String(row.completed), String(row.pending), String(row.review)]) })}>{downloading === "audits" ? <LoaderCircle className="spin" /> : <Download />} Descargar PDF</button></header>{report.auditGroups.map(row => <article key={row.group}><div><strong>{row.group}</strong><span>{row.completed} completadas · {row.pending} pendientes · {row.review} en revisión</span></div><progress max={Math.max(1, row.total)} value={row.completed} /><b>{row.total ? Math.round(row.completed * 100 / row.total) : 0}%</b><button className="executive-card-download" title={`Descargar ${row.group} en PDF`} disabled={!!downloading} onClick={() => void downloadSection(`audit-${row.group}`, auditGroupPdf(row))}>{downloading === `audit-${row.group}` ? <LoaderCircle className="spin" /> : <Download />} PDF</button></article>)}</section>
    </>}
  </section>;
}
