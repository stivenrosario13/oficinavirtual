const fs = require("node:fs");
let source = fs.readFileSync(0, "utf8");
function replace(before, after) {
  if (source.split(before).length !== 2) throw new Error("Unexpected warehouse navigation: " + before);
  source = source.replace(before, after);
}
if (process.argv[2].startsWith("AdministrativePortal-")) {
  replace('children:[canViewForms&&e.jsx(E,{session:t,department:"SUPERVISION",ownerLookup:true}),e.jsx(l,{session:t,department:"SUPERVISION",warehouseAccess:!1,embedded:!0})]',
    'children:p==="warehouse"||!canViewForms?e.jsx(l,{session:t,department:"SUPERVISION",warehouseAccess:!1,embedded:!0}):e.jsx(E,{session:t,department:"SUPERVISION",ownerLookup:true})');
} else {
  replace('reception:"Recepción virtual",systemAudit:', 'reception:"Solicitudes administrativas",warehouseRequests:"Solicitudes a Almacén",systemAudit:');
  for (const caption of ["Recepción virtual", "Recepción"]) {
    const title = caption === "Recepción virtual" ? ',title:"Recepción virtual"' : "";
    const original = `u.jsxs("button",{type:"button",className:b==="reception"?"active":"","aria-current":b==="reception"?"page":void 0,onClick:()=>k("reception")${title},children:[u.jsx(Yn,{}),u.jsx("span",{children:"${caption}"})]})`;
    const warehouse = 'u.jsxs("button",{type:"button",className:b==="warehouseRequests"?"active":"","aria-current":b==="warehouseRequests"?"page":void 0,onClick:()=>k("warehouseRequests"),children:[u.jsx(Jl,{}),u.jsx("span",{children:"Solicitudes a Almacén"})]})';
    replace(original, "canViewForms&&" + original.replaceAll(caption, "Solicitudes administrativas") + "," + warehouse);
  }
  replace('(b==="reception"||r.role==="Administrative")&&(ae||r.role==="Administrative")?',
    'ae&&b==="warehouseRequests"?u.jsx(D.Suspense,{fallback:u.jsx(Oe,{}),children:u.jsx(Om,{session:r,section:"warehouse"})}):(b==="reception"||r.role==="Administrative")&&(ae||r.role==="Administrative")?');
}
process.stdout.write(source);
