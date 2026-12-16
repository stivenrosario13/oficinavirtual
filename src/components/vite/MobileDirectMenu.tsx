import { useEffect, useState } from 'react';
import { Home, LayoutGrid } from 'lucide-react';
import type { PortalHomeModule } from './PortalHome';

const defaults = ['service-turns', 'reception-register', 'warehouse', 'support', 'audit', 'warehouse-requests', 'forms', 'workshop', 'contracts', 'control-panel'];
const labels: Record<string, string> = {
  'service-turns': 'Turnos', 'reception-register': 'Recepción', warehouse: 'Almacén', 'warehouse-control': 'Control diario',
  support: 'Soporte', audit: 'Auditoría', forms: 'Formularios', contracts: 'Contratos',
  'warehouse-requests': 'Solicitudes', 'control-panel': 'Panel', 'offline-tickets': 'Sin conexión',
  'agency-directory': 'Agencias', locations: 'Ubicaciones', 'operational-audit': 'Auditoría operativa',
  'manager-files': 'Archivos', files: 'Archivos', 'live-queue': 'Cola en vivo',
};

type Props = {
  modules: PortalHomeModule[];
  accountId: string;
  view: string;
  activeViews: Readonly<Record<string, readonly string[]>>;
  directoryOpen: boolean;
  unreadTickets: number;
  onHome: () => void;
  onDirectory: () => void;
};

function readShortcuts(storageKey: string): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string').slice(0, 2) : [];
  } catch {
    return [];
  }
}

export default function MobileDirectMenu({ modules, accountId, view, activeViews, directoryOpen, unreadTickets, onHome, onDirectory }: Props) {
  const storageKey = `office-mobile-direct-access:${accountId}`;
  const [saved, setSaved] = useState(() => readShortcuts(storageKey));
  useEffect(() => { setSaved(readShortcuts(storageKey)); }, [storageKey]);
  const byId = new Map(modules.map(module => [module.id, module]));
  const favorites = [...new Set([...saved, ...defaults, ...byId.keys()])].filter(id => byId.has(id)).slice(0, 2);
  const activeShortcut = directoryOpen ? undefined : favorites.find(id => activeViews[id]?.includes(view));

  function changeShortcut(index: number, id: string) {
    if (!byId.has(id)) return;
    const next = [...favorites];
    const previous = next[index];
    const otherIndex = next.indexOf(id);
    if (otherIndex >= 0) next[otherIndex] = previous;
    next[index] = id;
    setSaved(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* The selection still applies in this session. */ }
  }

  return <div className="portal-direct-menu">
    <nav className="portal-mobile-dock portal-mobile-ordered portal-direct-dock" aria-label="Accesos principales">
      <button type="button" aria-current={!directoryOpen && view === 'home' ? 'page' : undefined} onClick={onHome}>
        <Home aria-hidden="true"/><span>Inicio</span>
      </button>
      {favorites.map(id => {
        const module = byId.get(id)!;
        const Icon = module.icon;
        return <button type="button" key={id} aria-current={activeShortcut === id ? 'page' : undefined}
          aria-label={module.title} onClick={module.onSelect}>
          <Icon aria-hidden="true"/><span>{labels[id] ?? module.title}</span>
          {id === 'support' && unreadTickets > 0 && <em className="ticket-alert-badge" aria-label={`${unreadTickets} avisos sin leer`}>{unreadTickets > 99 ? '99+' : unreadTickets}</em>}
        </button>;
      })}
      <button type="button" aria-controls="portal-sidebar" aria-expanded={directoryOpen} className={directoryOpen ? 'active' : ''} onClick={onDirectory}>
        <LayoutGrid aria-hidden="true"/><span>Directorio</span>
      </button>
    </nav>
    <dialog id="mobile-shortcuts" className="portal-shortcut-editor" aria-labelledby="mobile-shortcuts-title">
      <form method="dialog">
        <h2 id="mobile-shortcuts-title">Personalizar barra</h2>
        {favorites.map((id, index) => <label key={index}><span id={`mobile-shortcut-${index}`}>Acceso {index + 1}</span>
          <select aria-labelledby={`mobile-shortcut-${index}`} value={id} onChange={event => changeShortcut(index, event.target.value)}>
            {modules.map(module => <option key={module.id} value={module.id}>{module.title}</option>)}
          </select>
        </label>)}
        <button type="submit">Listo</button>
      </form>
    </dialog>
  </div>;
}
