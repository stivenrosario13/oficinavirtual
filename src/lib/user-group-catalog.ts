export async function loadUserGroupCatalog(request: (path: string) => Promise<unknown>): Promise<string[]> {
  for (const path of ['/api/admin/groups-catalog', '/api/groups']) {
    let response: unknown;
    try {
      response = await request(path);
    } catch {
      continue;
    }
    const groups = (response as {groups?: unknown} | null)?.groups;
    if (!Array.isArray(groups)) continue;
    const names = groups.flatMap(group => {
      const value = typeof group === 'string' ? group : group?.grupo;
      return typeof value === 'string' && value.trim() ? [value.trim()] : [];
    });
    if (names.length || path === '/api/groups') return [...new Set(names)];
  }
  throw new Error('No se pudo cargar la lista de grupos.');
}
