const fs=require('node:fs');
const assert=require('node:assert/strict');
const ts=require('typescript');
const name=process.argv[2];
let text=fs.readFileSync(0,'utf8');

function replace(before,after){
 assert(typeof before==='string'?text.includes(before):before.test(text),`${name} missing ${before}`);
 text=text.replace(before,()=>after);
}
const checksBlocked=email=>`["emma.mendoza","derihan.alisha"].includes((${email}||"").trim().toLowerCase().split(/[/\\\\]/).at(-1).split("@")[0])`;
function compileSection(file,start,end){
 const source=fs.readFileSync(file,'utf8');
 const from=source.indexOf(start),to=source.indexOf(end,from+1);
 assert(from>=0&&to>from,file);
 return ts.transpileModule(source.slice(from,to),{compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText
  .replace(/^import .*["']react\/jsx-runtime["'];\r?\n/m,'')
  .replaceAll('_jsx(', 'e.jsx(').replaceAll('_jsxs(', 'e.jsxs(');
}

if(name.startsWith('index-')){
 replace('"gledys.tejeda":["sim","marbete","device"', '"gledys.tejeda":["device"');
 replace('"emma.mendoza":["sim","marbete","device","payment","fleet"]','"emma.mendoza":["sim","marbete","device","payment","fleet","modem"]');
 replace('"derihan.alisha":["device","modem"]','"derihan.alisha":["sim","marbete","device","fleet","modem"]');
}else if(name.startsWith('check-departments-')){
 replace('function canSeeBenefitsInDepartment(session, context) {',`function canSeeBenefitsInDepartment(session, context) { if(${checksBlocked('session.email')})return false;`);
}else if(name.startsWith('labor-benefits-workflow-')){
 replace('function pe(a,e){',`function pe(a,e){if(${checksBlocked('a.email')})return false;`);
}else if(name.startsWith('AdministrativeRequestComposer-')){
 replace('w=s=>["Administrator","Administrative"].includes(o.role)||(s.kind==="labor_benefits_request"?__checkDepartment==="Recursos Humanos":["blank_checks_delivery","signed_benefits_checks_delivery"].includes(s.kind)?g:!0)',
  `w=s=>(!["sim","marbete","payment"].includes(s.kind)||o.role==="Administrator"||b?.includes(s.kind))&&!(we.includes(s.kind)&&${checksBlocked('o.email')})&&(["Administrator","Administrative"].includes(o.role)||(s.kind==="labor_benefits_request"?__checkDepartment==="Recursos Humanos":["blank_checks_delivery","signed_benefits_checks_delivery"].includes(s.kind)?g:!0))`);
}else if(name.startsWith('InstitutionalDocumentDetail-')){
 replace('a.recipientDepartment!=="Almacén"&&e.jsxs("button",{disabled:s,className:"primary warehouse-authorize",onClick:()=>N("approve")',
  'a.recipientDepartment!=="Almacén"&&a.canAuthorizeAdministrativeRequest!==false&&e.jsxs("button",{disabled:s,className:"primary warehouse-authorize",onClick:()=>N("approve")');
}else if(name.startsWith('AdministrativeRequests-')){
 const alerts=compileSection('src/components/vite/AdministrativeRequests.tsx','const isCheckForm=','type RequestsProps=');
 const profile=compileSection('src/lib/administrative-profiles.ts','export function isAdministrativeProfile','export const administrativeForms').replace('export function','function');
 replace('function AdministrativeRequestsContent(', `${alerts}\n${profile}\nfunction AdministrativeRequestsContent(`);
 replace('if(!__showChecks&&__isBenefits(N))','if(!__showChecks&&isCheckForm(N))');
 replace(',[ee,ge]=t.useState("")','');
 replace('M(a),ge(""),fe([]),oe(""),w(""),ye','M(a),Pe([]),fe([]),oe(""),w(""),ye');
 replace('try{Pe(await j("/api/administrative-assets"));}','if(a.administrativeRequest?.internet?.itemKind!=="EQUIPO")return;try{Pe(await j("/api/administrative-assets"));}');
 replace(/assetId:\(\(a=l\.administrativeRequest\)[^,]+,assetIds:\(\(i=l\.administrativeRequest\)[^,]+,receivedBy:/,'assetIds:Z?T:[],receivedBy:');
 replace(/b=Z\?\(\(Ie=.+?modemQuantity\)\|\|0:[^;]+?(?=;return )/, 'b=Z?l.administrativeRequest.internet.modemQuantity||0:0');
 replace(/b===1&&!Z&&e\.jsxs\("label",\{children:\["Activo disponible"[\s\S]+?(?=Z&&e\.jsxs\("fieldset")/,'');
 replace('El activo quedará asignado al destino del formulario. El comprobante incluirá sellos de entregado y recibido.','El comprobante incluye los sellos de entregado y recibido.');
 replace('(Z?T.length!==b:b===1&&!ee)','(Z&&T.length!==b)');
 replace('role:"alert",children:he}),e.jsx(__RequestsBoard','role:"alert",children:he}),!q&&isAdministrativeProfile(d)&&e.jsx(AdministrativeFormAlerts,{items:S,onOpen:Be}),e.jsx(__RequestsBoard');
}

assert.deepEqual(ts.createSourceFile(name,text,ts.ScriptTarget.Latest,true).parseDiagnostics,[],name);
process.stdout.write(text);
