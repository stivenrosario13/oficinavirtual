import { useEffect, useMemo, useRef, useState } from "react";
import "../../geo-atlas-2026.css";
import {
  AlertTriangle,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  ExternalLink,
  LoaderCircle,
  MapPin,
  Navigation,
  Satellite,
  ShieldCheck,
  Sparkles,
  UserRound,
} from "lucide-react";
import { GEO_SOURCE_BROWSER, MAX_GPS_ACCURACY_METERS } from "@/lib/constants";
import {locatePhoto,photoDistance,photoLocationMatches,PRIMARY_AUDIT_PHOTO_MATCH_RADIUS_METERS,type PhotoGeo} from '@/lib/audit-photo-gps';
export {locatePhoto,type PhotoGeo} from '@/lib/audit-photo-gps';
import { optimizeCameraPhoto } from "@/lib/camera-photo";
import { readJsonWithTimeout, fetchJsonWithTimeout } from "@/lib/read-json-timeout";
import { fieldAuditScope, fieldAuditStorage, syncFieldAudits } from "@/lib/field-audit-offline";

type Agency = {
  id: string;
  codigo: string;
  terminal: string;
  expectedLatitude?: number | null;
  expectedLongitude?: number | null;
  auditCount?: number;
  lastAuditedAt?: string | null;
  direccion?: string | null;
  sector?: string | null;
  municipio?: string | null;
  provincia?: string | null;
};

type Geo = {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  capturedAt: string;
  source: string;
};


type PhotoItem = { file: File | null; geo: PhotoGeo | null; preview: string; capturedAt?: string };
type Answers = { painted: string; razaSticker: string; realSticker: string; lotekaRemoved: string; damageFound: string; printerMaintained: string; inverterPresent: string; batteryPresent: string; cashBoxType: string };
const damageOptions = [
  { value: "WIRING", label: "Fallas de cableado", priority: "Alta" },
  { value: "SCREENS", label: "Pantallas o monitores", priority: "Alta" },
  { value: "CONNECTIVITY", label: "Conectividad", priority: "Crítica" },
  { value: "GENERAL_PAINTING", label: "Pintura", priority: "Baja" },
  { value: "GENERAL_INVERTER", label: "Inversor", priority: "Alta" },
  { value: "GENERAL_BATTERIES", label: "Baterías", priority: "Alta" },
  { value: "GENERAL_RESTRUCTURING", label: "Reestructuración física / Sheetrock", priority: "Media" },
  { value: "GENERAL_LIGHTING", label: "Iluminación", priority: "Media" },
  { value: "GENERAL_METALWORK", label: "Herrería", priority: "Media" },
  { value: "GENERAL_GENERATOR_REQUEST", label: "Requisición planta", priority: "Alta" },
  { value: "GENERAL_ELECTRICAL", label: "Avería eléctrica", priority: "Crítica" },
  { value: "GENERAL_SHUTTER", label: "Falla en el shutter", priority: "Alta" },
  { value: "GENERAL_OTHER", label: "Otro servicio general", priority: "Media" },
];
type Address = { direccion: string; sector: string; municipio: string; provincia: string; displayName?: string };
type AddressResponse = Partial<Address> & { complete?: boolean; source?: string };
type Result = {
  profileId: string;
  uploadToken: string;
  geolocation?: Geo;
  address?: Address;
  distanceMeters?: number | null;
  photosUploaded?: number;
  submittedAt?: string;
  locationSpreadMeters?: number;
  bestPhotoTitle?: string;
};



const evidence = [
  { key: "frontal", action: "Acción 1", title: "Foto frontal de la banca", help: "Incluye toldo, mostrador y estructura física completa." },
  { key: "operativa", action: "Acción 2", title: "Foto pantalla de Raza", help: "El monitor operativo debe verse claro e íntegro." },
  { key: "entorno", action: "Acción 3", title: "Foto Rapidita Extraordinaria", help: "Certifica su estado físico y visual en el lugar." },
] as const;

const questions: Array<{ key: keyof Answers; title: string; help: string; allowNotApplicable?: boolean }> = [
  { key: "painted", title: "¿La agencia fue pintada?", help: "Valida paredes internas y externas con los colores oficiales." },
  { key: "razaSticker", title: "¿Fue colocado el sticker de raza?", help: "Inspecciona el mostrador y los puntos de contacto visual." },
  { key: "realSticker", title: "¿Fue colocado el sticker de Real?", help: "Comprueba colocación, visibilidad y limpieza del vinil." },
  { key: "lotekaRemoved", title: "¿Fue retirada toda la publicidad de Loteka?", help: "Confirma que no exista material antiguo o no autorizado." },
  { key: "damageFound", title: "¿Hubo alguna avería durante el levantamiento?", help: "Reporta y clasifica fallas de Tecnología o Servicios Generales." },
  { key: "printerMaintained", title: "¿Le dieron mantenimiento a la impresora?", help: "Confirma si la impresora recibió limpieza, revisión y mantenimiento preventivo.", allowNotApplicable: true },
  { key: "cashBoxType", title: "¿Qué tipo de caja tiene la agencia?", help: "Indica si utiliza caja registradora, caja de madera o si no tiene ninguna." },
];

const levantamientoOrdinal = (number: number) => {
  const names = ["primer", "segundo", "tercer", "cuarto", "quinto", "sexto", "séptimo", "octavo", "noveno", "décimo"];
  return names[number - 1] || `${number}.º`;
};

const equipmentQuestions = [
  { key: "inverterPresent", photoKey: "inversor", title: "¿Tiene inversor?", photoTitle: "Fotografía del inversor", help: "Selecciona Sí para abrir la cámara y registrar el inversor con GPS, precisión y hora." },
  { key: "batteryPresent", photoKey: "bateria", title: "¿Tiene batería?", photoTitle: "Fotografía de la batería", help: "Selecciona Sí para abrir la cámara y registrar la batería con GPS, precisión y hora." },
] as const;

function haversine(lat1: number, lon1: number, lat2: number, lon2: number) {
  const radius = 6_371_000;
  const p = Math.PI / 180;
  const dLat = (lat2 - lat1) * p;
  const dLon = (lon2 - lon1) * p;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * p) * Math.cos(lat2 * p) * Math.sin(dLon / 2) ** 2;
  return radius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default function EmployeeAuditForm({ agency, group, onBack, onComplete, offlineOwnerId, noGps = false }: {
  agency: Agency;
  group: string;
  onBack: () => void;
  onComplete: (result: Result) => void;
  offlineOwnerId?: string;
  noGps?: boolean;
}) {
  const draftKey = `draft:${offlineOwnerId}:${agency.id}`;
  const pendingSubmission = useRef<{ profileId: string; uploadToken: string } | null>(null);
  const captureInFlight = useRef(false);
  const active = useRef(true);
  const previews = useRef(new Set<string>());
  const editedFields = useRef(new Set<string>());
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      previews.current.forEach(url => URL.revokeObjectURL(url));
      previews.current.clear();
    };
  }, []);
  function releasePreview(url: string) {
    if (url) { URL.revokeObjectURL(url); previews.current.delete(url); }
  }
  const [tab, setTab] = useState<"photos" | "employee" | "check">("photos");
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState("");
  const [geocoding, setGeocoding] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState(noGps ? "Las fotos se preparan en este dispositivo." : "Toma las fotografías con GPS. La dirección se completará al continuar a los datos del empleado.");
  const [queued, setQueued] = useState(false);
  const [draftReady, setDraftReady] = useState(!offlineOwnerId);
  const submissionId = useRef<string | undefined>(undefined);
  const [observation, setObservation] = useState("");
  const [form, setForm] = useState({ employeeName: "", employeeCode: "", direccion: agency.direccion || "",
    sector: agency.sector || "", municipio: agency.municipio || "", provincia: agency.provincia || "", website: "" });
  const [answers, setAnswers] = useState<Answers>({ painted: "", razaSticker: "", realSticker: "", lotekaRemoved: "", damageFound: "", printerMaintained: "", inverterPresent: "", batteryPresent: "", cashBoxType: "" });
  const [damageTypes, setDamageTypes] = useState<string[]>([]);
  useEffect(() => { if (answers.damageFound !== "yes" && damageTypes.length) setDamageTypes([]); }, [answers.damageFound, damageTypes.length]);
  const [items, setItems] = useState<Record<string, PhotoItem>>({
    frontal: { file: null, geo: null, preview: "" },
    operativa: { file: null, geo: null, preview: "" },
    entorno: { file: null, geo: null, preview: "" },
    inversor: { file: null, geo: null, preview: "" },
    bateria: { file: null, geo: null, preview: "" },
  });
  useEffect(() => {
    if (!offlineOwnerId) return;
    let mounted = true;
    void (async () => {
      try {
        const stored = await fieldAuditStorage().get<{
          tab: typeof tab; form: typeof form; answers: Answers; damageTypes: string[]; observation: string;
          photos: Record<string, { file: File; capturedAt?: string; geo?: PhotoGeo | null }>;
        }>(draftKey);
        if (!mounted || !stored) return;
        setItems(current => {
          const restored = { ...current };
          for (const [key, photo] of Object.entries(stored.photos)) {
            if (!(key in restored)) continue;
            const preview = /^image\/(jpeg|png|webp)$/i.test(photo.file.type) ? URL.createObjectURL(photo.file) : "";
            if (preview) previews.current.add(preview);
            restored[key] = { ...photo, geo: photo.geo ?? null, preview };
          }
          return restored;
        });
        setForm(stored.form);
        setAnswers(stored.answers);
        setDamageTypes(stored.damageTypes);
        setObservation(stored.observation);
        setTab(stored.tab);
        setStatus("Se recuperó la auditoría guardada en el dispositivo.");
      } catch (reason) {
        if (mounted) setError((reason as Error).message);
      } finally { if (mounted) setDraftReady(true); }
    })();
    return () => { mounted = false; };
  }, [draftKey, offlineOwnerId]);

  useEffect(() => {
    if (!offlineOwnerId || !draftReady || queued || busy) return;
    const photos = Object.fromEntries(Object.entries(items).filter(([,item]) => item.file)
      .map(([key,item]) => [key,{file:item.file,capturedAt:item.capturedAt,geo:item.geo}]));
    if (!Object.keys(photos).length && !form.employeeName && !Object.values(answers).some(Boolean)) return;
    void (async () => {
      try { await fieldAuditStorage().put(draftKey, {tab,form,answers,damageTypes,observation,photos}); }
      catch { if (active.current) setError("El dispositivo no pudo guardar el borrador. Revisa el espacio disponible."); }
    })();
  }, [offlineOwnerId,draftReady,queued,busy,draftKey,tab,form,answers,damageTypes,observation,items]);

  const readyPhotos = evidence.filter((item) => items[item.key].file && (noGps || items[item.key].geo)).length;
  const photoReadings = evidence.flatMap((meta) => items[meta.key].geo ? [{ meta, geo: items[meta.key].geo! }] : []);
  const bestReading = photoReadings.reduce<(typeof photoReadings)[number] | null>((best, current) => !best || current.geo.accuracy < best.geo.accuracy ? current : best, null);
  const bestGeo = bestReading?.geo ?? null;
  const locationSpreadMeters = bestGeo ? Math.max(0, ...photoReadings.map((reading) => haversine(bestGeo.latitude, bestGeo.longitude, reading.geo.latitude, reading.geo.longitude))) : 0;
  const locationVerified = readyPhotos === 3 && (noGps || !!bestGeo && photoReadings.every(reading=>photoLocationMatches(bestGeo,reading.geo,PRIMARY_AUDIT_PHOTO_MATCH_RADIUS_METERS)));
  const approximateLocation = Object.values(items).some(item=>item.geo&&item.geo.accuracy>MAX_GPS_ACCURACY_METERS);
  const answerCount = Object.values(answers).filter(Boolean).length;
  const equipmentEvidenceReady = equipmentQuestions.every((question) => answers[question.key] !== "yes" || Boolean(items[question.photoKey].file && (noGps || items[question.photoKey].geo && bestGeo && photoLocationMatches(bestGeo,items[question.photoKey].geo!))));
  const damageClassificationReady = answers.damageFound !== "yes" || damageTypes.length > 0;
  const verificationReady = answerCount === 9 && equipmentEvidenceReady && damageClassificationReady;
  const addressOk = Boolean(form.direccion.trim() && form.sector.trim() && form.municipio.trim() && form.provincia.trim());
  const employeeOk = Boolean(form.employeeName.trim() && addressOk);
  const distanceMeters = useMemo(() => bestGeo && agency.expectedLatitude != null && agency.expectedLongitude != null
    ? haversine(bestGeo.latitude, bestGeo.longitude, agency.expectedLatitude, agency.expectedLongitude)
    : null, [bestGeo, agency]);
  const percent = Math.round(((readyPhotos / 3) + (employeeOk ? 1 : 0) + ((answerCount / 9) * (equipmentEvidenceReady ? 1 : .85))) / 3 * 100);
  const completedAudits = agency.auditCount || 0;
  const currentAuditNumber = completedAudits + 1;

  const formatTime = (value: string) => new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeStyle: "medium" }).format(new Date(value));
  const mapUrl = bestGeo ? `https://www.openstreetmap.org/export/embed.html?bbox=${bestGeo.longitude - .0018}%2C${bestGeo.latitude - .0012}%2C${bestGeo.longitude + .0018}%2C${bestGeo.latitude + .0012}&layer=mapnik&marker=${bestGeo.latitude}%2C${bestGeo.longitude}` : "";
  const mapLink = bestGeo ? `https://www.openstreetmap.org/?mlat=${bestGeo.latitude}&mlon=${bestGeo.longitude}#map=20/${bestGeo.latitude}/${bestGeo.longitude}` : "#";

  const field = (label: string, key: keyof typeof form, placeholder = "") => (
    <label className="atlas-field"><span>{label}</span><input value={form[key]} placeholder={placeholder} onChange={(event) => { editedFields.current.add(key); setForm({ ...form, [key]: event.target.value }); }} /></label>
  );

  async function reverseGeocode(geo: PhotoGeo) {
    setGeocoding(true);
    const address: AddressResponse = {};
    const merge = (candidate: AddressResponse) => {
      address.direccion ||= candidate.direccion?.trim();
      address.sector ||= candidate.sector?.trim();
      address.municipio ||= candidate.municipio?.trim();
      address.provincia ||= candidate.provincia?.trim();
      address.displayName ||= candidate.displayName?.trim();
    };
    const isComplete = () => Boolean(address.direccion && address.sector && address.municipio && address.provincia);
    try {
      try {
        const data = await readJsonWithTimeout<AddressResponse>(`/api/geocode/reverse?lat=${geo.latitude}&lng=${geo.longitude}`);
        merge(data);
      } catch { /* El navegador probará los proveedores directos. */ }

      if (!isComplete()) try {
        const location = encodeURIComponent(`${geo.longitude},${geo.latitude}`);
        const data = await readJsonWithTimeout<{address?: Record<string, string>}>(`https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode?location=${location}&f=json&langCode=es&featureTypes=PointAddress%2CStreetAddress%2CStreetName`);
        const item = data?.address || {};
        merge({
          direccion: item.Address || item.ShortLabel || item.Match_addr,
          sector: item.Sector || item.Neighborhood || item.District,
          municipio: item.City || item.Subregion,
          provincia: item.Region,
          displayName: item.LongLabel || item.Match_addr,
        });
      } catch { /* Continúa con el siguiente respaldo. */ }

      if (!address.sector) try {
        const data = await readJsonWithTimeout<{address?: Record<string, string>; display_name?: string}>(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${geo.latitude}&lon=${geo.longitude}&zoom=15&addressdetails=1&accept-language=es`);
        const item = data?.address || {};
        const mappedArea = item.suburb || item.neighbourhood || item.quarter || item.city_district || item.village || item.hamlet || item.town || item.municipality;
        merge({ sector: mappedArea, municipio: item.city || item.town || item.municipality || item.county, provincia: item.state || item.region, displayName: data.display_name });
      } catch { /* El backend y ArcGIS conservan los demás campos encontrados. */ }

      if (!address.municipio || !address.provincia) try {
        const data = await readJsonWithTimeout<Record<string, string>>(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${geo.latitude}&longitude=${geo.longitude}&localityLanguage=es`);
        merge({ municipio: data.city || data.locality, provincia: data.principalSubdivision });
      } catch { /* Se mostrará un error verificable debajo. */ }

      if (!address.direccion && address.displayName) address.direccion = address.displayName.split(",")[0]?.trim();
      setForm((current) => ({
        ...current,
        direccion: editedFields.current.has("direccion") ? current.direccion : address.direccion || current.direccion,
        sector: editedFields.current.has("sector") ? current.sector : address.sector || current.sector,
        municipio: editedFields.current.has("municipio") ? current.municipio : address.municipio || current.municipio,
        provincia: editedFields.current.has("provincia") ? current.provincia : address.provincia || current.provincia,
      }));
      if (!isComplete()) {
        const missing = [["dirección", address.direccion], ["sector", address.sector], ["municipio", address.municipio], ["provincia", address.provincia]].filter(([, value]) => !value).map(([label]) => label);
        throw new Error(`La cartografía no tiene registrado: ${missing.join(", ")}. Los demás datos GPS sí fueron completados; puedes corregir únicamente el campo pendiente.`);
      }
      return address as Address;
    } finally {
      setGeocoding(false);
    }
  }

  async function refreshAddress(geo = bestGeo) {
    if (!geo) return false;
    setError("");
    if (!navigator.onLine) {
      setStatus("Ubicación guardada. Completa la dirección disponible sin conexión.");
      return false;
    }
    setStatus("Convirtiendo la mejor coordenada GPS en dirección, sector, municipio y provincia...");
    try {
      await reverseGeocode(geo);
      setStatus("Dirección GPS completada correctamente. Revisa los datos antes de continuar.");
      return true;
    } catch (geocodeError) {
      setError((geocodeError as Error).message);
      setStatus("La coordenada permanece guardada. Vuelve a intentar la conversión de dirección.");
      return false;
    }
  }

  async function openEmployeeData() {
    if (!locationVerified) return;
    setTab("employee");
    if (!noGps && bestGeo && !addressOk) await refreshAddress(bestGeo);
  }

  function setEquipmentAnswer(key: "inverterPresent" | "batteryPresent", photoKey: "inversor" | "bateria", value: "yes" | "no" | "not_applicable") {
    setAnswers((current) => ({ ...current, [key]: value }));
    if (value === "yes") return;
    setItems((current) => {
      releasePreview(current[photoKey].preview);
      return { ...current, [photoKey]: { file: null, geo: null, preview: "" } };
    });
  }

  async function selected(key: string, file: File | null, retryLocation=false) {
    if (!file || captureInFlight.current) return;
    captureInFlight.current = true;
    setError("");
    setLocating(key);
    setStatus(noGps ? "Preparando fotografía…" : "Preparando la fotografía de la cámara y capturando su ubicación...");
    try {
      let prepared: { file: File; optimized: boolean };
      try {
        prepared = retryLocation ? {file,optimized:false} : await optimizeCameraPhoto(file);
      } catch (preparationError) {
        // Algunos navegadores móviles permiten capturar HEIC/HEIF pero no lo
        // decodifican en canvas. El servidor valida esos formatos de forma
        // nativa, así que se conserva la evidencia original cuando cabe en el
        // límite de carga.
        const extension = /\.(jpe?g|png|webp|heic|heif)$/i.exec(file.name)?.[1].toLowerCase();
        const mime = file.type || (extension ? `image/${extension === 'jpg' ? 'jpeg' : extension}` : '');
        const fallbackType = noGps ? /^image\/(jpe?g|png|webp|heic|heif|heic-sequence|heif-sequence)$/i : /^image\/(heic|heif|heic-sequence|heif-sequence)$/i;
        if (fallbackType.test(mime) && file.size > 0 && file.size <= 20 * 1024 * 1024) {
          prepared = { file: file.type ? file : new File([file], file.name, {type:mime,lastModified:file.lastModified}), optimized: false };
        } else {
          throw preparationError;
        }
      }
      if (!active.current) return;
      const preview = /^image\/(jpeg|png|webp)$/i.test(prepared.file.type) ? URL.createObjectURL(prepared.file) : "";
      if (preview) previews.current.add(preview);
      setItems((current) => {
        releasePreview(current[key].preview);
        return { ...current, [key]: { file: prepared.file, geo: null, preview, capturedAt: new Date().toISOString() } };
      });
      if (noGps) {
        setStatus("Foto lista para sincronizar.");
        return;
      }
      setStatus("Foto preparada. Verificando la ubicación GPS...");
      const geo = await locatePhoto(bestGeo);
      if (!active.current) return;
      const equipment = equipmentQuestions.find((question) => question.photoKey === key);
      if (equipment && bestGeo) {
        const distance = photoDistance(bestGeo,geo);
        if (!photoLocationMatches(bestGeo,geo)) throw new Error(`La foto de ${equipment.photoTitle.toLowerCase()} está a ${Math.round(distance)} m del punto del levantamiento, fuera del margen de precisión GPS. Debes tomarla dentro de la misma banca.`);
      }
      setItems((current) => ({...current,[key]:{...current[key],geo}}));
      if (equipment) {
        setStatus(`${equipment.photoTitle} georreferenciada${geo.reused?' con la lectura GPS reciente del mismo levantamiento':''} en ${geo.latitude.toFixed(6)}, ${geo.longitude.toFixed(6)} con precisión ±${Math.round(geo.accuracy)} m.`);
        return;
      }
      const nextReadings = evidence.flatMap((meta) => {
        const reading = meta.key === key ? geo : items[meta.key].geo;
        return reading ? [{ meta, geo: reading }] : [];
      });
      const nextBest = nextReadings.reduce<(typeof nextReadings)[number] | null>((best, current) => !best || current.geo.accuracy < best.geo.accuracy ? current : best, null)!;
      const nextSpread = Math.max(0, ...nextReadings.map((reading) => haversine(nextBest.geo.latitude, nextBest.geo.longitude, reading.geo.latitude, reading.geo.longitude)));
      setStatus(`${prepared.optimized ? "Foto optimizada y " : "Foto "}georreferenciada${geo.reused?' con la lectura GPS reciente del mismo levantamiento':''} con precisión ±${Math.round(geo.accuracy)} m. La mejor lectura actual es ${nextBest.meta.action.toLowerCase()} con ±${Math.round(nextBest.geo.accuracy)} m.`);
      // Address lookup belongs to the employee step, not the camera operation.
      // Slow map providers must never hold a captured photo or the next camera open.
      if (nextReadings.length === 3 && !nextReadings.every(reading=>photoLocationMatches(nextBest.geo,reading.geo,PRIMARY_AUDIT_PHOTO_MATCH_RADIUS_METERS))) {
        setError(`Las tres fotos no coinciden: existe una separación de ${Math.round(nextSpread)} m fuera del margen de precisión GPS. Revisa la fotografía que esté fuera de la banca.`);
        setStatus("Ubicación sin verificar. Las tres fotografías deben tomarse en la misma banca.");
      } else if (nextReadings.length === 3) {
        setStatus(`Ubicación registrada en 3 fotografías. Punto elegido: ${nextBest.geo.latitude.toFixed(6)}, ${nextBest.geo.longitude.toFixed(6)} · precisión ±${Math.round(nextBest.geo.accuracy)} m.`);
      }
    } catch (captureError) {
      setError((captureError as Error).message);
      setStatus(noGps ? "Selecciona otra foto para continuar." : "La fotografía permanece en pantalla. Revisa el permiso de ubicación y pulsa Reintentar GPS.");
    } finally {
      captureInFlight.current = false;
      setLocating("");
    }
  }

  async function uploadPhotos(profileId: string, token: string) {
    const selectedEvidence = [
      ...evidence,
      ...equipmentQuestions.filter((question) => answers[question.key] === "yes").map((question) => ({ key: question.photoKey, title: question.photoTitle })),
    ];
    for (const [index, meta] of selectedEvidence.entries()) {
      setStatus(`Subiendo fotografía ${index + 1} de ${selectedEvidence.length}: ${meta.title}...`);
      const item = items[meta.key];
      const data = new FormData();
      data.append("image", item.file!);
      data.append("profileId", profileId);
      data.append("token", token);
      data.append("photoType", meta.key);
      data.append("photoLatitude", String(item.geo!.latitude));
      data.append("photoLongitude", String(item.geo!.longitude));
      data.append("photoAccuracy", String(item.geo!.accuracy));
      data.append("photoCapturedAt", item.geo!.capturedAt);
      const { response, data: body } = await fetchJsonWithTimeout<{ error?: string }>("/api/image", { method: "POST", body: data }, 90_000);
      if (!response.ok) throw new Error(body.error || `No se guardó ${meta.title.toLowerCase()}.`);
    }
    return selectedEvidence.length;
  }

  async function submit() {
    if (!locationVerified || !employeeOk || !verificationReady || busy || queued) return;
    if (offlineOwnerId) {
      setBusy(true);
      setError("");
      try {
        if (!("serviceWorker" in navigator)) throw new Error("Este navegador no permite sincronizar automáticamente las evidencias.");
        const registration = await navigator.serviceWorker.getRegistration(fieldAuditScope);
        if (!registration) throw new Error("Abre Auditoría de campo con conexión una vez para preparar el modo sin señal.");
        const keys = [...evidence.map(photo => photo.key), ...equipmentQuestions.filter(question => answers[question.key] === "yes").map(question => question.photoKey)];
        const photos = keys.map(key => {
          const { file, geo, capturedAt } = items[key];
          return { key, file: file!, geo: geo ?? undefined, capturedAt: geo?.capturedAt ?? capturedAt ?? new Date().toISOString() };
        });
        const geolocation = !noGps && bestGeo ? { ...bestGeo, accuracyMeters: bestGeo.accuracy, source: GEO_SOURCE_BROWSER } : undefined;
        submissionId.current ??= crypto.randomUUID();
        await fieldAuditStorage().enqueue({ id: submissionId.current, owner: offlineOwnerId, agency: agency.terminal, photos,
          payload: {agencyId:agency.id,...form,tipoEstablecimiento:"Banca de lotería",geolocation,answers:{...answers,damageTypes},observations:observation.trim()} }, draftKey);
        setQueued(true);
        void syncFieldAudits().catch(() => undefined);
        window.dispatchEvent(new Event('field-audit-queue-changed'));
      } catch (reason) {
        setError((reason as Error).message || "No se pudo guardar en el dispositivo. Las fotos siguen en el formulario.");
      } finally { setBusy(false); }
      return;
    }
    if (!bestGeo) return;
    setBusy(true);
    setError("");
    setStatus("Creando auditoría y preparando las evidencias...");
    const geolocation: Geo = { ...bestGeo, accuracyMeters: bestGeo.accuracy, source: GEO_SOURCE_BROWSER };
    const equipmentPhotoCount = equipmentQuestions.filter((question) => answers[question.key] === "yes").length;
    const summary = { geolocation, address: { direccion: form.direccion, sector: form.sector, municipio: form.municipio, provincia: form.provincia }, distanceMeters, photosUploaded: 3 + equipmentPhotoCount, submittedAt: new Date().toISOString(), locationSpreadMeters, bestPhotoTitle: bestReading?.meta.title };
    try {
      let body = pendingSubmission.current;
      if (!body) {
        const { response, data: responseBody } = await fetchJsonWithTimeout<{ error?: string; profileId: string; uploadToken: string }>("/api/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            agencyId: agency.id,
            ...form,
            tipoEstablecimiento: "Banca de lotería",
            tipoEstablecimientoOtro: "",
            geolocation,
            answers: { ...answers, damageTypes },
            observations: observation.trim(),
          }),
        }, 45_000);
        if (!response.ok) throw new Error(responseBody.error || "No se pudo guardar la auditoría.");
        if (!responseBody.profileId || !responseBody.uploadToken) throw new Error("El servidor no confirmó el registro de la auditoría.");
        body = { profileId: responseBody.profileId, uploadToken: responseBody.uploadToken };
        pendingSubmission.current = body;
      }
      setStatus(`Auditoría creada. Subiendo ${3 + equipmentPhotoCount} fotografías con sus coordenadas...`);
      await uploadPhotos(body.profileId, body.uploadToken);
      pendingSubmission.current = null;
      onComplete({ ...body, ...summary });
    } catch (submitError) {
      const timedOut = (submitError as Error).name === "AbortError";
      setError(timedOut
        ? "El servidor tardó demasiado en responder. Pulsa Guardar nuevamente para reanudar sin duplicar la auditoría."
        : (submitError as Error).message);
      setStatus(pendingSubmission.current
        ? "La auditoría principal fue creada. Pulsa Guardar nuevamente para continuar las fotografías pendientes."
        : "La información permanece en pantalla. Corrige el problema y vuelve a enviar.");
    } finally {
      setBusy(false);
    }
  }

  if (!draftReady) return <p role="status">Recuperando las evidencias guardadas…</p>;
  if (queued) return <section className="atlas-form"><header className="atlas-form-head">
    <div><h2>Auditoría guardada en este dispositivo</h2><p>Se sincronizará automáticamente al recuperar la conexión. Puedes revisar su estado en Auditoría de campo.</p></div>
    <button type="button" className="atlas-back" onClick={onBack}><ChevronLeft /> Volver a agencias</button>
  </header></section>;

  return (
    <section className="atlas-form">
      <header className="atlas-form-head">
        <button className="atlas-back" onClick={onBack}><ChevronLeft /> Volver</button>
        <div className="atlas-agency">
          <span className="atlas-agency-icon"><Building2 /></span>
          <div className="atlas-agency-copy">
            <small>Levantamiento seleccionado</small><h2>{agency.terminal}</h2><p>{group} · {agency.codigo} · Banca de lotería</p>
            <div className={`audit-history-indicator ${completedAudits ? "completed" : "first"}`}>
              <CheckCircle2 />
              <span>
                <strong>{completedAudits ? `${completedAudits} ${completedAudits === 1 ? "levantamiento realizado" : "levantamientos realizados"}` : "Sin levantamientos anteriores"}</strong>
                <em>Ahora estás iniciando el {levantamientoOrdinal(currentAuditNumber)} levantamiento{agency.lastAuditedAt ? ` · Último: ${new Date(agency.lastAuditedAt).toLocaleDateString("es-DO")}` : ""}</em>
              </span>
            </div>
          </div>
        </div>
        <div className="atlas-completion"><span style={{ "--atlas-progress": `${percent}%` } as React.CSSProperties}><strong>{percent}%</strong></span><small>Avance del formulario</small></div>
      </header>

      <nav className="atlas-tabs" aria-label="Etapas del levantamiento">
        <button className={tab === "photos" ? "active" : ""} onClick={() => setTab("photos")}><em>01</em><Camera /><span><strong>{noGps ? "Fotografías" : "Fotografías y ubicación"}</strong><small>{noGps ? `${readyPhotos}/3 preparadas` : locationVerified ? "3 fotos con ubicación" : `${readyPhotos}/3 georreferenciadas`}</small></span>{locationVerified && <Check className="tab-check" />}</button>
        <button className={tab === "employee" ? "active" : ""} onClick={() => void openEmployeeData()} disabled={!locationVerified}><em>02</em><UserRound /><span><strong>Datos del empleado</strong><small>{noGps ? "Datos y dirección de la banca" : "Dirección autocompletada"}</small></span>{employeeOk && <Check className="tab-check" />}</button>
        <button className={tab === "check" ? "active" : ""} onClick={() => setTab("check")} disabled={!employeeOk}><em>03</em><ClipboardCheck /><span><strong>Verificación</strong><small>9 preguntas y evidencias</small></span>{verificationReady && <Check className="tab-check" />}</button>
      </nav>

      {error && <div className="alert atlas-alert" role="alert">{error}</div>}{approximateLocation && <div className="alert atlas-alert" role="status">Ubicación aproximada: se guardarán las coordenadas del dispositivo con su margen de error real. Puedes continuar; revisa la dirección de la banca antes de guardar.</div>}

      {tab === "photos" && <div className="atlas-pane">
        <div className="atlas-pane-title"><div><span><Sparkles /> {noGps ? "Evidencia fotográfica" : "Validación GPS de tres puntos"}</span><h3>{noGps ? "Toma las tres fotos de la banca" : "La mejor coordenada entre las tres fotografías"}</h3>{!noGps && <p>Comparamos las tres lecturas, elegimos la de menor margen de error y comparamos su separación considerando el margen de error del GPS.</p>}</div><strong>{readyPhotos}/3</strong></div>
        <div className={noGps ? "atlas-photos-only" : "geo-atlas-layout"}>
          {!noGps && <section className={`atlas-map ${bestGeo ? "active" : ""}`}>
            <div className="atlas-map-top"><span><i /> SENSOR DE PRECISIÓN · {bestReading?.meta.action ?? "EN ESPERA"}</span><Satellite /></div>
            {bestGeo && navigator.onLine ? <iframe title="Punto más preciso de las fotografías" src={mapUrl} loading="lazy" /> : <div className="atlas-map-empty"><Navigation />
              <strong>{bestGeo ? "Ubicación guardada" : "Sensor en espera"}</strong>
              <span>{bestGeo ? "El mapa se puede consultar con conexión." : "La primera fotografía marcará el punto en el mapa."}</span>
            </div>}
            {bestGeo && <a href={mapLink} target="_blank" rel="noreferrer"><ExternalLink /> Abrir ubicación registrada</a>}
            <div className="atlas-coordinate-strip">
              <article><small>Latitud elegida</small><strong>{bestGeo ? bestGeo.latitude.toFixed(6) : "--.------"}</strong></article>
              <article><small>Longitud elegida</small><strong>{bestGeo ? bestGeo.longitude.toFixed(6) : "--.------"}</strong></article>
              <article><small>Mejor precisión</small><strong>{bestGeo ? `±${Math.round(bestGeo.accuracy)} m` : "Sin lectura"}</strong></article>
              <article><small>Separación máxima</small><strong>{readyPhotos ? `${Math.round(locationSpreadMeters)} m` : "Sin comparar"}</strong></article>
            </div>
            {bestGeo && <div className="atlas-time"><Clock3 /><span><small>Fotografía con mayor precisión</small><strong>{bestReading?.meta.title} · {formatTime(bestGeo.capturedAt)}</strong></span></div>}
            <div className="atlas-address-preview"><MapPin /><div><small>Dirección detectada</small><strong>{form.direccion || "Esperando fotografía"}</strong><span>{[form.sector, form.municipio, form.provincia].filter(Boolean).join(" · ") || "La dirección aparecerá aquí"}</span></div></div>
          </section>}

          <div className="atlas-photo-stack">
            {evidence.map((meta) => {
              const item = items[meta.key];
              const pointLink = item.geo ? `https://www.openstreetmap.org/?mlat=${item.geo.latitude}&mlon=${item.geo.longitude}#map=19/${item.geo.latitude}/${item.geo.longitude}` : "#";
              const isBest = bestReading?.meta.key === meta.key;
              return <article className={`atlas-photo-card ${item.geo || noGps && item.file ? "ready" : ""} ${isBest ? "best-reading" : ""}`} key={meta.key}>
                <label>
                  {item.preview ? <img src={item.preview} alt={meta.title} /> : <span className="atlas-photo-placeholder"><Camera /><small>{meta.action}</small></span>}
                  <input data-photo={meta.key} disabled={!!locating || busy} type="file" accept="image/*,.heic,.heif" capture="environment" onChange={(event) => { const file = event.target.files?.[0] || null; event.target.value = ""; void selected(meta.key, file); }} />
                  {locating === meta.key && <span className="atlas-photo-loading"><LoaderCircle className="spin" /> {noGps ? "Preparando foto…" : "Vinculando GPS..."}</span>}
                </label>
                <div>{isBest && <span className="best-reading-badge"><Satellite/> Mayor precisión</span>}<small>{meta.action}</small><h4>{meta.title}</h4><p>{meta.help}</p>{noGps ? item.file && <span><Check /> Foto preparada</span> : <>{item.file&&!item.geo&&<button type="button" disabled={!!locating||busy} onClick={()=>void selected(meta.key,item.file,true)}>Reintentar GPS</button>}{item.geo && <div className="atlas-photo-meta"><span><Check /> {item.geo.latitude.toFixed(6)}, {item.geo.longitude.toFixed(6)} · ±{Math.round(item.geo.accuracy)} m</span><a href={pointLink} target="_blank" rel="noreferrer"><MapPin/> Ver ubicación registrada</a></div>}</>}</div>
              </article>;
            })}
          </div>
        </div>
        {!noGps && <div className={`photo-location-verification ${locationVerified ? "verified" : readyPhotos === 3 ? "mismatch" : "pending"}`}><ShieldCheck/><div><strong>{locationVerified ? "Ubicaciones compatibles según la precisión GPS" : readyPhotos === 3 ? "Las coordenadas no coinciden" : `Faltan ${3-readyPhotos} fotografías para verificar`}</strong><span>{locationVerified ? `Separación de ${Math.round(locationSpreadMeters)} m dentro del margen GPS. Se usará la coordenada de ${bestReading?.meta.title}.` : readyPhotos === 3 ? `La separación máxima es ${Math.round(locationSpreadMeters)} m y supera la tolerancia calculada con la precisión de las lecturas.` : "Toma las tres fotos físicamente dentro de la misma banca."}</span></div></div>}
        <div className="atlas-live-status"><span className={locating ? "pulse" : ""} /><p>{status}</p></div>
        <div className="atlas-actions"><button className="primary" disabled={!locationVerified || !!locating} onClick={() => void openEmployeeData()}>Continuar a datos del empleado <ChevronRight /></button></div>
      </div>}

      {tab === "employee" && <div className="atlas-pane">
        <div className="atlas-pane-title"><div><span><MapPin /> {noGps ? "Dirección de la banca" : "Dirección obtenida desde evidencia"}</span><h3>Datos que completa el empleado</h3><p>{noGps ? "Completa la dirección y los datos del empleado." : "Revisa la dirección detectada y corrige cualquier detalle antes de continuar."}</p></div><span className="fixed-type">Banca de lotería</span></div>
        {!noGps && <div className="atlas-address-banner"><Navigation /><div><small>Fuente de la ubicación verificada</small><strong>{bestReading?.meta.title} — lectura de mayor precisión</strong><span>{bestGeo?.latitude.toFixed(6)}, {bestGeo?.longitude.toFixed(6)} · {bestGeo ? `±${Math.round(bestGeo.accuracy)} metros` : ""}</span></div><button className="address-refresh" disabled={geocoding || !bestGeo} onClick={() => void refreshAddress()}>{geocoding ? <LoaderCircle className="spin" /> : <MapPin />} {geocoding ? "Buscando..." : "Actualizar dirección"}</button></div>}
        <div className="atlas-fields-grid">
          {field("Nombre completo del empleado", "employeeName", "Nombre y apellido")}
          {field("Código del empleado", "employeeCode", "Opcional")}
          {field("Calle y dirección", "direccion", noGps ? "" : "Autocompletada desde la foto")}
          {field("Sector", "sector", noGps ? "" : "Autocompletado desde la foto")}
          {field("Municipio", "municipio", noGps ? "" : "Autocompletado desde la foto")}
          {field("Provincia", "provincia", noGps ? "" : "Autocompletada desde la foto")}
          <label className="honey" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={form.website} onChange={(event) => setForm({ ...form, website: event.target.value })} /></label>
        </div>
        <div className="atlas-actions split"><button className="secondary" onClick={() => setTab("photos")}>Anterior</button><button className="primary" disabled={!employeeOk} onClick={() => setTab("check")}>Continuar a verificación <ChevronRight /></button></div>
      </div>}

      {tab === "check" && <div className="atlas-pane">
        <div className="atlas-pane-title"><div><span><ClipboardCheck /> Verificación estructural y energética</span><h3>Condiciones de la banca</h3><p>Responde las nueve validaciones. Inversor y batería solicitarán una foto{noGps ? "" : " georreferenciada"} cuando selecciones Sí.</p></div><strong>{answerCount}/9</strong></div>
        <div className="atlas-question-progress"><i style={{ width: `${Math.round(answerCount * 100 / 9)}%` }} /><span>{Math.round(answerCount * 100 / 9)}% respondido</span></div>
        <div className="atlas-questions">{questions.map((question, index) => <article className={answers[question.key] ? "answered" : ""} key={question.key}>
          <em>{String(index + 1).padStart(2, "0")}</em><div><strong>{question.title}</strong><small>{question.help}</small></div>{question.key === "cashBoxType" ? <div className="answer-segment"><button type="button" className={answers.cashBoxType === "cash_register" ? "active yes" : ""} onClick={() => setAnswers({ ...answers, cashBoxType: "cash_register" })}>Caja registradora</button><button type="button" className={answers.cashBoxType === "wooden_box" ? "active yes" : ""} onClick={() => setAnswers({ ...answers, cashBoxType: "wooden_box" })}>Caja de madera</button><button type="button" className={answers.cashBoxType === "none" ? "active na" : ""} onClick={() => setAnswers({ ...answers, cashBoxType: "none" })}>Ninguna</button></div> : <div className="answer-segment"><button type="button" className={answers[question.key] === "yes" ? "active yes" : ""} onClick={() => setAnswers({ ...answers, [question.key]: "yes" })}>Sí</button><button type="button" className={answers[question.key] === "no" ? "active no" : ""} onClick={() => setAnswers({ ...answers, [question.key]: "no" })}>No</button>{question.allowNotApplicable && <button type="button" className={answers[question.key] === "not_applicable" ? "active na" : ""} onClick={() => setAnswers({ ...answers, [question.key]: "not_applicable" })}>No aplica</button>}</div>}
        </article>)}
        {answers.damageFound === "yes" && <div className="damage-classification">
          <div><AlertTriangle/><span><strong>¿Qué tipo de avería encontraste?</strong><small>Selecciona una o varias. Esta clasificación determina la prioridad del hallazgo.</small></span></div>
          <div>{damageOptions.map(option => <label className={damageTypes.includes(option.value) ? "active" : ""} key={option.value}>
            <input type="checkbox" checked={damageTypes.includes(option.value)} onChange={() => setDamageTypes(current => current.includes(option.value) ? current.filter(value => value !== option.value) : [...current, option.value])}/>
            <span><strong>{option.label}</strong><small>Prioridad {option.priority}</small></span>
          </label>)}</div>
          {!damageTypes.length && <p>Debes identificar al menos un tipo de avería para continuar.</p>}
        </div>}
        {equipmentQuestions.map((question, index) => {
          const item = items[question.photoKey];
          const pointLink = item.geo ? `https://www.openstreetmap.org/?mlat=${item.geo.latitude}&mlon=${item.geo.longitude}#map=20/${item.geo.latitude}/${item.geo.longitude}` : "#";
          const photoReady = Boolean(item.geo || noGps && item.file);
          return <article className={`equipment-question ${answers[question.key] ? "answered" : ""} ${answers[question.key] === "yes" && photoReady ? "evidence-ready" : ""}`} key={question.key}>
            <em>{String(questions.length + index + 1).padStart(2, "0")}</em><div><strong>{question.title}</strong><small>{noGps ? "Selecciona Sí para fotografiar el equipo." : question.help}</small></div>
            <div className="answer-segment equipment-answers">
              <label className={answers[question.key] === "yes" ? "active yes" : ""} onClick={() => setEquipmentAnswer(question.key, question.photoKey, "yes")}><Camera/> Sí<input disabled={!!locating || busy} type="file" accept="image/*,.heic,.heif" capture="environment" onChange={(event) => { const file = event.target.files?.[0] || null; event.target.value = ""; void selected(question.photoKey, file); }}/></label>
              <button type="button" className={answers[question.key] === "no" ? "active no" : ""} onClick={() => setEquipmentAnswer(question.key, question.photoKey, "no")}>No</button>
              <button type="button" className={answers[question.key] === "not_applicable" ? "active na" : ""} onClick={() => setEquipmentAnswer(question.key, question.photoKey, "not_applicable")}>No aplica</button>
            </div>
            {answers[question.key] === "yes" && <div className={`equipment-photo-capture ${photoReady ? "ready" : ""}`}>
              <label>{item.preview ? <img src={item.preview} alt={question.photoTitle}/> : <span><Camera/><strong>{question.photoTitle}</strong><small>Toca para abrir la cámara</small></span>}<input disabled={!!locating || busy} type="file" accept="image/*,.heic,.heif" capture="environment" onChange={(event) => { const file = event.target.files?.[0] || null; event.target.value = ""; void selected(question.photoKey, file); }}/>{locating === question.photoKey && <em><LoaderCircle className="spin"/> {noGps ? "Preparando foto…" : "Capturando GPS..."}</em>}</label>
              <div>{!noGps&&item.file&&!item.geo&&<button type="button" disabled={!!locating||busy} onClick={()=>void selected(question.photoKey,item.file,true)}>Reintentar GPS</button>}{item.geo ? <><span><MapPin/> {item.geo.latitude.toFixed(6)}, {item.geo.longitude.toFixed(6)}</span><small>Precisión ±{Math.round(item.geo.accuracy)} m · {formatTime(item.geo.capturedAt)}</small><a href={pointLink} target="_blank" rel="noreferrer"><ExternalLink/> Ver ubicación registrada</a></> : photoReady ? <strong>Foto preparada</strong> : <><strong>Fotografía obligatoria</strong><small>La respuesta Sí necesita evidencia tomada dentro de esta banca.</small></>}</div>
            </div>}
          </article>;
        })}</div>
        <label className="atlas-observation"><span>Observación del levantamiento <small>Opcional · máximo 1,000 caracteres</small></span><textarea maxLength={1000} value={observation} onChange={(event) => setObservation(event.target.value)} placeholder="Describe averías, materiales pendientes, condiciones especiales o cualquier detalle que deba revisar el equipo administrativo." /><em>{observation.length}/1000</em></label>
        <div className="atlas-submit-summary"><span className="ok"><Check /> 3 fotos principales</span><span className={employeeOk ? "ok" : ""}><Check /> Datos y dirección</span><span className={verificationReady ? "ok" : ""}><Check /> Verificación {answerCount}/9 · {equipmentEvidenceReady ? "evidencias listas" : "faltan fotos"}</span></div>
        <div className="atlas-actions split"><button className="secondary" onClick={() => setTab("employee")}>Anterior</button><button className="primary" disabled={busy || !locationVerified || !employeeOk || !verificationReady} onClick={() => void submit()}>{busy ? <LoaderCircle className="spin" /> : <Check />} Guardar auditoría completa</button></div>
        {busy && <div className="atlas-saving"><span /><p>{status}</p></div>}
      </div>}
    </section>
  );
}
