import {useState} from 'react';
import {CheckCircle2,XCircle} from 'lucide-react';
import {apiFetch} from '@/lib/api-fetch';
import type {DocumentDetail} from './DocumentSystemModule';

type Status = 'APPROVED' | 'REJECTED';
type Seal = {name: string; login: string; at: string};
type IncidentRow = {
  ticketDate?: string; ticketCode?: string; agentPhone?: string;
  decisionStatus?: Status; decisionNote?: string; decisionBy?: string;
  decisionUtc?: string; approvedAmount?: number | string;
  incidentReview?: Seal & {status: Status; note: string; amount?: number};
};
type PendingDecision = {index: number; status: Status; ticketCode: string};

const money = (value: number | string) => new Intl.NumberFormat('es-DO', {style: 'currency', currency: 'DOP'}).format(Number(value) || 0);
const localTime = (value: string) => new Date(value).toLocaleString('es-DO', {timeZone: 'America/Santo_Domingo'});
const statusLabel = (status?: Status) => status === 'APPROVED' ? 'Aprobado' : status === 'REJECTED' ? 'Rechazado' : 'Pendiente';

export default function IncidentTicketDecisions({item,onChanged}:{
  item: DocumentDetail & {incidentDecisionStage?: number};
  onChanged: (updated?: DocumentDetail) => Promise<void>;
  operatorAccess?: boolean;
}) {
  const data = item.administrativeRequest?.formData || {};
  const rows = Array.isArray(data.rows) ? data.rows : [];
  const reviewSeal = data.incidentReviewSeal as Seal | undefined;
  const finalSeal = data.incidentFinalSeal as Seal | undefined;
  const stage = item.incidentDecisionStage ?? 0;
  const canReview = stage === 1 && !!item.receivedUtc && item.status === 'received' && !reviewSeal;
  const canFinalize = stage === 2 && !!reviewSeal && item.status === 'received' && !finalSeal;
  const [decision,setDecision] = useState<PendingDecision|null>(null);
  const [amount,setAmount] = useState('');
  const [note,setNote] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');

  function open(index: number, status: Status, row: IncidentRow) {
    setDecision({index,status,ticketCode:row.ticketCode || `Ticket ${index+1}`});
    setAmount('');
    setNote(status === 'REJECTED' && stage === 2 ? row.incidentReview?.note || '' : '');
    setError('');
  }

  async function save() {
    if (!decision || busy || (!canReview && !canFinalize)) return;
    const needsAmount = stage === 1 && decision.status === 'APPROVED';
    const parsed = Number(amount);
    if (needsAmount && (!Number.isFinite(parsed) || parsed <= 0 || parsed > 1_000_000_000)) {
      setError('Indica el monto de compensación del ticket.'); return;
    }
    if (decision.status === 'REJECTED' && note.trim().length < 5) {
      setError('Indica el motivo del rechazo (mínimo 5 caracteres).'); return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch(`/api/institutional-documents/${item.id}/incident-tickets/decision`, {
        method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({stage,ticketIndex:decision.index,status:decision.status,note:note.trim(),amount:needsAmount?parsed:null}),
      });
      const result = await response.json().catch(() => ({})) as {document?:DocumentDetail;message?:string;error?:string};
      if (!response.ok || !result.document) throw new Error(result.message || result.error || 'No se confirmó la decisión del ticket.');
      await onChanged(result.document);
      setDecision(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se confirmó la decisión del ticket.');
    } finally { setBusy(false); }
  }

  const tickets = rows.flatMap((row,index) => row && typeof row === 'object' && row.ticketCode ? [{row:row as IncidentRow,index}] : []);
  if (!tickets.length) return null;
  return <section className="incident-ticket-decisions" aria-label="Decisiones por ticket">
    <header><div><small>AUTORIZACIÓN EN DOS ETAPAS</small><h3>Tickets incluidos en el informe</h3></div><span>{tickets.filter(({row})=>row.decisionStatus).length}/{tickets.length} con decisión final</span></header>
    {reviewSeal && <p className="incident-ticket-help">Sello de revisión · {reviewSeal.name} · {localTime(reviewSeal.at)}</p>}
    {finalSeal && <p className="incident-ticket-help">Sello de decisión final · {finalSeal.name} · {localTime(finalSeal.at)}</p>}
    {stage === 1 && !item.receivedUtc && <p className="incident-ticket-help">Recibe y sella el informe para iniciar la revisión.</p>}
    {stage === 2 && !reviewSeal && item.status !== 'approved' && item.status !== 'rejected' && <p className="incident-ticket-help">Pendiente del sello de revisión de Yessica o Lucianny.</p>}
    <div className="incident-ticket-list">{tickets.map(({row,index}) => {
      const review = row.incidentReview;
      return <article key={index} className={row.decisionStatus?.toLowerCase() || 'pending'}>
        <div><small>Ticket · {row.ticketDate || 'Fecha no registrada'}</small><strong>{row.ticketCode}</strong><span>{row.agentPhone || 'Sin contacto registrado'}</span></div>
        <div className="incident-ticket-result">
          <b>{row.decisionStatus ? statusLabel(row.decisionStatus) : review ? 'Pendiente de autorización final' : 'Pendiente de revisión'}</b>
          {row.decisionStatus === 'APPROVED' && row.approvedAmount != null && <strong>{money(row.approvedAmount)}</strong>}
          {review && <small>Revisión de {review.name} · {statusLabel(review.status)}{review.amount != null ? ` · ${money(review.amount)}` : ''}{review.note ? ` · ${review.note}` : ''}</small>}
          {row.decisionBy && <small>{row.decisionBy}{row.decisionUtc ? ` · ${localTime(row.decisionUtc)}` : ''}</small>}
          {row.decisionNote && <p>{row.decisionNote}</p>}
        </div>
        {!row.decisionStatus && ((canReview && !review) || (canFinalize && review)) && <div className="incident-ticket-options">
          {(canReview || review?.status === 'APPROVED') && <button className="primary" onClick={()=>open(index,'APPROVED',row)}><CheckCircle2/>{canReview?'Revisar y aprobar':'Autorizar'}</button>}
          <button className="danger" onClick={()=>open(index,'REJECTED',row)}><XCircle/>{canReview?'Revisar y rechazar':'Rechazar'}</button>
        </div>}
      </article>;
    })}</div>
    {decision && <div className="incident-decision-editor">
      <h4>{stage === 1 ? 'Registrar revisión' : 'Registrar decisión final'} · {decision.ticketCode}</h4>
      {stage === 1 && decision.status === 'APPROVED' && <label>Monto de compensación (RD$) *<input autoFocus type="number" min="0.01" max="1000000000" step="0.01" value={amount} onChange={event=>setAmount(event.target.value)}/></label>}
      <label>{decision.status === 'REJECTED' ? 'Motivo del rechazo *' : 'Observación'}<textarea maxLength={2000} value={note} onChange={event=>setNote(event.target.value)}/></label>
      {error && <p className="mw-error" role="alert">{error}</p>}
      <div><button disabled={busy} onClick={()=>setDecision(null)}>Cancelar</button><button className="primary" disabled={busy} onClick={()=>void save()}>{busy?'Guardando…':decision.status==='REJECTED'?'Confirmar rechazo':stage===1?'Confirmar revisión':'Confirmar autorización'}</button></div>
    </div>}
  </section>;
}
