import type { ReactNode } from "react";
import "./queueUserDirectory.css";

export const operationalCardPresence = {
  online: "Conectado y activo",
  idle: "Conectado sin actividad",
  offline: "Desconectado",
  never: "Sin acceso registrado",
  disabled: "Cuenta desactivada",
};

type CardFact = { label: string; value: string | number; icon?: ReactNode };
type Props = {
  name: string;
  email: string;
  area: string;
  presence: keyof typeof operationalCardPresence;
  metrics: CardFact[];
  details: CardFact[];
  children?: ReactNode;
};

export default function OperationalUserCard({ name, email, area, presence, metrics, details, children }: Props) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join("").toLocaleUpperCase("es");
  return <article className="queue-user-card">
    <div className="queue-user-identity">
      <span className="queue-user-avatar" aria-hidden="true">{initials}</span>
      <div>
        <h3>{name}</h3>
        <p>{area}</p>
        {email && <p className="queue-user-email">{email}</p>}
      </div>
    </div>
    <span className={`queue-user-presence queue-user-presence-${presence}`}><i aria-hidden="true" />{operationalCardPresence[presence]}</span>
    <dl className="queue-user-metrics">
      {metrics.map(({label, value}) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    <dl className="queue-user-activity">
      {details.map(({label, value, icon}) => <div key={label}><dt>{icon} {label}</dt><dd>{value}</dd></div>)}
    </dl>
    {children && <div className="queue-user-card-actions">{children}</div>}
  </article>;
}
