import { useEffect, useId, useRef, useState } from "react";
import { Activity, ArrowLeft, Clock3, LogIn, Search, UsersRound } from "lucide-react";
import { operationalDateTime } from "@/lib/operational-access-reports";
import OperationalUserCard, { operationalCardPresence } from "./OperationalUserCard";

const statuses = ["online", "idle", "offline", "disabled"] as const;
type Presence = typeof statuses[number];

type DirectoryUser = {
  id: string;
  name: string;
  email: string;
  area: string;
  department: string;
  presence: Presence;
  active: number;
  created: number;
  resolved: number;
  lastLoginAt?: string | null;
  lastActivityAt?: string | null;
  inactiveLabel: string;
};

type Props = {
  department: string;
  users: DirectoryUser[];
  loading: boolean;
  error: string;
  onBack: () => void;
  onRetry: () => void;
  onViewAll?: () => void;
};

const searchKey = (value: string) => value.toLocaleLowerCase("es").normalize("NFD").replace(/\p{Mark}/gu, "").trim();

export default function QueueUserDirectory({ department, users, loading, error, onBack, onRetry, onViewAll }: Props) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [query, setQuery] = useState("");
  const [presence, setPresence] = useState<Presence | "all">("all");
  const [selectedDepartment, setSelectedDepartment] = useState("");
  const departments = department === "ALL"
    ? [...new Set(users.map(user => user.department))].sort((a, b) => a.localeCompare(b, "es"))
    : [];
  const connected = users.filter(user => user.presence === "online" || user.presence === "idle").length;
  const needle = searchKey(query);
  const visible = users.filter(user =>
    (presence === "all" || user.presence === presence) &&
    (!selectedDepartment || user.department === selectedDepartment) &&
    searchKey(`${user.name} ${user.email} ${user.area} ${user.department}`).includes(needle),
  );
  const filtersApplied = Boolean(needle || selectedDepartment) || presence !== "all";
  useEffect(() => { heading.current?.focus(); }, []);

  return <section className="queue-user-directory" aria-labelledby={headingId} aria-busy={loading}>
    <header className="queue-user-directory-header">
      <div className="queue-user-navigation">
        <button type="button" className="queue-user-back" onClick={onBack}><ArrowLeft aria-hidden="true" /> Volver a la cola</button>
        {onViewAll && <button type="button" className="queue-user-back" onClick={onViewAll}><UsersRound aria-hidden="true" /> Ver todos los usuarios</button>}
      </div>
      <div className="queue-user-overview">
        <div className="queue-user-title">
          <span className="queue-user-title-icon"><UsersRound aria-hidden="true" /></span>
          <h2 id={headingId} ref={heading} tabIndex={-1}>{department === "ALL" ? "Todos los usuarios" : `Usuarios de ${department}`}</h2>
        </div>
        {(!loading || users.length > 0) && (!error || users.length > 0) && <dl className="queue-user-summary">
          <div><dt><i aria-hidden="true" /> Conectados</dt><dd>{connected}</dd></div>
          <div><dt>Registrados</dt><dd>{users.length}</dd></div>
        </dl>}
      </div>
    </header>

    {users.length > 0 && <div className="queue-user-toolbar">
      <label className="queue-user-search">
        <Search aria-hidden="true" />
        <input type="search" aria-label="Buscar usuarios" placeholder="Buscar por nombre, correo o área" value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      {departments.length > 0 && <select aria-label="Filtrar por departamento" value={selectedDepartment} onChange={event => setSelectedDepartment(event.target.value)}>
        <option value="">Todos los departamentos</option>
        {departments.map(name => <option key={name}>{name}</option>)}
      </select>}
      <select aria-label="Filtrar por estado de conexión" value={presence} onChange={event => setPresence(event.target.value as Presence | "all")}>
        <option value="all">Todos los estados</option>
        {statuses.map(value => <option key={value} value={value}>{operationalCardPresence[value]}</option>)}
      </select>
      {filtersApplied && <span className="queue-user-results" role="status">{visible.length} de {users.length} usuarios</span>}
    </div>}

    {error && <div className="queue-user-message queue-user-error" role="status">
      <span>{users.length ? "No se pudo actualizar. Se muestran los últimos datos disponibles." : error}</span>
      <button type="button" disabled={loading} onClick={onRetry}>Reintentar</button>
    </div>}
    {loading && !users.length && <p className="queue-user-message" role="status">Cargando usuarios del departamento…</p>}
    {!loading && !error && !users.length && <p className="queue-user-message">{department === "ALL" ? "No hay usuarios registrados." : "No hay usuarios asignados a este departamento."}</p>}
    {users.length > 0 && !visible.length && <p className="queue-user-message">No se encontraron usuarios con estos filtros.</p>}

    {visible.length > 0 && <div className="queue-user-grid">
      {visible.map(user => <OperationalUserCard key={user.id} name={user.name} email={user.email} area={user.area} presence={user.presence}
        metrics={[{label:"Tickets activos",value:user.active}, {label:"Creados",value:user.created}, {label:"Resueltos",value:user.resolved}]}
        details={[
          {label:"Último acceso",value:operationalDateTime(user.lastLoginAt),icon:<LogIn aria-hidden="true" />},
          {label:"Última actividad",value:operationalDateTime(user.lastActivityAt),icon:<Activity aria-hidden="true" />},
          {label:"Tiempo sin actividad",value:user.inactiveLabel,icon:<Clock3 aria-hidden="true" />},
        ]}
      />)}
    </div>}
  </section>;
}
