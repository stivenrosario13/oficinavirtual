import { deviceTimestamp } from "./display";
import type { PortalSession } from "./session";

const day = 86_400_000;
const activeStatuses = new Set(["OPEN", "IN_PROGRESS", "PENDING"]);
const queueChanges = new Set(["UNASSIGNED", "ROUTED", "ESCALATED", "ESCALATED_TO_SUPERVISOR"]);

export type WorkAlertTicket = {
  id: string;
  ticketNumber: number;
  assignedDepartment: string;
  assignedTeam?: string | null;
  assignedTechnicianId?: string | null;
  isAssignedToCurrentUser?: boolean;
  isCreatedByCurrentUser?: boolean;
  grupo?: string | null;
  status: string;
  ticketType: "SUPPORT" | "INTERNAL";
  createdAt: string;
  history?: Array<{
    action: string;
    toDepartment?: string | null;
    toTeam?: string | null;
    createdAt: string;
  }> | null;
};

export function ticketAlertAudience(session: PortalSession) {
  const permissions = session.permissions;
  if (session.mustChangePassword || !permissions.canViewTicketNotifications) return null;
  if (session.role === "Administrator") return "administrator";
  if (session.role === "GroupAdministrator") return "supervisor";
  if (session.supportTeam === "TECHNICIANS") return "technician";
  const department = session.supportDepartment || session.assignedDepartment;
  if (department && (permissions.canAssignTickets || permissions.canManageDepartment)) return "department";
  return department && permissions.canResolveTickets ? "technician" : null;
}

function unassignedSince(ticket: WorkAlertTicket) {
  let since = deviceTimestamp(ticket.createdAt);
  for (const event of ticket.history ?? []) {
    if (!queueChanges.has(event.action)) continue;
    if (event.toDepartment && event.toDepartment !== ticket.assignedDepartment) continue;
    if (event.toTeam && event.toTeam !== ticket.assignedTeam) continue;
    const date = deviceTimestamp(event.createdAt);
    if (Number.isFinite(date) && (!Number.isFinite(since) || date > since)) since = date;
  }
  return since;
}

export function describeTicketWork(session: PortalSession, tickets: WorkAlertTicket[], now: number) {
  const audience = ticketAlertAudience(session);
  if (!audience) return null;
  const department = session.supportDepartment || session.assignedDepartment;
  const open = tickets.filter(ticket => {
    if (!activeStatuses.has(ticket.status)) return false;
    if (audience === "administrator") return true;
    if (audience === "department") {
      return ticket.assignedDepartment === department &&
        (!session.supportTeam || ticket.assignedTeam === session.supportTeam);
    }
    const assignee = ticket.assignedTechnicianId?.trim().toLowerCase();
    return ticket.isAssignedToCurrentUser || (!!assignee && assignee === session.id.toLowerCase()) ||
      (audience === "supervisor" && ticket.isCreatedByCurrentUser);
  });
  if (!open.length) return null;

  const unassigned = audience === "department" || audience === "administrator" ? open
    .filter(ticket => !ticket.assignedTechnicianId?.trim())
    .map(ticket => ({ ticket, since: unassignedSince(ticket) }))
    .filter(item => now - item.since >= day)
    .sort((a, b) => a.since - b.since) : [];

  const oldest = open.reduce((selected, ticket) =>
    (deviceTimestamp(ticket.createdAt) || Infinity) < (deviceTimestamp(selected.createdAt) || Infinity)
      ? ticket : selected, open[0]);
  const group = oldest.grupo?.trim();
  const groupKey = group?.toLocaleLowerCase("es-DO");
  const inGroup = groupKey ? open.filter(ticket => ticket.grupo?.trim().toLocaleLowerCase("es-DO") === groupKey).length : 0;
  const days = Math.floor((now - deviceTimestamp(oldest.createdAt)) / day);
  const duration = days > 0 ? ` desde hace ${days} ${days === 1 ? "día" : "días"}` : "";
  const total = audience === "administrator"
    ? `En toda la Oficina Virtual hay ${open.length} ${open.length === 1 ? "ticket" : "tickets"} sin resolver.`
    : `Tienes ${open.length} ${open.length === 1 ? "ticket" : "tickets"} sin resolver.`;
  const groupDetail = group
    ? open.length === 1
      ? `${audience === "administrator" ? "Hay" : "Tienes"} 1 ticket del grupo ${group} sin resolver${duration}.`
      : `${inGroup} del grupo ${group}.${duration ? ` El de mayor antigüedad está pendiente${duration}.` : ""}`
    : duration ? `El de mayor antigüedad está pendiente${duration}.` : "";
  const priority = unassigned.length === 1
    ? "1 ticket lleva 24 horas o más sin asignar."
    : unassigned.length ? `${unassigned.length} tickets llevan 24 horas o más sin asignar.` : "";
  return {
    headline: open.length === 1 && group ? groupDetail : total,
    detail: open.length === 1 && group ? "" : groupDetail,
    priority,
    title: audience === "administrator" ? "Tickets pendientes · Resumen general" : "Tickets pendientes",
    target: unassigned[0]?.ticket ?? oldest,
    signature: JSON.stringify([open.map(ticket => ticket.id).sort(), unassigned.map(item => item.ticket.id).sort()]),
  };
}
