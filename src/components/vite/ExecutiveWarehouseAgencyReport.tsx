import {useEffect,useMemo,useState} from "react";
import {apiFetch} from "@/lib/api-fetch";
import {warehouseBoardUrl} from "@/lib/request-board-cache";
import type {DocumentDetail} from "./DocumentSystemModule";
import {downloadDocument,realLogoData} from "./institutionalDocumentAssets";
import {buildExecutiveSectionPdf} from "./executiveSectionPdf";
import "./executiveWarehouseAgencyReport.css";

type Agency = {id:string;codigo:string;terminal:string;grupo:string};
type Row = {
  id:number; folio:string; code:string; agency:string; group:string; groupKey:string;
  requested:string; stageAt:string; recipient:string; stage:string;
};
const collator = new Intl.Collator("es-DO",{numeric:true,sensitivity:"base"});
const date = new Intl.DateTimeFormat("es-DO",{timeZone:"America/Santo_Domingo",dateStyle:"short",timeStyle:"short",hourCycle:"h23"});
const day = new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Santo_Domingo",year:"numeric",month:"2-digit",day:"2-digit"});
const normalize = (value:string) => (value || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
  .toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const statusLabels:Record<string,string> = {
  pending:"Pendiente de recibir",received:"Recibida",approved:"Autorizada",rejected:"Rechazada",withdrawn:"Retirada",
  correction_requested:"Por corregir",cancelled:"Anulada",
};
const localDate = (value:string) => value && Number.isFinite(Date.parse(value)) ? day.format(new Date(value)) : "";
const shownDate = (value:string) => value && Number.isFinite(Date.parse(value)) ? date.format(new Date(value)) : "—";
const chronologicalDate = (value:string) => {
  const time=Date.parse(value);
  return Number.isFinite(time)?time:Number.POSITIVE_INFINITY;
};
const agencyText = (row:Row) => row.code && !row.agency.startsWith(row.code+" ") && row.agency!==row.code
  ? `${row.code} · ${row.agency}` : row.agency;

const reportModes = {
  all:{label:"Todas las solicitudes",date:"solicitud",pdf:"Solicitudes a Almacén",file:"Solicitudes"},
  pending:{label:"Pendientes de recibir",date:"envío de la solicitud",pdf:"Solicitudes pendientes de recibir",file:"Pendientes-de-recibir"},
  received:{label:"Recibidas",date:"recepción",pdf:"Solicitudes recibidas",file:"Recibidas"},
  approved:{label:"Autorizadas",date:"autorización",pdf:"Solicitudes autorizadas",file:"Autorizadas"},
  rejected:{label:"Rechazadas",date:"rechazo",pdf:"Solicitudes rechazadas",file:"Rechazadas"},
  withdrawn:{label:"Solo retiradas",date:"retiro confirmado",pdf:"Retiros de Almacén",file:"Retiros"},
} as const;
type ReportMode=keyof typeof reportModes;

function requestStage(document:DocumentDetail,requested:string) {
  if (document.status==="cancelled") return {stage:"cancelled",stageAt:""};
  if (document.status==="rejected") return {stage:"rejected",stageAt:document.decisionUtc||""};
  if (document.warehouseDelivery) return {stage:"withdrawn",stageAt:document.warehouseDelivery.at||""};
  if (document.status==="approved") return {stage:"approved",stageAt:document.decisionUtc||""};
  if (document.status==="received" || (document.status==="pending"&&document.receivedUtc)) {
    return {stage:"received",stageAt:document.receivedUtc||""};
  }
  return {stage:document.status,stageAt:document.status==="pending"?requested:""};
}

function reportRows(documents:DocumentDetail[],agencies:Agency[]) {
  const byId=new Map(agencies.map(agency=>[agency.id.toLowerCase(),agency]));
  const byCode=new Map<string,Agency|null>();
  const groups=new Map<string,string>();
  for (const agency of agencies) {
    if (agency.codigo) byCode.set(agency.codigo,byCode.has(agency.codigo)?null:agency);
    if (agency.grupo?.trim()) groups.set(normalize(agency.grupo),agency.grupo.trim());
  }
  const aliases=new Map<string,Set<string>>();
  for (const [key,group] of groups) {
    const names=[key,normalize(group.replace(/^\s*\d+\s*[-|·]\s*/,""))];
    for (const name of new Set(names.filter(Boolean))) {
      const keys=aliases.get(name) ?? new Set<string>();
      keys.add(key); aliases.set(name,keys);
    }
  }
  return documents.flatMap((document):Row[]=>{
    const request=document.warehouseRequest;
    if (!request || document.recipientDepartment!=="Almacén" || document.status==="draft") return [];
    const code=request.agencyCode?.trim() || "";
    const destination=request.destinationType?.toUpperCase();
    if ((destination && destination!=="AGENCY") || ["grupo","uso interno"].includes(normalize(code))) return [];
    const catalogAgency=byId.get(request.agencyId?.toLowerCase()) ?? byCode.get(code);
    const agency=request.agencyName?.trim() || catalogAgency?.terminal?.trim() || code;
    if (!agency) return [];
    let group=request.agencyGroup?.trim() || catalogAgency?.grupo?.trim() || "";
    if (!group) {
      const segments=agency.split("/").slice(1);
      const matched=new Set(segments.flatMap(part=>[...(aliases.get(normalize(part)) ?? [])]));
      if (matched.size===1) group=groups.get([...matched][0]) || "";
    }
    const normalizedGroup=normalize(group);
    const aliasKeys=aliases.get(normalizedGroup);
    const groupKey=!groups.has(normalizedGroup)&&aliasKeys?.size===1?[...aliasKeys][0]:normalizedGroup;
    const requested=document.sentUtc || document.createdUtc;
    return [{
      id:document.id,folio:request.number || `ALM-${document.id}`,code,agency,
      group:groups.get(groupKey) || group || "Sin grupo identificado",groupKey,
      requested,...requestStage(document,requested),
      recipient:document.warehouseDelivery?.receivedBy || "",
    }];
  });
}

async function readList<T>(url:string,signal:AbortSignal) {
  const response=await apiFetch(url,{credentials:"same-origin",cache:"no-store",signal});
  if (!response.ok) throw Error("No se pudo cargar el reporte.");
  return response.json() as Promise<T>;
}

const statusDateHeaders:Record<ReportMode,string>={
  all:"Fecha y hora de retiro",
  pending:"Fecha y hora de envío",
  received:"Fecha y hora de recepción",
  approved:"Fecha y hora de autorización",
  rejected:"Fecha y hora de rechazo",
  withdrawn:"Fecha y hora de retiro",
};
const namePart=(value:string)=>normalize(value).replaceAll(" ","-").slice(0,85);
const pageSize=20;

export default function ExecutiveWarehouseAgencyReport() {
  const [open,setOpen]=useState(false);
  const [rows,setRows]=useState<Row[]>();
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [directoryWarning,setDirectoryWarning]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const [group,setGroup]=useState("*");
  const [agency,setAgency]=useState("");
  const [mode,setMode]=useState<ReportMode>("all");
  const [from,setFrom]=useState("");
  const [to,setTo]=useState("");
  const [page,setPage]=useState(0);
  const [downloading,setDownloading]=useState(false);

  useEffect(()=>{
    if (!open) return;
    const control=new AbortController();
    setLoading(true); setError("");
    const documents=readList<DocumentDetail[]>(warehouseBoardUrl+"all",control.signal);
    const agencies=readList<{agencies:Agency[];catalogComplete?:boolean}>("/api/tickets/agencies",control.signal)
      .then(value=>({items:Array.isArray(value.agencies)?value.agencies:[],complete:Array.isArray(value.agencies)&&value.catalogComplete!==false}))
      .catch(()=>({items:[],complete:false}));
    void Promise.all([documents,agencies]).then(([list,catalog])=>{
      if (control.signal.aborted) return;
      if (!Array.isArray(list)) throw Error("El servidor no devolvió un listado de solicitudes.");
      setRows(reportRows(list,catalog.items)); setDirectoryWarning(!catalog.complete);
    }).catch(reason=>{if (!control.signal.aborted) setError((reason as Error).message);})
      .finally(()=>{if (!control.signal.aborted) setLoading(false);});
    return ()=>control.abort();
  },[open,refresh]);

  const groups=useMemo(()=>[...new Map((rows||[]).map(row=>[row.groupKey,row.group]))]
    .sort((a,b)=>collator.compare(a[1],b[1])),[rows]);
  const filtered=useMemo(()=>{
    const query=normalize(agency);
    const reportDate=(row:Row)=>mode==="all"?row.requested:row.stageAt;
    return (rows || []).filter(row=>{
      if ((group!=="*" && row.groupKey!==group) || (query && !normalize(`${row.code} ${row.agency} ${row.folio}`).includes(query))) return false;
      if (mode!=="all" && row.stage!==mode) return false;
      const dateKey=localDate(reportDate(row));
      return !(from||to) || Boolean(dateKey && (!from || dateKey>=from) && (!to || dateKey<=to));
    }).sort((a,b)=>(group==="*"?collator.compare(a.group,b.group):0)||
      chronologicalDate(reportDate(a))-chronologicalDate(reportDate(b))||a.id-b.id);
  },[rows,group,agency,mode,from,to]);
  const invalidRange=Boolean(from&&to&&from>to);
  const withdrawals=filtered.filter(row=>row.stage==="withdrawn").length;
  const reportMode=reportModes[mode];
  const columns=["Folio","Agencia / grupo","Fecha y hora de solicitud","Estado",statusDateHeaders[mode]];
  const cells=(row:Row)=>[
    row.folio,`${agencyText(row)}\n${row.group}`,shownDate(row.requested),
    statusLabels[row.stage] || row.stage || "Sin estado",
    [shownDate(mode==="all"&&row.stage!=="withdrawn"?"":row.stageAt),row.recipient].filter(Boolean).join("\n"),
  ];
  const pageCount=Math.max(1,Math.ceil(filtered.length/pageSize));
  const currentPage=Math.min(page,pageCount-1);
  const groupLabel=group==="*"?"Todos los grupos":groups.find(([key])=>key===group)?.[1] || "Grupo seleccionado";
  const exportPdf=async()=>{
    setDownloading(true); setError("");
    try {
      const pdf=await buildExecutiveSectionPdf({
        title:reportMode.pdf,subtitle:groupLabel,
        period:from||to?`${from || "Inicio"} a ${to || "Sin límite"}`:"Todos los períodos",
        metrics:[{label:mode==="withdrawn"?"Retiros":"Solicitudes",value:filtered.length},
          {label:"Agencias",value:new Set(filtered.map(row=>row.code||row.agency)).size},
          ...(mode==="all"?[{label:"Retiradas",value:withdrawals}]:[])],
        columns,rows:filtered.map(cells),
      },await realLogoData());
      downloadDocument(pdf,`Almacen-${reportMode.file}-${namePart(groupLabel)}.pdf`);
    } catch (reason) { setError((reason as Error).message); }
    finally { setDownloading(false); }
  };

  return <section className="executive-warehouse-report" aria-labelledby="executive-warehouse-title">
    <header><div><h3 id="executive-warehouse-title">Almacén por grupo y agencia</h3>
      <p>Consulta las solicitudes y los retiros confirmados de cada agencia.</p></div>
      <button type="button" aria-expanded={open} aria-controls="executive-warehouse-body" onClick={()=>setOpen(!open)}>{open?"Ocultar reporte":"Abrir reporte"}</button>
    </header>
    {open&&<div id="executive-warehouse-body">
      <div className="executive-warehouse-filters">
        <label>Reporte<select value={mode} onChange={event=>{setMode(event.target.value as typeof mode);setPage(0);}}>
          {Object.entries(reportModes).map(([key,option])=><option key={key} value={key}>{option.label}</option>)}
        </select></label>
        <label>Grupo<select value={group} onChange={event=>{setGroup(event.target.value);setPage(0);}}>
          <option value="*">Todos los grupos</option>{groups.map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select></label>
        <label>Agencia o folio<input type="search" placeholder="Código, nombre o folio" value={agency} onChange={event=>{setAgency(event.target.value);setPage(0);}}/></label>
        <label>Desde<input type="date" value={from} onChange={event=>{setFrom(event.target.value);setPage(0);}}/></label>
        <label>Hasta<input type="date" value={to} onChange={event=>{setTo(event.target.value);setPage(0);}}/></label>
      </div>
      <p className="executive-warehouse-note">Orden de la más antigua a la más reciente por fecha de {reportMode.date}. Hora de Santo Domingo.</p>
      <div className="executive-warehouse-actions">
        <strong>{invalidRange?"Rango de fechas inválido":rows?`${filtered.length.toLocaleString("es-DO")} ${mode==="withdrawn"?"retiros":"solicitudes"}${mode==="all"?` · ${withdrawals.toLocaleString("es-DO")} retiradas`:""}`:""}</strong>
        <button type="button" disabled={loading} onClick={()=>setRefresh(refresh+1)}>Actualizar</button>
        <button type="button" disabled={loading||downloading||invalidRange||!filtered.length} onClick={()=>void exportPdf()}>{downloading?"Generando PDF…":"Descargar PDF"}</button>
      </div>
      {loading&&<p role="status">Cargando solicitudes de Almacén…</p>}
      {error&&<p role="alert">{error}</p>}
      {directoryWarning&&<p role="status">El catálogo de agencias está incompleto. Se muestran los grupos guardados y las coincidencias disponibles.</p>}
      {!invalidRange&&!!filtered.length&&<div className="executive-warehouse-table"><table>
        <thead><tr>{columns.map(column=><th scope="col" key={column}>{column}</th>)}</tr></thead>
        <tbody>{filtered.slice(currentPage*pageSize,(currentPage+1)*pageSize).map(row=><tr key={row.id}>
          {cells(row).map((value,index)=><td key={columns[index]}>{value}</td>)}
        </tr>)}</tbody>
      </table></div>}
      {!loading&&!invalidRange&&rows&&!filtered.length&&<p>No hay registros con estos filtros.</p>}
      {!invalidRange&&pageCount>1&&<nav aria-label="Páginas del reporte de Almacén">
        <button type="button" disabled={!currentPage} onClick={()=>setPage(currentPage-1)}>Anterior</button>
        <span>Página {currentPage+1} de {pageCount}</span>
        <button type="button" disabled={currentPage===pageCount-1} onClick={()=>setPage(currentPage+1)}>Siguiente</button>
      </nav>}
    </div>}
  </section>;
}
