import { useState } from "react";
import { Download, LoaderCircle } from "lucide-react";
import type { ExecutiveReport } from "./ExecutiveReports";
import type { ExecutivePdfSection } from "./executiveSectionPdf";
import "./executiveFindingsDisclosure.css";

const findingPriority = (value: string) => ({ LOW: 'Baja', MEDIUM: 'Media', HIGH: 'Alta', CRITICAL: 'Crítica' } as Record<string, string>)[value] || value;
const findingDuration = (minutes?: number) => { const total = Math.max(0, minutes || 0), days = Math.floor(total / 1440), hours = Math.floor((total % 1440) / 60), rest = total % 60; return [days ? `${days} d` : '', hours ? `${hours} h` : '', `${rest} min`].filter(Boolean).join(' ') };
const reportDate = (value?: string) => value ? new Date(value).toLocaleString('es-DO', { timeZone: 'America/Santo_Domingo' }) : 'No registrado';

export default function ExecutiveFindingsDisclosure({ report, periodText, downloading, downloadSection, label }: {
  report: ExecutiveReport; periodText: string; downloading: string;
  downloadSection: (key: string, section: ExecutivePdfSection) => Promise<void>;
  label: (value: string) => string;
}) {
  const [expanded, setExpanded] = useState(false);
  const findingDetails = report.findingDetails || [];
  const findingDetailsPdf = (): ExecutivePdfSection => ({ title: 'Detalle de hallazgos automáticos', subtitle: 'Diagnósticos, soluciones y trazabilidad', period: periodText, metrics: [{ label: 'Hallazgos detallados', value: findingDetails.length }, { label: 'Solucionados', value: findingDetails.filter(row => ['RESOLVED', 'CLOSED'].includes(row.status)).length }, { label: 'Pendientes', value: findingDetails.filter(row => ['OPEN', 'IN_PROGRESS', 'PENDING'].includes(row.status)).length }, { label: 'Evidencias', value: findingDetails.reduce((total, row) => total + row.evidenceCount, 0) }], columns: ['Agencia y hallazgo', 'Diagnóstico', 'Solución y verificación', 'Responsables y fechas'], rows: findingDetails.map(row => [`${row.agencyCode} · ${row.agency} · ${row.group}\n${row.title} (${findingPriority(row.priority)})\n${row.detail || 'Sin descripción'}`, row.diagnosis || 'Sin diagnóstico', `${row.solution || 'Sin solución registrada'}\nVerificación: ${row.verification || 'No registrada'}\nRecomendaciones: ${row.recommendations || 'Ninguna'}`, `Supervisor: ${row.supervisor}\nAsignado: ${row.assignedTechnician || 'Sin asignar'}\nResolvió: ${row.resolvedBy || 'No registrado'}\n${reportDate(row.createdAt)} — ${reportDate(row.resolvedAt)}\nDuración: ${findingDuration(row.resolutionMinutes)} · Evidencias: ${row.evidenceCount}`]) });
  return <section className="executive-findings-disclosure" aria-label="Diagnósticos, soluciones y trazabilidad">
    <button type="button" className="executive-findings-toggle" aria-expanded={expanded} aria-controls="executive-findings-body" onClick={() => setExpanded(value => !value)}>
      <span>Diagnósticos, soluciones y trazabilidad</span>
      <small>{expanded ? "Ocultar" : "Expandir"}</small>
    </button>
    {expanded &&
      <section className="executive-finding-details" id="executive-findings-body">
        <header>
          <div>
            <small>HALLAZGOS AUTOMÁTICOS · DETALLE COMPLETO</small>
            <p>Información individual de cada tarjeta, desde la detección hasta la verificación final.</p>
          </div>
          <button className="executive-inline-download" disabled={!!downloading || !findingDetails.length} onClick={() => void downloadSection('finding-details', findingDetailsPdf())}>{downloading === 'finding-details' ? <LoaderCircle className="spin" /> : <Download />} Descargar detalle PDF</button>
        </header>
        <div className="executive-finding-summary">
          <article>
            <strong>{findingDetails.length}</strong>
            <span>Hallazgos detallados</span>
          </article>
          <article>
            <strong>{findingDetails.filter(row => ['RESOLVED', 'CLOSED'].includes(row.status)).length}</strong>
            <span>Solucionados</span>
          </article>
          <article>
            <strong>{findingDetails.filter(row => ['OPEN', 'IN_PROGRESS', 'PENDING'].includes(row.status)).length}</strong>
            <span>Pendientes</span>
          </article>
          <article>
            <strong>{findingDetails.reduce((total, row) => total + row.evidenceCount, 0)}</strong>
            <span>Evidencias vinculadas</span>
          </article>
        </div>
        <div className="executive-finding-list">{findingDetails.map(row =>
          <details key={row.id}>
            <summary>
              <span>
                <strong>{row.agencyCode} · {row.agency}</strong>
                <small>{row.group} · {label(row.department)}</small>
              </span>
              <span className={`finding-priority priority-${row.priority.toLowerCase()}`}>{findingPriority(row.priority)}</span>
              <span className={`finding-state state-${row.status.toLowerCase()}`}>{label(row.status)}</span>
              <b>{row.title}</b>
            </summary>
            <div className="executive-finding-grid">
              <article>
                <small>Hallazgo detectado</small>
                <strong>{row.title}</strong>
                <p>{row.detail || 'Sin descripción adicional.'}</p>
                <em>Expediente {row.id.toUpperCase()}</em>
              </article>
              <article>
                <small>Diagnóstico técnico</small>
                <p>{row.diagnosis || 'Aún no se ha registrado un diagnóstico.'}</p>
              </article>
              <article className="finding-solution">
                <small>Trabajo y solución aplicada</small>
                <p>{row.solution || 'Aún no se ha registrado una solución.'}</p>
              </article>
              <article>
                <small>Verificación final</small>
                <p>{row.verification || 'Aún no se ha registrado la verificación.'}</p>
              </article>
              <article>
                <small>Recomendaciones</small>
                <p>{row.recommendations || 'Sin recomendaciones adicionales.'}</p>
              </article>
              <article>
                <small>Responsables</small>
                <dl>
                  <div>
                    <dt>Supervisor</dt>
                    <dd>{row.supervisor}</dd>
                  </div>
                  <div>
                    <dt>Técnico asignado</dt>
                    <dd>{row.assignedTechnician || 'Sin asignar'}</dd>
                  </div>
                  <div>
                    <dt>Resuelto por</dt>
                    <dd>{row.resolvedBy || 'No registrado'}</dd>
                  </div>
                </dl>
              </article>
              <article>
                <small>Trazabilidad</small>
                <dl>
                  <div>
                    <dt>Detectado</dt>
                    <dd>{reportDate(row.createdAt)}</dd>
                  </div>
                  <div>
                    <dt>Resuelto</dt>
                    <dd>{reportDate(row.resolvedAt)}</dd>
                  </div>
                  <div>
                    <dt>Duración</dt>
                    <dd>{findingDuration(row.resolutionMinutes)}</dd>
                  </div>
                  <div>
                    <dt>Evidencias</dt>
                    <dd>{row.evidenceCount}</dd>
                  </div>
                </dl>
              </article>
              <article>
                <small>Ubicación</small>
                <p>{row.address || `${row.agencyCode} · ${row.agency}`}</p>
              </article>
            </div>
          </details>)}</div>{!findingDetails.length && <p className="executive-finding-empty">No hay detalle individual disponible para el período seleccionado.</p>}</section>
    }
  </section>;
}
