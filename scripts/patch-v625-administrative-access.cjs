const fs=require('node:fs');
const assert=require('node:assert/strict');
const ts=require('typescript');
const name=process.argv[2];
let text=fs.readFileSync(0,'utf8');
function replace(before,after){
  assert(text.includes(before),`${name} missing ${before}`);
  text=text.replaceAll(before,()=>after);
}
if(name.startsWith('AdministrativeRequests-')){
  replace('function Ta({session:d,department:v,incidentOnly:A=!1})',
    'function Ta(props){return props.session.permissions.canViewDocuments===true?e.jsx(AdministrativeRequestsContent,props):null;}function AdministrativeRequestsContent({session:d,department:v,incidentOnly:A=!1,ownerLookup=false})');
  replace('gasolineOnly:o,incidentOnly:c,department:k,','gasolineOnly:o,incidentOnly:c,department:k,ownerLookup:ownerLookup&&!o&&!c,');
  replace('formType!=="INCIDENT_REPORT"&&u&&(d.role===','formType!=="INCIDENT_REPORT"&&d.permissions.canManageAdministrativeAssets===true&&(d.role===');
  replace('canDeliver:row=>row.isRecipient===true&&','canDeliver:row=>row.isRecipient===true&&row.recipientDepartment==="Administración"&&');
}else if(name.startsWith('AdministrativePortal-')){
  replace('const i=p??"forms",c=j(a)','const canViewForms=t.permissions.canViewDocuments===true,requested=p??"forms",i=requested==="forms"&&!canViewForms?(t.permissions.canCreateTickets?"support":"warehouse"):requested,c=j(a)');
  replace('children:e.jsx(l,{session:t,department:"SUPERVISION",warehouseAccess:!1,embedded:!0})',
    'children:[canViewForms&&e.jsx(E,{session:t,department:"SUPERVISION",ownerLookup:true}),e.jsx(l,{session:t,department:"SUPERVISION",warehouseAccess:!1,embedded:!0})]');
  replace('incidentOnly:n}):e.jsx(l','incidentOnly:n,ownerLookup:true}):e.jsx(l');
}else if(name.startsWith('AdministrativeWorkspace-')){
  // The forms component also rejects direct rendering. Suppress this route's outer heading.
  const match=text.match(/function it\(\{session:(\w+),section:(\w+)="files",departmentCode:(\w+)="ADMINISTRATIVE"\}\)\{/);
  assert(match,`${name} workspace entry changed`);
  replace(match[0],match[0]+`if(${match[2]}==="forms"&&${match[1]}.permissions.canViewDocuments!==true)return null;`);
}else{
  replace('function pc({section:o,onSelect:h,canWorkshop:S=!1})','function pc({section:o,onSelect:h,canWorkshop:S=!1,canViewForms=false})');
  replace('{key:"forms",label:"Formularios administrativos",icon:Yn},{key:"warehouse"','...(canViewForms?[{key:"forms",label:"Formularios administrativos",icon:Yn}]:[]),{key:"warehouse"');
  replace('canAudit:m,canInventory:O=!1})','canAudit:m,canInventory:O=!1,canViewForms=false})');
  replace('label:"Formularios administrativos",icon:Yn,show:!0','label:"Formularios administrativos",icon:Yn,show:canViewForms');
  replace('Ii=J||ae||nn','canViewForms=r.permissions.canViewDocuments===true,Ii=canViewForms&&(J||ae||nn)');
  replace('u.jsx(pc,{section:','u.jsx(pc,{canViewForms,section:');
  replace('u.jsx(jm,{section:','u.jsx(jm,{canViewForms,section:');
  replace('J&&u.jsxs("button",{type:"button",className:b==="incidentReports"', 'canViewForms&&J&&u.jsxs("button",{type:"button",className:b==="incidentReports"');
  replace('!J&&!ae&&nn&&u.jsxs("button"','canViewForms&&!J&&!ae&&nn&&u.jsxs("button"');
  replace('u.jsxs("button",{type:"button",className:b==="incidentReports"', 'u.jsxs("button",{hidden:!canViewForms,type:"button",className:b==="incidentReports"');
}
assert.deepEqual(ts.createSourceFile(name,text,ts.ScriptTarget.Latest,true).parseDiagnostics,[]);
process.stdout.write(text);
