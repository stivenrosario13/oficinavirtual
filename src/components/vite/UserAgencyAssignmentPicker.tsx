import {useEffect,useId,useState} from 'react';

type Agency = {id:string; codigo:string; terminal:string; grupo:string; isActive:boolean};
type Props = {
  selected: string[];
  onChange: (ids: string[]) => void;
  request: (path: string) => Promise<{agencies: Agency[]}>;
  sportOnly?: boolean;
  sharedQuery?: string;
};

const normalizeAgencySearch = (text: string) =>
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

export function UserAgencyAssignmentPicker({selected,onChange,request,sportOnly=false,sharedQuery}: Props) {
  const [agencies,setAgencies] = useState<Agency[]>([]);
  const [query,setQuery] = useState('');
  const [status,setStatus] = useState<'loading'|'ready'|'error'>('loading');
  const [attempt,setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setStatus('loading');
    request('/api/admin/agencies-catalog').then(data => {
      if (!Array.isArray(data.agencies)) throw new Error('Catálogo no disponible');
      if (current) {
        setAgencies(data.agencies);
        setStatus('ready');
      }
    }).catch(() => { if (current) setStatus('error'); });
    return () => { current = false; };
  }, [request,attempt]);

  const selectedSet = new Set(selected);
  const byId = new Map(agencies.map(agency => [agency.id,agency]));
  const search = normalizeAgencySearch(sharedQuery??query);
  const matches = agencies.filter(agency => agency.isActive && !selectedSet.has(agency.id)
    && (!sportOnly || agency.terminal.toLowerCase().includes('sport'))
    && normalizeAgencySearch(`${agency.codigo} ${agency.terminal} ${agency.grupo}`).includes(search));
  const label = (agency: Agency) => `${agency.codigo} · ${agency.terminal}`;

  return <>
    {sportOnly
      ? <p>Selecciona las agencias con «Sport» en el nombre que podrá ver este usuario.</p>
      : <p>Las agencias individuales se agregan a las de los grupos asignados.</p>}
    {sharedQuery===undefined&&<label className="access-search">
      <input type="search" aria-label={sportOnly?'Buscar agencias Sport':'Buscar agencias asignables'} placeholder="Código, nombre o grupo" value={query} onChange={event=>setQuery(event.target.value)}/>
    </label>}
    {status==='loading' && <p role="status">Cargando agencias…</p>}
    {status==='error' && <div className="access-error" role="alert">
      No se pudo cargar la lista de agencias. <button type="button" onClick={()=>setAttempt(value=>value+1)}>Reintentar</button>
    </div>}
    {status==='ready' && <>
      {selected.length>0 && <section className="access-permission-section">
        <h3>Agencias seleccionadas ({selected.length})</h3>
        {selected.map(id=>{
          const agency=byId.get(id);
          return <label className="access-permission-row" key={id}>
            <span><strong>{agency ? label(agency) : 'Agencia fuera del catálogo'}</strong><small>{agency?.grupo}{agency?.isActive===false ? ' · Inactiva' : ''}</small></span>
            <input type="checkbox" checked onChange={()=>onChange(selected.filter(value=>value!==id))}/>
          </label>;
        })}
      </section>}
      <section className="access-permission-section">
        <h3>Agencias disponibles</h3>
        {matches.length===0 && <p>No hay agencias disponibles para esta búsqueda.</p>}
        {matches.length>80 && <p>Se muestran las primeras 80 de {matches.length} agencias. Usa la búsqueda para encontrar otra.</p>}
        {selected.length>=500 && <p>Alcanzaste el máximo de 500 agencias individuales.</p>}
        {matches.slice(0,80).map(agency=><label className="access-permission-row" key={agency.id}>
          <span><strong>{label(agency)}</strong><small>{agency.grupo}</small></span>
          <input type="checkbox" checked={false} disabled={selected.length>=500} onChange={()=>onChange([...selected,agency.id])}/>
        </label>)}
      </section>
    </>}
  </>;
}

export function UserSportGroupPicker(picker: Props) {
  const [open,setOpen]=useState(false);
  const panel=useId();
  return <section className="access-sport-group" aria-label="Grupo Sport">
    <button type="button" className="access-permission-row access-sport-toggle" aria-expanded={open} aria-controls={panel} onClick={()=>setOpen(!open)}>
      <span>Grupo Sport ({picker.selected.length})</span><span aria-hidden="true">{open?'▴':'▾'}</span>
    </button>
    <div id={panel} hidden={!open}>{open&&<UserAgencyAssignmentPicker {...picker} sportOnly/>}</div>
  </section>;
}
