import { useEffect, useMemo, useState } from "react";
import type { PortalSession } from "../../lib/session";
import { describeTicketWork, ticketAlertAudience, type WorkAlertTicket } from "../../lib/ticket-work-alerts";

const refreshInterval = 5 * 60_000;

type Props = {
  session: PortalSession;
  fetcher: typeof fetch;
  onOpen: (ticket: WorkAlertTicket) => void;
  paused?: boolean;
};

export default function TicketWorkAlerts(props: Props) {
  const { session } = props;
  const audience = ticketAlertAudience(session);
  return audience ? <AccountTicketAlert key={JSON.stringify([
    session.id, audience, session.supportDepartment, session.assignedDepartment, session.supportTeam,
  ])} {...props} /> : null;
}

function AccountTicketAlert({ session, fetcher, onOpen, paused }: Props) {
  const [tickets, setTickets] = useState<WorkAlertTicket[]>([]);
  const [now, setNow] = useState(Date.now);
  const [dismissed, setDismissed] = useState("");
  const alert = useMemo(() => describeTicketWork(session, tickets, now), [session, tickets, now]);

  useEffect(() => {
    let listening = true;
    let lastCheck = -Infinity;
    let pending = false;
    const refresh = async () => {
      const time = Date.now();
      if (document.hidden || pending || time - lastCheck < refreshInterval) return;
      pending = true;
      lastCheck = time;
      try {
        const response = await fetcher("/api/tickets");
        if (!listening) return;
        if ([401, 403].includes(response.status)) setTickets([]);
        if (!response.ok) return;
        const result = await response.json() as { tickets?: WorkAlertTicket[] };
        if (listening && Array.isArray(result.tickets)) {
          setNow(Date.now());
          setTickets(result.tickets);
        }
      } catch {
        // Keep the last successful count until the next refresh.
      } finally {
        pending = false;
      }
    };
    const timer = window.setInterval(() => {
      if (!document.hidden) setNow(Date.now());
      void refresh();
    }, 60_000);
    void refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("support-live-refresh", refresh);
    return () => {
      listening = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("support-live-refresh", refresh);
    };
  }, [fetcher]);

  if (!alert || paused) return null;
  const close = () => setDismissed(alert.signature);
  if (dismissed === alert.signature) return (
    <aside className="ticket-work-alert ticket-work-alert--collapsed" aria-label="Aviso de tickets pendientes">
      <button type="button" onClick={() => setDismissed("")}><BellIcon /> Ver aviso de tickets</button>
    </aside>
  );
  return (
    <aside className="ticket-work-alert" aria-label="Aviso de tickets pendientes">
      <header>
        <div><BellIcon /><strong>{alert.title}</strong></div>
        <button type="button" className="ticket-work-alert-close" aria-label="Cerrar aviso" onClick={close}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
        </button>
      </header>
      <div className="ticket-work-alert-copy" role="status">
        <strong>{alert.headline}</strong>
        {alert.detail && <p>{alert.detail}</p>}
        {alert.priority && <p className="ticket-work-alert-priority">{alert.priority}</p>}
      </div>
      <div className="ticket-work-alert-actions">
        <button type="button" className="ticket-work-alert-open" onClick={() => { close(); onOpen(alert.target); }}>
          Ver ticket #{alert.target.ticketNumber}
        </button>
      </div>
    </aside>
  );
}

function BellIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0" />
  </svg>;
}
