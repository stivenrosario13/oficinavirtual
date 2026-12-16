import { deviceDate, deviceTimestamp } from "./display";
import { assignedUserDepartment, userDepartments } from "./user-departments";

export type OperationalMember = {
  id: string;
  displayName: string;
  email: string;
  role: string;
  department?: string | null;
  supportTeam?: string | null;
  firstLoginAt?: string | null;
  lastLoginAt?: string | null;
  lastActivityAt?: string | null;
  lastLogoutAt?: string | null;
  lastSeenAt?: string | null;
  hasOpenSession?: boolean;
  isOnline?: boolean;
  lastSessionSeconds?: number | null;
  sessionCount?: number;
  todaySessionCount?: number;
  loginCount?: number;
  todayLoginCount?: number;
  todayConnectedSeconds?: number;
  totalConnectedSeconds?: number;
  isActive?: boolean;
  inactiveSeconds?: number | null;
  scheduledOfflineSeconds?: number | null;
  lastPath?: string | null;
  active?: number;
  created?: number;
  resolved?: number;
  auditsCompleted?: number;
  agenciesCompleted?: number;
  agenciesPending?: number;
  movements?: number;
};

export type AccessView = "directory" | "connections" | "absence";
export const accessTitles = { directory: "Todos los usuarios", connections: "Más conexiones", absence: "Sin acceso reciente" };
const auditDateTime = new Intl.DateTimeFormat("es-DO", {
  timeZone: "America/Santo_Domingo", dateStyle: "short", timeStyle: "short",
});
const auditCalendar = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santo_Domingo", dateStyle: "short" });

export function operationalDateTime(value?: string | null) {
  const date = deviceDate(value);
  return Number.isFinite(date.getTime()) ? auditDateTime.format(date) : "—";
}

export function operationalDate(value: number) {
  return auditCalendar.format(new Date(value));
}
const oneDay = 86_400_000;
const presenceOrder = { online: 0, idle: 1, offline: 2, never: 3, disabled: 4 };
const departments = new Map<string, string>(userDepartments);
const roles: Record<string, string> = {
  ADMINISTRATOR: "Administrador principal",
  ADMINISTRATIVE: "Administrativo",
  GROUPADMIN: "Supervisor",
  GROUPADMINISTRATOR: "Supervisor",
  FISCALIZADOR: "Fiscalizador",
  VIEWER: "Consulta",
  DEPARTMENT: "Departamento",
  TECHNOLOGY: "Tecnología",
  GENERALSERVICES: "Servicios Generales",
  HUMANRESOURCES: "Recursos Humanos",
  WAREHOUSE: "Almacén",
};

export function operationalDepartmentLabel(code?: string | null) {
  return code ? (departments.get(code) || roles[code.replaceAll("_", "").toUpperCase()] || code) : "Sin departamento";
}

export function elapsedTime(seconds: number) {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  if (minutes === 0) return "Menos de 1 min";
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60) % 24;
  const parts = [days ? `${days} d` : "", hours ? `${hours} h` : "", minutes % 60 ? `${minutes % 60} min` : ""];
  return parts.filter(Boolean).join(" ");
}

export function rankOperationalAccess(members: OperationalMember[], now: number, minimumDays: number) {
  const directory = members.map(member => {
    const login = deviceTimestamp(member.lastLoginAt);
    const lastSessionEnd = !member.lastSeenAt && Number.isFinite(login) && member.lastSessionSeconds != null
      ? login + member.lastSessionSeconds * 1000
      : Number.NaN;
    const timestamps = [login, lastSessionEnd, ...[member.lastSeenAt, member.lastActivityAt, member.lastLogoutAt, member.firstLoginAt].map(deviceTimestamp)]
      .filter(time => Number.isFinite(time) && time <= now);
    const lastSeen = timestamps.length ? Math.max(...timestamps) : null;
    const connections = member.loginCount ?? member.sessionCount ?? 0;
    const knownAccess = !!member.hasOpenSession || lastSeen !== null || connections > 0;
    const offlineSeconds = member.hasOpenSession || lastSeen === null ? null : Math.max(0, Math.floor((now - lastSeen) / 1000));
    const presence: keyof typeof presenceOrder = member.isActive === false ? "disabled" : member.hasOpenSession ? (member.isOnline ? "online" : "idle")
      : knownAccess ? "offline" : "never";
    const presenceTitles = { online: "Conectado", idle: "Conectado sin actividad", offline: "Desconectado",
      never: "Sin acceso registrado", disabled: "Cuenta desactivada" };
    return {
      id: member.id,
      name: member.displayName || member.email,
      email: member.email,
      role: member.supportTeam === "TECHNICIANS" ? "Técnico" : roles[member.role.replaceAll("_", "").toUpperCase()] || member.role,
      department: operationalDepartmentLabel(member.department || assignedUserDepartment(member)),
      connections,
      today: member.todayLoginCount ?? member.todaySessionCount ?? 0,
      todaySeconds: member.todayConnectedSeconds,
      totalSeconds: member.totalConnectedSeconds || 0,
      lastSeen,
      knownAccess,
      offlineSeconds,
      presence,
      accessState: presenceTitles[presence],
    };
  });
  const byName = (a: typeof directory[number], b: typeof directory[number]) =>
    a.name.localeCompare(b.name, "es", { sensitivity: "base" }) || a.email.localeCompare(b.email);
  directory.sort((a, b) => presenceOrder[a.presence] - presenceOrder[b.presence] || byName(a, b));
  const connections = directory.filter(user => user.presence !== "disabled" && user.connections > 0)
    .sort((a, b) => b.connections - a.connections || b.totalSeconds - a.totalSeconds || byName(a, b));
  const absence = directory.filter(user => user.presence === "never" ||
    (user.presence === "offline" && (user.offlineSeconds ?? -1) * 1000 >= minimumDays * oneDay))
    .sort((a, b) => Number(a.knownAccess) - Number(b.knownAccess) || (b.offlineSeconds ?? 0) - (a.offlineSeconds ?? 0) || byName(a, b));
  return { directory, connections, absence };
}

export function operationalReportTable(users: ReturnType<typeof rankOperationalAccess>[AccessView], view: AccessView) {
  const headings = ["Puesto", "Nombre", "Usuario", "Perfil", "Departamento", "Estado", "Última conexión", "Tiempo sin conexión"];
  if (view !== "absence") headings.push("Entradas hoy", "Tiempo conectado hoy", "Entradas históricas");
  const rows = users.map((user, i) => {
    const row: (string | number)[] = [i + 1, user.name, user.email, user.role, user.department, user.accessState,
      user.lastSeen === null ? "Sin fecha" : operationalDateTime(new Date(user.lastSeen).toISOString()),
      user.offlineSeconds === null ? (user.knownAccess ? "—" : "Sin acceso registrado") : elapsedTime(user.offlineSeconds)];
    if (view !== "absence") row.push(user.today, user.todaySeconds == null ? "—" : elapsedTime(user.todaySeconds), user.connections);
    return row;
  });
  return { headings, rows };
}
