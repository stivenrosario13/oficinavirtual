import { useRef, useState } from "react";
import { Map as MapIcon, MapPin } from "lucide-react";
import "./evidenceAtlasMap.css";

type EvidenceLocation = {
  latitude:number;
  longitude:number;
  accuracy:number;
  terminal:string;
  sector?:string|null;
  municipio?:string|null;
  provincia?:string|null;
  direccion?:string|null;
};

const scales = [
  {label:"Zona", latitude:.045, longitude:.065, zoom:13},
  {label:"Sector", latitude:.008, longitude:.012, zoom:16},
  {label:"Calle", latitude:.0014, longitude:.0022, zoom:19},
] as const;
const satelliteMap = "https://www.arcgis.com/apps/Embed/index.html";
const streetsMap = "https://www.openstreetmap.org/export/embed.html";
const sharedSatelliteMaps = readSharedSatelliteMaps(import.meta.env.VITE_ATLAS_SHARED_SATELLITE_MAPS);

function readSharedSatelliteMaps(configuration?: string): Map<string, string> {
  const maps = new Map<string, string>();
  if (!configuration) return maps;

  try {
    const entries: unknown = JSON.parse(configuration);
    if (!entries || typeof entries !== "object" || Array.isArray(entries)) return maps;

    for (const [coordinates, value] of Object.entries(entries)) {
      if (typeof value !== "string") continue;
      try {
        const url = new URL(value);
        if (url.origin === "https://www.google.com" && !url.username && !url.password &&
            url.pathname === "/maps/embed" && url.searchParams.has("pb")) {
          maps.set(coordinates, url.href);
        }
      } catch {
        // An invalid entry leaves the public satellite map available at that point.
      }
    }
  } catch {
    // A missing or invalid configuration leaves the public satellite map available.
  }
  return maps;
}

export default function EvidenceAtlasMap({latest}:{latest?:EvidenceLocation}) {
  const [layer,setLayer] = useState<"satellite"|"streets">("satellite");
  const [scale,setScale] = useState(2);
  const [recenter,setRecenter] = useState(0);
  const [expanded,setExpanded] = useState(false);
  const expandedMap = useRef<HTMLDialogElement>(null);
  const frame = scales[scale];
  const latitude = latest?.latitude;
  const longitude = latest?.longitude;
  const hasLocation = typeof latitude==="number" && typeof longitude==="number" &&
    Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude)<=85 && Math.abs(longitude)<=180 && (latitude!==0 || longitude!==0);
  const coordinates = hasLocation ? `${latitude},${longitude}` : "";
  const streetsQuery = hasLocation ? new URLSearchParams({
    bbox:[
      Math.max(-180,longitude-frame.longitude),Math.max(-85,latitude-frame.latitude),
      Math.min(180,longitude+frame.longitude),Math.min(85,latitude+frame.latitude),
    ].join(","),
    layer:"mapnik",
    marker:coordinates,
  }) : null;
  const satelliteQuery = hasLocation ? new URLSearchParams({
    webmap:"28e2fdce73a5455c9722b9fb24131ed5",
    center:`${longitude},${latitude}`,
    level:String(frame.zoom),
    marker:`${longitude};${latitude}`,
    zoom:"true",
    scale:"true",
    disable_scroll:"true",
  }) : null;
  const sharedSatelliteUrl = hasLocation && layer === "satellite" && frame.label === "Calle"
    ? sharedSatelliteMaps.get(`${latitude.toFixed(5)},${longitude.toFixed(5)}`)
    : undefined;
  const googleSatelliteQuery = new URLSearchParams({
    api:"1", map_action:"map", center:coordinates, zoom:String(frame.zoom), basemap:"satellite",
  });
  const mapUrl = sharedSatelliteUrl ?? (layer === "satellite" ? `${satelliteMap}?${satelliteQuery}` : `${streetsMap}?${streetsQuery}`);
  const sector = latest?.sector?.trim();
  const municipality = latest?.municipio?.trim();
  const province = latest?.provincia?.trim();
  const jurisdiction = [...new Set([municipality,province].filter(Boolean))].join(" · ");
  const renderMap = () => <iframe
    key={`${layer}-${recenter}`}
    title={layer==="satellite"?"Mapa satelital de la evidencia":"Mapa de calles de la evidencia"}
    src={mapUrl}
    loading={expanded?"eager":"lazy"}
    referrerPolicy={sharedSatelliteUrl?"strict-origin-when-cross-origin":undefined}
  />;

  return (
    <section className="admin-map-panel evidence-atlas-map" aria-label="Atlas de evidencias">
      <div className="admin-map-title">
        <span><MapIcon aria-hidden="true" /> Atlas de evidencias</span>
        <small>Último levantamiento registrado</small>
      </div>
      {hasLocation ? <>
        <div className="evidence-atlas-toolbar">
          <div role="group" aria-label="Tipo de mapa">
            <button type="button" aria-pressed={layer==="satellite"} onClick={()=>setLayer("satellite")}>Satélite</button>
            <button type="button" aria-pressed={layer==="streets"} onClick={()=>setLayer("streets")}>Calles</button>
          </div>
          <div role="group" aria-label="Nivel de detalle del mapa">
            {scales.map(({label},index)=><button type="button" key={label} aria-pressed={scale===index} onClick={()=>{setScale(index);setRecenter(value=>value+1);}}>{label}</button>)}
          </div>
          <button type="button" className="evidence-atlas-center" onClick={()=>setRecenter(value=>value+1)}>Centrar marcador</button>
          <button type="button" aria-haspopup="dialog" onClick={()=>{if(expandedMap.current){expandedMap.current.showModal();setExpanded(true);}}}>Ampliar mapa</button>
        </div>
        {!expanded&&renderMap()}
        <dialog className="evidence-atlas-expanded" ref={expandedMap} aria-label="Atlas de evidencias ampliado" onClose={()=>setExpanded(false)}>
          <header><strong>{latest?.terminal||"Atlas de evidencias"}</strong>
            <button type="button" autoFocus onClick={()=>expandedMap.current?.close()}>Cerrar mapa</button>
          </header>
          {expanded&&renderMap()}
        </dialog>
      </> : <div className="admin-map-empty"><MapPin aria-hidden="true" /> {latest?"Ubicación no disponible":"Sin auditorías todavía"}</div>}
      <div className="admin-map-caption evidence-atlas-caption">
        <MapPin aria-hidden="true" />
        <div>
          <strong>{latest?.terminal||"Esperando evidencia"}</strong>
          {sector&&<small>Sector / barrio: {sector}</small>}
          {jurisdiction&&<small>{jurisdiction}</small>}
          {latest?.direccion?.trim()&&<small>{latest.direccion.trim()}</small>}
          {hasLocation&&<small>
            {latitude.toFixed(5)}, {longitude.toFixed(5)}
            {typeof latest?.accuracy==="number"&&Number.isFinite(latest.accuracy)&&` · Precisión ±${Math.round(latest.accuracy)} m`}
          </small>}
        </div>
        {hasLocation&&<a href={`https://www.google.com/maps/@?${googleSatelliteQuery}`} target="_blank" rel="noopener noreferrer">Ver satélite en Google Maps</a>}
      </div>
    </section>
  );
}
