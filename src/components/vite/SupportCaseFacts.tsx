type CaseFacts = {
  type: "SUPPORT" | "INTERNAL" | "FINDING";
  department: string;
  category: string;
  creator?: string | null;
  assignee?: string | null;
  assigned?: boolean;
};

const types = {
  SUPPORT: "Ticket vía supervisores",
  INTERNAL: "Ticket interno",
  FINDING: "Hallazgo",
};

export default function SupportCaseFacts({ type, department, category, creator, assignee, assigned }: CaseFacts) {
  return (
    <dl className="support-case-facts" aria-label="Datos del caso">
      <div><dt>Tipo de registro</dt><dd>{types[type]}</dd></div>
      <div><dt>Departamento</dt><dd>{department || "Sin departamento registrado"}</dd></div>
      <div><dt>Falla o categoría</dt><dd>{category || "Sin categoría registrada"}</dd></div>
      <div><dt>Creado por</dt><dd>{creator || "Sin autor registrado"}</dd></div>
      <div><dt>Responsable asignado</dt><dd>{assignee || (assigned ? "Nombre no disponible" : "Sin asignar")}</dd></div>
    </dl>
  );
}
