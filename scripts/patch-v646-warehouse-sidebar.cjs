const fs = require('node:fs');
const ts = require('typescript');
let source = fs.readFileSync(0, 'utf8');
function replace(before, after) {
  if (source.split(before).length !== 2) throw new Error('Unexpected sidebar marker: ' + before);
  source = source.replace(before, () => after);
}
replace('sidebar-section-label",children:"Organización"}),kt&&u.jsxs("button",{type:"button",className:b==="warehouse"',
  'sidebar-section-label",children:"Organización"}),vt&&u.jsxs(u.Fragment,{children:[u.jsxs("button",{type:"button",className:b==="warehouse"');
replace('title:"Almacén central",children:[u.jsx(Jl,{}),u.jsx("span",{children:"Almacén central"})]}),vt&&u.jsxs("button"',
  'title:"Almacén central",children:[u.jsx(Jl,{}),u.jsx("span",{children:"Almacén central"})]}),u.jsxs("button"');
replace('"aria-label":"Actualización automática activa"})]}),!Ot', '"aria-label":"Actualización automática activa"})]})]}),!Ot');
const diagnostics = ts.createSourceFile('entry.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS).parseDiagnostics;
if (diagnostics.length) throw new Error(diagnostics.map(item => item.messageText).join('\n'));
process.stdout.write(source);
