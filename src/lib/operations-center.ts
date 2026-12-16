import {deviceTimestamp} from "./display";

export type OperationsTicketHistory = {
  id: string;
  action: string;
  actorName: string;
  comment?: string | null;
  fromDepartment?: string | null;
  toDepartment?: string | null;
  fromTeam?: string | null;
  toTeam?: string | null;
  createdAt: string;
};

export type OperationsTicket = {
  id: string;
  ticketNumber: number;
  codigo: string;
  terminal: string;
  grupo: string;
  category: string;
  assignedDepartment: string;
  priority: string;
  status: string;
  subject: string;
  description: string;
  createdByName: string;
  createdByUsername?: string | null;
  createdAt: string;
  updatedAt: string;
  ticketType: "SUPPORT" | "INTERNAL";
  assignedTeam?: "CALL_CENTER" | "TECHNICAL_FAILURE" | "TECHNICIANS" | null;
  assignedTechnicianName?: string | null;
  assignedTechnicianId?: string | null;
  resolvedByName?: string | null;
  history?: OperationsTicketHistory[] | null;
};

export function queueUserTicketCounts(
  members: ReadonlyArray<{ id: string; displayName: string; email: string }>,
  tickets: readonly OperationsTicket[],
) {
  const normalize = (value?: string | null) => value?.trim().toLocaleLowerCase("es") || "";
  const names = new Map<string, string | null>();
  const accounts = new Map<string, string | null>();
  const counts = new Map<string, { active: number; created: number; resolved: number }>();
  function register(index: Map<string, string | null>, value: string, id: string) {
    const key = normalize(value);
    if (key) index.set(key, index.has(key) && index.get(key) !== id ? null : id);
  }
  for (const member of members) {
    register(accounts, member.id, member.id);
    register(accounts, member.email, member.id);
    register(accounts, member.email.split("@")[0], member.id);
    register(names, member.displayName, member.id);
    counts.set(member.id, { active: 0, created: 0, resolved: 0 });
  }
  function increment(metric: "active" | "created" | "resolved", account?: string | null, name?: string | null) {
    const key = normalize(account);
    const id = key ? accounts.get(key) : names.get(normalize(name)) ?? accounts.get(normalize(name));
    const row = id ? counts.get(id) : undefined;
    if (row) row[metric]++;
  }
  for (const ticket of tickets) {
    increment("created", ticket.createdByUsername, ticket.createdByName);
    if (["OPEN", "PENDING", "IN_PROGRESS"].includes(ticket.status))
      increment("active", ticket.assignedTechnicianId, ticket.assignedTechnicianName);
    if (ticket.status === "RESOLVED" || ticket.status === "CLOSED")
      increment("resolved", null, ticket.resolvedByName);
  }
  return counts;
}

export type OperationsAuditEvent = {
  reference?: string;
  module?: string;
  id: string;
  ticketId: string;
  ticketNumber: number;
  action: string;
  actorName: string;
  comment: string | null;
  fromDepartment: string | null;
  toDepartment: string | null;
  department: string;
  subject: string;
  agency: string;
  group: string;
  priority: string;
  status: string;
  ticketType: "SUPPORT" | "INTERNAL";
  createdAt: string;
};

export const departmentLabels: Record<string, string> = {
  TECHNOLOGY: "Tecnología",
  GENERAL_SERVICES: "Servicios Generales",
  HUMAN_RESOURCES: "Recursos Humanos",
  ADMINISTRATIVE: "Departamento Administrativo",
};

export const departmentPrefixes: Record<string, string> = {
  TECHNOLOGY: "TEC",
  GENERAL_SERVICES: "SG",
  HUMAN_RESOURCES: "RRHH",
  ADMINISTRATIVE: "ADM",
};

export const technologyAreaLabels: Record<string, string> = {
  CALL_CENTER: "Call Center",
  TECHNICAL_FAILURE: "Avería Técnica",
  TECHNICIANS: "Técnicos",
};

export const technologyAreaPrefixes: Record<string, string> = {
  CALL_CENTER: "CC",
  TECHNICAL_FAILURE: "AT",
  TECHNICIANS: "TEC",
};

export const activeTicketStatuses = new Set(["OPEN", "IN_PROGRESS", "PENDING"]);
export const priorityOrder = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;

/**
 * Inicio del ciclo operativo de la cola en la zona horaria local del dispositivo.
 * A las 07:30 comienza un día nuevo; antes de esa hora todavía se conserva el
 * ciclo que comenzó a las 07:30 del día anterior. Los tickets históricos no se
 * eliminan de la base de datos: únicamente dejan de mostrarse en la cola viva.
 */
export function operationalQueueStart(now = new Date()) {
  const start = new Date(now);
  start.setHours(7, 30, 0, 0);
  if (start.getTime() > now.getTime()) start.setDate(start.getDate() - 1);
  return start;
}

export function operationalQueueWindow(dateValue?:string,now=new Date()){
  const date=dateValue||`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
  const [year,month,day]=date.split("-").map(Number);
  return{start:new Date(year,month-1,day,7,30,0,0),end:new Date(year,month-1,day,22,0,0,0)};
}

export function ticketsInOperationalQueue<T extends Pick<OperationsTicket, "createdAt">>(tickets: T[], now = new Date()) {
  const {start,end}=operationalQueueWindow(undefined,now),current=now.getTime();
  if(current<start.getTime()||current>=end.getTime())return [];
  return tickets.filter((ticket) => {const created=deviceTimestamp(ticket.createdAt);return created>=start.getTime()&&created<end.getTime()});
}

export function ticketResultForOperationalDate(ticket:OperationsTicket,dateValue:string){
  const {start,end}=operationalQueueWindow(dateValue),created=deviceTimestamp(ticket.createdAt);
  if(created<start.getTime()||created>=end.getTime())return null;
  const completion=(ticket.history||[]).filter(event=>["RESOLVED","CLOSED"].includes(event.action.toUpperCase())).map(event=>deviceTimestamp(event.createdAt)).filter(value=>value>=start.getTime()&&value<=end.getTime()).sort((a,b)=>a-b)[0];
  const fallback=["RESOLVED","CLOSED"].includes(ticket.status)&&deviceTimestamp(ticket.updatedAt)>=start.getTime()&&deviceTimestamp(ticket.updatedAt)<=end.getTime()?deviceTimestamp(ticket.updatedAt):0;
  return{result:(completion||fallback)?"COMPLETED" as const:"PENDING" as const,completedAt:completion||fallback||null};
}

export const turnCode = (ticket: Pick<OperationsTicket, "assignedDepartment" | "assignedTeam" | "ticketNumber">) =>
  `${technologyAreaPrefixes[ticket.assignedTeam || ""] || departmentPrefixes[ticket.assignedDepartment] || "TKT"}-${String(ticket.ticketNumber).padStart(4, "0")}`;

export function activeTicketsByTechnologyArea(tickets: OperationsTicket[]) {
  const grouped = new Map<string, OperationsTicket[]>();
  tickets
    .filter((ticket) => ticket.assignedDepartment === "TECHNOLOGY" && activeTicketStatuses.has(ticket.status))
    .forEach((ticket) => {
      const area = ticket.assignedTeam || (ticket.assignedTechnicianName ? "TECHNICIANS" : "TECHNICAL_FAILURE");
      grouped.set(area, [...(grouped.get(area) || []), ticket]);
    });
  grouped.forEach((items, area) => grouped.set(area, sortTicketsByPriority(items)));
  return grouped;
}

export function activeTicketsByDepartment(tickets: OperationsTicket[]) {
  const grouped = new Map<string, OperationsTicket[]>();
  tickets
    .filter((ticket) => activeTicketStatuses.has(ticket.status))
    .sort((left, right) => {
      const byDate = deviceTimestamp(left.createdAt) - deviceTimestamp(right.createdAt);
      return byDate || left.ticketNumber - right.ticketNumber;
    })
    .forEach((ticket) => {
      const department = ticket.assignedDepartment || "UNASSIGNED";
      grouped.set(department, [...(grouped.get(department) || []), ticket]);
    });
  return grouped;
}

export function sortTicketsByPriority(tickets: OperationsTicket[]) {
  return [...tickets].sort((left, right) => {
    const leftPriority = priorityOrder.indexOf(left.priority as (typeof priorityOrder)[number]);
    const rightPriority = priorityOrder.indexOf(right.priority as (typeof priorityOrder)[number]);
    const priorityDifference = (leftPriority < 0 ? priorityOrder.length : leftPriority) -
      (rightPriority < 0 ? priorityOrder.length : rightPriority);
    return priorityDifference || deviceTimestamp(left.createdAt) - deviceTimestamp(right.createdAt);
  });
}

export function buildTicketAuditEvents(tickets: OperationsTicket[]): OperationsAuditEvent[] {
  const events: OperationsAuditEvent[] = [];
  tickets.forEach((ticket) => {
    const history = Array.isArray(ticket.history) ? ticket.history : [];
    const hasCreatedEvent = history.some((event) => event.action.toUpperCase() === "CREATED");
    if (!hasCreatedEvent) {
      events.push({
        id: `${ticket.id}:created`,
        ticketId: ticket.id,
        ticketNumber: ticket.ticketNumber,
        action: "CREATED",
        actorName: ticket.createdByName || "Sistema",
        comment: ticket.description || null,
        fromDepartment: null,
        toDepartment: ticket.assignedDepartment || null,
        department: ticket.assignedDepartment,
        subject: ticket.subject,
        agency: `${ticket.codigo} · ${ticket.terminal}`,
        group: ticket.grupo,
        priority: ticket.priority,
        status: ticket.status,
        ticketType: ticket.ticketType,
        createdAt: ticket.createdAt,
      });
    }
    history.forEach((event) => {
      events.push({
        id: `${ticket.id}:${event.id}`,
        ticketId: ticket.id,
        ticketNumber: ticket.ticketNumber,
        action: event.action.toUpperCase(),
        actorName: event.actorName || "Sistema",
        comment: event.comment || null,
        fromDepartment: event.fromTeam || event.fromDepartment || null,
        toDepartment: event.toTeam || event.toDepartment || null,
        department: event.toTeam || event.toDepartment || ticket.assignedTeam || ticket.assignedDepartment,
        subject: ticket.subject,
        agency: `${ticket.codigo} · ${ticket.terminal}`,
        group: ticket.grupo,
        priority: ticket.priority,
        status: ticket.status,
        ticketType: ticket.ticketType,
        createdAt: event.createdAt,
      });
    });
  });
  return events.sort(
    (left, right) =>
      deviceTimestamp(right.createdAt) - deviceTimestamp(left.createdAt) ||
      right.ticketNumber - left.ticketNumber,
  );
}

export function averageClosedMinutes(tickets: OperationsTicket[]) {
  const durations = tickets
    .filter((ticket) => ["RESOLVED", "CLOSED"].includes(ticket.status))
    .map((ticket) => deviceTimestamp(ticket.updatedAt) - deviceTimestamp(ticket.createdAt))
    .filter((duration) => Number.isFinite(duration) && duration >= 0);
  if (!durations.length) return 0;
  return Math.round(durations.reduce((total, duration) => total + duration, 0) / durations.length / 60000);
}
