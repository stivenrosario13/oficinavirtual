import {useEffect,useMemo,useState} from 'react';
import {ArrowUpRight,type LucideIcon} from 'lucide-react';
import {apiFetch} from '@/lib/api-fetch';
import './portalHomeDashboard.css';

export type PortalHomeModule={
 id:string;title:string;description:string;icon:LucideIcon;accent?:'cyan'|'violet';onSelect:()=>void;
};
type Metric={department:string;tickets:number;findings:number;solutions:number};
type Department={code:string;name:string;isActive:boolean};
type Agency={id:string;codigo:string;terminal:string;grupo:string};
type Ticket={id:string;codigo:string;grupo:string;status:string};
type WarehouseRequest={id:number;department:string;status:string};
type State<T>={data?:T;failed?:boolean};
type Tab='departments'|'groups'|'agencies'|'warehouse';
type Sources={
 metrics:Metric[];departments:Department[];agencies:Agency[];warehouse:WarehouseRequest[];tickets:Ticket[];
};
const departmentLabels:Record<string,string>={
 TECHNOLOGY:'Tecnología',GENERAL_SERVICES:'Servicios Generales',HUMAN_RESOURCES:'Recursos Humanos',
 ADMINISTRATIVE:'Administración',WAREHOUSE:'Almacén',WORKSHOP:'Taller',COMMUNICATION:'Comunicación',
 COMMERCIALIZATION:'Comercialización',TREASURY:'Tesorería',ACCOUNTING:'Contabilidad',GENERAL_AUDIT:'Auditoría General',
 VAULT:'Bóveda',CASHIER:'Caja',SUPERVISION:'Supervisión',TECHNICAL_FAILURE:'Avería Técnica',CALL_CENTER:'Call Center',
};
const tabLabels:Record<Tab,string>={departments:'Departamentos',groups:'Grupos',agencies:'Agencias',warehouse:'Solicitudes a Almacén'};
const fmt=new Intl.NumberFormat('es-DO');
const normalize=(text:string)=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const ticketStages={active:new Set(['OPEN','IN_PROGRESS','PENDING']),solved:new Set(['RESOLVED','CLOSED'])};
const countValue=(value:number|undefined)=>value===undefined?'—':fmt.format(value);
const list=(value:unknown):unknown[]=>{
 if(!Array.isArray(value))throw Error('Respuesta incompleta');
 return value;
};
async function readHomeData<T>(url:string,signal:AbortSignal){
 const response=await apiFetch(url,{credentials:'same-origin',cache:'no-store',signal});
 if(!response.ok)throw Error('No se pudo consultar');
 return response.json() as Promise<T>;
}

const quickAccessGroups = [
 { title: 'Trabajo diario', ids: ['service-turns','reception-register','support','offline-tickets','audit','warehouse-requests','warehouse','warehouse-control','workshop','reception','forms','manager-files','files','live-queue'] },
 { title: 'Consultas y reportes', ids: ['control-panel','contracts','locations','reports','operational-audit'] },
 { title: 'Administración', ids: ['users','agency-directory','administration','storage'] },
];

export default function PortalHome({modules}:{modules:PortalHomeModule[]}){
 const byId = new Map(modules.map(module=>[module.id,module]));
 const groups = quickAccessGroups.map(({title,ids})=>({
  title, entries: ids.flatMap(id=>byId.has(id)?[byId.get(id)!]:[]),
 }));
 const otherModules = modules.filter(({id})=>!quickAccessGroups.some(group=>group.ids.includes(id)));
 if(otherModules.length)groups.push({title:'Otras secciones',entries:otherModules});
 return <section className="portal-home-dashboard portal-home-welcome" aria-labelledby="portal-home-title">
  <header className="portal-home-hero">
   <div className="portal-home-intro">
    <p className="portal-home-brand-label">Grupo Tejeda</p>
    <h1 id="portal-home-title">Oficina Virtual</h1>
    <p>El portal de Grupo Tejeda para gestionar tickets, solicitudes y documentos, y consultar la actividad de las agencias.</p>
   </div>
   <div className="portal-home-logo"><img src="/loto-real-logo-transparent.png" alt="Loto Real" /></div>
  </header>
  {modules.length>0&&<section className="portal-home-actions" aria-labelledby="portal-home-access">
   <h2 id="portal-home-access">Accesos rápidos</h2>
   <nav aria-labelledby="portal-home-access">
    {groups.filter(group=>group.entries.length).map(({title,entries})=><section key={title} className="portal-home-action-group" aria-label={title}>
     <h3>{title}</h3>
     <div className="portal-home-links">{entries.map(({id,title,description,icon:Icon,onSelect})=><button type="button" key={id} onClick={onSelect}>
      <span className="portal-home-action-icon"><Icon aria-hidden="true"/></span>
      <span className="portal-home-action-copy"><strong>{title}</strong><small>{description}</small></span>
      <ArrowUpRight className="portal-home-action-arrow" aria-hidden="true"/>
     </button>)}</div>
    </section>)}
   </nav>
  </section>}
 </section>;
}

export function PortalControlPanel({modules,allDepartments,canViewFindings,canViewDocuments}:{
 modules:PortalHomeModule[];allDepartments:boolean;
 canViewFindings:boolean;canViewDocuments:boolean;
}){
 const showSupport=modules.some(m=>m.id==='support');
 const showDirectory=modules.some(m=>m.id==='locations'||m.id==='agency-directory');
 const showWarehouse=canViewDocuments&&modules.some(m=>m.id==='warehouse'||m.id==='warehouse-control'||m.id==='warehouse-requests');
 const [sources,setSources]=useState<{[K in keyof Sources]:State<Sources[K]>}>({metrics:{},departments:{},agencies:{},warehouse:{},tickets:{}});
 const [selectedTab,setTab]=useState<Tab|null>(null),[query,setQuery]=useState(''),[page,setPage]=useState(0),[revision,refresh]=useState(0);
 const currentTabs:Tab[]=[...(showSupport?['departments'] as const:[]),...(showDirectory?['groups','agencies'] as const:[]),...(showWarehouse?['warehouse'] as const:[])];
 const tab=selectedTab&&currentTabs.includes(selectedTab)?selectedTab:currentTabs[0];
 const [ticketDetails,setTicketDetails]=useState(false);
 useEffect(()=>{
  const control=new AbortController();
  const attempt=<K extends keyof Sources>(key:K,work:Promise<Sources[K]>)=>{
   work.then(data=>{if(!control.signal.aborted)setSources(current=>({...current,[key]:{data}}));})
    .catch(()=>{if(!control.signal.aborted)setSources(current=>({...current,[key]:{...current[key],failed:true}}));});
  };
  const read=<T,>(url:string)=>readHomeData<T>(url,control.signal);
  if(showDirectory)attempt('agencies',read<{agencies:Agency[];catalogComplete?:boolean}>('/api/tickets/agencies').then(result=>{
   if(result.catalogComplete===false)throw Error('Directorio incompleto');
   return list(result.agencies) as Agency[];
  }));
  if(showSupport){
   attempt('metrics',read<{metrics:Metric[]}>('/api/support/metrics').then(result=>list(result.metrics) as Metric[]));
   if(allDepartments)attempt('departments',read<{departments:Department[]}>('/api/support/catalog').then(result=>(list(result.departments) as Department[]).filter(row=>row.isActive)));
  }
  if(showWarehouse)attempt('warehouse',read<WarehouseRequest[]>('/api/institutional-documents/warehouse-queue').then(result=>list(result) as WarehouseRequest[]));
  return()=>control.abort();
 },[revision,showSupport,showDirectory,showWarehouse,allDepartments]);
 useEffect(()=>{
  if(!showSupport||!ticketDetails)return;
  const control=new AbortController();
  readHomeData<{tickets:Ticket[]}>('/api/tickets',control.signal)
   .then(result=>list(result.tickets) as Ticket[])
   .then(data=>{if(!control.signal.aborted)setSources(current=>({...current,tickets:{data}}));})
   .catch(()=>{if(!control.signal.aborted)setSources(current=>({...current,tickets:{...current.tickets,failed:true}}));});
  return()=>control.abort();
 },[ticketDetails,showSupport,revision]);

 const directory=useMemo(()=>{
  const byGroup=new Map<string,{name:string;agencies:number;active:number;solved:number}>();
  const byAgency=new Map<string,{active:number;solved:number}>();
  for(const agency of sources.agencies.data||[]){
   const key=normalize(agency.grupo);
   if(key){
    const group=byGroup.get(key)||{name:agency.grupo,agencies:0,active:0,solved:0};
    group.agencies++;
    byGroup.set(key,group);
   }
  }
  for(const ticket of sources.tickets.data||[]){
   const key=normalize(ticket.grupo),agencyKey=key+'\0'+normalize(ticket.codigo);
   const counter=byAgency.get(agencyKey)||{active:0,solved:0};
   const active=Number(ticketStages.active.has(ticket.status)),solved=Number(ticketStages.solved.has(ticket.status));
   counter.active+=active;counter.solved+=solved;byAgency.set(agencyKey,counter);
   const group=byGroup.get(key);
   if(group){group.active+=active;group.solved+=solved;}
  }
  return {byGroup,byAgency};
 },[sources.agencies.data,sources.tickets.data]);
 const warehouse=useMemo(()=>{
  const result=new Map<string,{total:number;pending:number}>();
  let total=0,pending=0;
  for(const row of sources.warehouse.data||[]){
   if(row.status==='draft')continue;
   const group=result.get(row.department)||{total:0,pending:0};
   const open=Number(['pending','received','correction_requested'].includes(row.status));
   group.total++;group.pending+=open;total++;pending+=open;
   result.set(row.department,group);
  }
  return {result,total,pending};
 },[sources.warehouse.data]);
 const metricTotal=(field:keyof Pick<Metric,'tickets'|'findings'|'solutions'>)=>sources.metrics.data?.reduce((sum,row)=>sum+row[field],0);
 const departmentalRows=useMemo(()=>{
  const names=new Map(sources.departments.data?.map(row=>[row.code,row.name]));
  for(const metric of sources.metrics.data||[]) {
   if(!names.has(metric.department))names.set(metric.department,departmentLabels[metric.department]||metric.department);
  }
  const metrics=new Map(sources.metrics.data?.map(row=>[row.department,row]));
  return Array.from(names,([key,title])=>{
   const metric=metrics.get(key);
   const values=[metric?.tickets,...(canViewFindings?[metric?.findings]:[]),metric?.solutions]
    .map(value=>sources.metrics.data?value??0:undefined);
   return {key,title,detail:'',values};
  });
 },[sources.departments.data,sources.metrics.data,canViewFindings]);
 const failureNotice=Object.values(sources).some(value=>value.failed);
 const numberOfGroups=sources.agencies.data?directory.byGroup.size:undefined;
 const switchTab=(next:Tab)=>{
  setTab(next);setQuery('');setPage(0);
  if(next==='groups'||next==='agencies')setTicketDetails(true);
 };
 const ticketColumn=(value:number|undefined)=>sources.tickets.data?(value??0):undefined;
 const rows=tab==='departments'
  ? departmentalRows
  : tab==='groups'
  ? Array.from(directory.byGroup.entries(),([key,g])=>({key,title:g.name,detail:'',values:showSupport?[g.agencies,ticketColumn(g.active),ticketColumn(g.solved)]:[g.agencies]}))
  : tab==='agencies'
  ? (sources.agencies.data||[]).map(a=>{const summary=directory.byAgency.get(normalize(a.grupo)+'\0'+normalize(a.codigo));return {key:a.id,title:a.terminal,detail:[a.codigo,a.grupo].filter(Boolean).join(' · '),values:showSupport?[ticketColumn(summary?.active),ticketColumn(summary?.solved)]:[]};})
  : Array.from(warehouse.result.entries(),([key,d])=>({key,title:departmentLabels[key]||key,detail:'',values:[d.total,d.pending]}));
 const headers=tab==='departments'?['Tickets activos',...(canViewFindings?['Hallazgos activos']:[]),'Soluciones']:
  tab==='groups'?['Agencias',...(showSupport?['Tickets activos','Tickets resueltos']:[])]:
  tab==='agencies'?(showSupport?['Tickets activos','Tickets resueltos']:[]):['Solicitudes','Pendientes de autorizar'];
 const filtered=rows.filter(row=>normalize(row.title+' '+row.detail).includes(normalize(query))).sort((a,b)=>a.title.localeCompare(b.title,'es-DO',{numeric:true}));
 const pages=Math.max(1,Math.ceil(filtered.length/12)),current=Math.min(page,pages-1);
 const selectedSource=tab==='departments'?sources.metrics:tab==='warehouse'?sources.warehouse:sources.agencies;
 const focusBreakdown=(next:Tab,term='')=>{
  switchTab(next);
  setQuery(term);
  document.getElementById('portal-home-breakdown')?.focus();
 };
 const topDepartments=departmentalRows.filter(row=>(row.values[0]??0)>0)
  .sort((a,b)=>(b.values[0]??0)-(a.values[0]??0)).slice(0,5);
 const maxDepartmentTickets=topDepartments[0]?.values[0]||1;
 const cards=[
  ...(showSupport?[['Departamentos',allDepartments?sources.departments.data?.length:sources.metrics.data?.length,'departments'],['Tickets activos',metricTotal('tickets'),'departments'],['Soluciones registradas',metricTotal('solutions'),'departments']] as const:[]),
  ...(showSupport&&canViewFindings?[['Hallazgos activos',metricTotal('findings'),'departments']] as const:[]),
  ...(showDirectory?[['Grupos',numberOfGroups,'groups'],['Agencias',sources.agencies.data?.length,'agencies']] as const:[]),
  ...(showWarehouse?[['Solicitudes a Almacén',sources.warehouse.data?warehouse.total:undefined,'warehouse']] as const:[]),
 ];
 return <section className="portal-home-dashboard" aria-labelledby="portal-home-counts">
  <section><header className="portal-home-section-head portal-control-header"><h1 id="portal-home-counts">Panel de control general</h1>
   <button type="button" className="portal-home-refresh" onClick={()=>refresh(value=>value+1)}><span aria-hidden="true">↻</span> Actualizar indicadores</button></header>
   {failureNotice&&<p role="status" className="portal-home-warning">Algunos indicadores no se pudieron actualizar. Usa «Actualizar indicadores» para reintentar.</p>}
   <div className="portal-home-kpis" data-total={cards.length}>{cards.map(([label,value,target])=><button type="button" key={label} onClick={()=>focusBreakdown(target)}>
    <span>{label}</span><strong>{countValue(value)}</strong><small>Ver desglose <span aria-hidden="true">↗</span></small>
   </button>)}</div>
  </section>
  {showSupport&&
   <section className="portal-home-priorities" aria-labelledby="portal-home-priorities">
    <h2 id="portal-home-priorities">Departamentos con más tickets activos</h2>
    {topDepartments.length?<ul>{topDepartments.map(({key,title,values})=><li key={key}>
     <button type="button" onClick={()=>focusBreakdown('departments',title)}>
      <span>{title}</span><strong>{countValue(values[0])}</strong>
      <i aria-hidden="true"><b style={{width:`${(values[0]??0)/maxDepartmentTickets*100}%`}}/></i>
     </button>
    </li>)}</ul>:<p role="status">{sources.metrics.failed?'Conteos no disponibles.':sources.metrics.data?'No hay tickets activos.':'Cargando conteos…'}</p>}
   </section>}
  {tab&&<section className="portal-home-detail" aria-labelledby="portal-home-breakdown"><div className="portal-home-section-head"><h2 id="portal-home-breakdown" tabIndex={-1}>Desglose de la operación</h2></div>
   <nav aria-label="Desgloses del panel">{currentTabs.map(value=><button type="button" key={value} aria-pressed={tab===value} onClick={()=>switchTab(value)}>{tabLabels[value]}</button>)}</nav>
   <label className="portal-home-filter"><span>Buscar en {tabLabels[tab].toLowerCase()}</span><input type="search" value={query} onChange={event=>{setQuery(event.target.value);setPage(0);}}/></label>
   {!selectedSource.data?<p role="status">{selectedSource.failed?'Datos no disponibles.':'Cargando indicadores…'}</p>:<>
    {(tab==='groups'||tab==='agencies')&&showSupport&&!sources.tickets.data&&<p role="status">{sources.tickets.failed?'Conteos de tickets no disponibles.':'Cargando conteos de tickets…'}</p>}
    <div className="portal-home-table"><table><thead><tr><th scope="col">{tabLabels[tab]}</th>{headers.map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{filtered.slice(current*12,(current+1)*12).map(row=><tr key={row.key}><th scope="row">{row.title}{row.detail&&<small>{row.detail}</small>}</th>{row.values.map((value,index)=><td key={headers[index]}><span className="portal-home-cell-label" aria-hidden="true">{headers[index]}</span>{countValue(value)}</td>)}</tr>)}</tbody></table></div>
    {!filtered.length&&<p>No hay registros para mostrar.</p>}
    {pages>1&&<div className="portal-home-pages"><button type="button" disabled={current===0} onClick={()=>setPage(current-1)}>Anterior</button><span>Página {current+1} de {pages}</span><button type="button" disabled={current===pages-1} onClick={()=>setPage(current+1)}>Siguiente</button></div>}
   </>}
  </section>}
 </section>;
}
