const fs=require('node:fs');
const assert=require('node:assert/strict');
const ts=require('typescript');
const name=process.argv[2];
let bundle=fs.readFileSync(0,'utf8');
function replace(before,after,expected=1){
 const count=typeof before==='string'?bundle.split(before).length-1:[...bundle.matchAll(new RegExp(before.source,before.flags.replaceAll('g','')+'g'))].length;
 assert.equal(count,expected,`${name}: unexpected matches for ${String(before).slice(0,100)}`);
 bundle=typeof before==='string'?bundle.replaceAll(before,()=>after):bundle.replace(before,()=>after);
}

if(name.startsWith('index-')){
 const noticeSource=fs.readFileSync('src/components/vite/AdministrativeNotices.tsx','utf8');
 const notices=ts.transpileModule(noticeSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText
  .replace(/^import .*?;\r?\n/gm,'')
  .replace('export default function','function')
  .replaceAll('_jsxs(', 'u.jsxs(').replaceAll('_jsx(', 'u.jsx(')
  .replaceAll('useState(', 'D.useState(').replaceAll('useEffect(', 'D.useEffect(').replace('await fetch(', 'await mt(');
 replace('function dy(',notices+'\nfunction dy(');
 replace('canViewForms=r.permissions.canViewDocuments===true,Ii=','canViewForms=r.permissions.canViewDocuments===true,canLookupContracts=canViewForms&&(J||ae||Pe),Ii=');
 replace('reception:"Solicitudes administrativas",warehouseRequests:', 'reception:"Solicitudes administrativas",contractLookup:"Consulta de contratos",warehouseRequests:');
 const entry='canViewForms&&J&&u.jsxs("button",{hidden:!canViewForms,type:"button",className:b==="incidentReports"';
 const nav='canLookupContracts&&u.jsxs("button",{type:"button",title:"Consulta de contratos",className:b==="contractLookup"?"active":"","aria-current":b==="contractLookup"?"page":void 0,onClick:()=>k("contractLookup"),children:[u.jsx(Yn,{}),u.jsx("span",{children:"Consulta de contratos"})]}),';
 replace(entry,nav+entry,2);
 replace('b==="incidentReports"&&Ii?u.jsx(D.Suspense,','b==="contractLookup"&&canLookupContracts?u.jsx(D.Suspense,{fallback:u.jsx(Oe,{}),children:u.jsx(ey,{session:r,ownerLookup:true},"contractLookup")}):b==="incidentReports"&&Ii?u.jsx(D.Suspense,');
 replace('!!Wl.length&&u.jsx("aside",{className:"notification-toast-stack"',
  'canViewForms&&!r.mustChangePassword&&(J||Pe||r.role==="Department"||r.role==="HumanResources")&&u.jsx(AdministrativeNotices,{sessionId:r.id},r.id),!!Wl.length&&u.jsx("aside",{className:"notification-toast-stack"');
}else if(name.startsWith('AdministrativeRequests-')){
 replace('AdministrativeRequestsBoard as __RequestsBoard}', 'AdministrativeRequestsBoard as __RequestsBoard,AgencyOwnerLookup as __OwnerLookup}');
 replace(',[ve,Pe]=t.useState([]),[T,fe]=t.useState([])','');
 replace(/async function _e\(a\)\{[\s\S]+?(?=const pickupCode=)/,'function _e(a){M(a),oe(""),w(""),ye(a.administrativeRequest?.targetName||"");}');
 replace('ready=Q.trim().length>=3&&(!Z||T.length===b)','ready=Q.trim().length>=3');
 replace('assetIds:Z?T:[],receivedBy:Q.trim()','receivedBy:Q.trim()');
 replace('!Z&&n.message.startsWith("Selecciona exactamente 1 unidad")','n.message.startsWith("Selecciona exactamente ")');
 replace('[T,l,Z,C,pickupCode,ready,Q]','[l,C,pickupCode,ready,Q]');
 replace(/Z&&e\.jsxs\("fieldset",\{className:"admin-asset-picker"[\s\S]+?(?=e\.jsxs\("label",\{children:\["Nombre de quien recibe")/,'');
 replace('children:he}),!q&&isAdministrativeProfile(d)', 'children:he}),...(ownerLookup?[e.jsx("header",{className:"ar-board-header",children:e.jsx("h2",{children:"Consulta de solicitudes de contratos"})}),e.jsx(__OwnerLookup,{items:S,loading:q,onOpen:Be})]:[!q&&isAdministrativeProfile(d)');
 replace(',ownerLookup:ownerLookup&&!o&&!c','');
 replace('})]})]})})]})]});}function Da','})]})]})})])]})]});}function Da');
}else if(name.startsWith('AdministrativePortal-')){
 replace(',ownerLookup:true','',2);
}else if(name.startsWith('administrative-requests-board-')){
 replace('export{ke as AdministrativeRequestsBoard,ve as matchesAgencyOwner}', 'export{ke as AdministrativeRequestsBoard,ve as matchesAgencyOwner,fe as AgencyOwnerLookup}');
}
assert.deepEqual(ts.createSourceFile(name,bundle,ts.ScriptTarget.Latest,true).parseDiagnostics.map(d=>({position:d.start,message:d.messageText})),[],name);
process.stdout.write(bundle);
