export function supervisorAssignmentLabel(person: { name: string; groups?: string[] | null }) {
  const groups = [...new Set((person.groups ?? []).map(group => group.trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "es", { numeric: true, sensitivity: "base" }));
  return `${person.name} · Supervisor · ${groups.length
    ? `${groups.length === 1 ? "Grupo" : "Grupos"}: ${groups.join(", ")}`
    : "Sin grupo registrado"}`;
}
