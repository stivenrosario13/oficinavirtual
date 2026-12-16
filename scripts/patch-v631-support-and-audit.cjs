const fs = require("node:fs");
let source = fs.readFileSync(0, "utf8");
const [name] = process.argv.slice(2);

function replace(before, after, expected = 1) {
  if (source.split(before).length !== expected + 1) throw new Error("Unexpected marker in " + name + ": " + before);
  source = source.replaceAll(before, after);
}

if (name.startsWith("TicketCenter-")) {
  replace('$o=!At&&!xe&&!N', '$o=!At&&m?.kind!=="TICKET"&&m?.kind!=="FINDING"&&!xe&&!N');
  replace('(m==null?void 0:m.kind)==="TICKET"&&m.requestKey!=null',
    '(m?.kind==="TICKET"||m?.kind==="FINDING")&&m.requestKey!=null');
  replace('Ra=l.useMemo(()=>Pe.filter(s=>{',
    'pinnedFromNavigation=G.find(s=>dt&&(dt.id===s.id||!dt.id&&dt.ticketNumber===s.ticketNumber)||Fn==="TICKET"&&ju===s.id&&(kc===s.id||!kc&&wc===s.ticketNumber)),Ra=l.useMemo(()=>[...(pinnedFromNavigation?[pinnedFromNavigation]:[]),...Pe.filter(s=>{if(s.id===pinnedFromNavigation?.id)return false;');
  replace('includes(Mn))}),[Pe,Mn,Rs,Ca,Na,Rn,Js,Qs,Ta,fa',
    'includes(Mn))})],[pinnedFromNavigation,Pe,Mn,Rs,Ca,Na,Rn,Js,Qs,Ta,fa');
  replace('fa==="process"||s.status==="IN_PROGRESS"||s.status==="PENDING"||s.assignedTechnicianId',
    'fa==="process"||s.status==="IN_PROGRESS"||s.assignedTechnicianId');
  replace('us(s.id),fs("evidence"),Ha(s.id),tr.current=!1,nr(null)',
    'us(s.id),fs(null),Ha(null),tr.current=!1,nr(null)');
  replace('children:[s.name," · Supervisor"]', 'children:__SupervisorAssignmentLabel(s)', 2);
  replace('children:[d.name," · Supervisor"]', 'children:__SupervisorAssignmentLabel(d)');
  replace('children:[s.name,s.isAgencySupervisor?" · Supervisor":" · Técnico"]',
    'children:Ot(s)?__SupervisorAssignmentLabel(s):s.name+" · Técnico"');
  replace('children:[i.name,i.isAgencySupervisor||i.role==="GroupAdministrator"?" · Supervisor":" · Técnico"]',
    'children:Ot(i)?__SupervisorAssignmentLabel(i):i.name+" · Técnico"');
  replace('ip.map(s=>e.jsx("option",{value:s.id,children:s.name}', 'ip.map(s=>e.jsx("option",{value:s.id,children:Ot(s)?__SupervisorAssignmentLabel(s):s.name}');
  replace('Ep(oo[s.id]||"").map(d=>({value:d.id,label:d.name}))', 'Ep(oo[s.id]||"").map(d=>({value:d.id,label:__SupervisorAssignmentLabel(d)}))');
  replace('${s.name} ${s.id} ${s.supportTeam||""}`', '${s.name} ${s.id} ${s.supportTeam||""} ${(s.groups||[]).join(" ")}`');
  const placeholder = 'placeholder:"Buscar responsable por nombre..."';
  if (!source.includes(placeholder)) throw new Error("Missing responsible user search.");
  source = source.replaceAll(placeholder, 'placeholder:"Buscar responsable por nombre o grupo..."')
    .replaceAll('"aria-label":"Buscar responsable por nombre"', '"aria-label":"Buscar responsable por nombre o grupo"');
  source = 'import{supervisorAssignmentLabel as __SupervisorAssignmentLabel}from"./supervisor-assignment-label-V631.js";' + source;
} else if (name.startsWith("OperationsCenter-")) {
  replace('V=x?K||(E!=="ALL"?E:null):d', 'V=n==="audit"?(E==="ALL"?null:E):x?K||(E!=="ALL"?E:null):d');
  replace('||E!=="ALL"&&i.department!==E&&', '||!r&&E!=="ALL"&&i.department!==E&&');
  replace('[Le,le,E,W,J,C]', '[Le,le,E,W,J,C,r]');
  const reportLocation = '!!w.length&&e.jsxs("section",{className:"operational-user-activity"';
  replace(reportLocation,
    'r&&e.jsx(__OperationalAccessReports,{members:w,scope:E==="ALL"?r:E,now:he,from:H,to:k,fetcher:G,onSessionExpired:D},E==="ALL"?r:E),' + reportLocation);
  source = 'import __OperationalAccessReports from "./OperationalAccessReports-V631.js";' + source;
} else {
  throw new Error("Unexpected target " + name);
}

process.stdout.write(source);
