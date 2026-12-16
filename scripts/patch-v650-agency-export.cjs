const fs = require('node:fs');
const ts = require('typescript');
const name = process.argv[2];
let bundle = fs.readFileSync(0, 'utf8');

function replace(before, after) {
  if (bundle.split(before).length !== 2) throw new Error('Unexpected marker in ' + name + ': ' + before);
  bundle = bundle.replace(before, () => after);
}
function compile(source, jsx) {
  return ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx },
  }).outputText.replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '').trim();
}

if (name.startsWith('TicketCenter-')) {
  const source = fs.readFileSync('src/components/vite/TicketCenter.tsx', 'utf8');
  const from = source.indexOf('  const [agencyDirectoryExporting,');
  const to = source.indexOf('  const downloadAgencyDirectoryTemplate', from);
  if (from < 0 || to <= from) throw new Error('Agency export source not found');
  const exporter = compile(source.slice(from, to), ts.JsxEmit.ReactJSX)
    .replace('await import("exceljs")', 'await ze(()=>import("./exceljs.min-D2rlNpBt-V589-V590-V599-V649.js").then(module=>module.e),__vite__mapDeps([0,1]))')
    .replace(/\b(useState|request|downloadBlob|setError|setNotice)\b/g, key => ({
      useState:'l.useState', request:'re', downloadBlob:'Xc', setError:'E', setNotice:'ee',
    })[key]);
  replace('},$u=async()=>{try{', '};\n' + exporter + '\nconst $u=async()=>{try{');
  replace('children:[Yo.length," resultados"]}),e.jsxs("button",{type:"button",onClick:()=>void $u()',
    'children:[Yo.length," resultados"]}),e.jsxs("button",{type:"button",disabled:agencyDirectoryExporting,onClick:()=>void exportAgencyDirectory(),children:[e.jsx(gs,{}),agencyDirectoryExporting?"Exportando agencias…":"Exportar todas las agencias"]}),e.jsxs("button",{type:"button",onClick:()=>void $u()');
} else if (name.startsWith('UsersPermissionsWorkspace-')) {
  const source = fs.readFileSync('src/components/vite/UserAgencyAssignmentPicker.tsx', 'utf8');
  const index = bundle.indexOf('const {useEffect,useState}=c;');
  if (index < 0) throw new Error('Published Sport picker not found');
  bundle = bundle.slice(0, index) + 'const {useEffect,useId,useState}=c;\n'
    + compile(source, ts.JsxEmit.React).replace(/\bReact\.createElement\b/g, 'c.createElement').replace(/\bReact\.Fragment\b/g, 'c.Fragment');
  replace('"aria-label":"Buscar grupos asignables",value:oe', '"aria-label":"Buscar grupos asignables",placeholder:"Buscar grupo o agencia Sport",value:oe');
  replace('UserSportGroupPicker,{selected:n.sportAgencyIds??[],request:P,onChange:', 'UserSportGroupPicker,{selected:n.sportAgencyIds??[],request:P,sharedQuery:oe,onChange:');
} else {
  replace("onChange: event => { setInput(event.target.value); setQuery(''); }", "onChange: event => setInput(event.target.value)");
  replace('disabled: input.trim().length < 2 || busy', 'disabled: input.trim().length < 2 || loading');
  replace("children: busy ? 'Consultando etapas…'", "children: loading ? 'Consultando etapas…'");
  replace('!busy && results.length > 0 &&', '!loading && results.length > 0 &&');
}
const errors = ts.createSourceFile(name, bundle, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS).parseDiagnostics;
if (errors.length) throw new Error(errors.map(error => error.messageText).join('\n'));
process.stdout.write(bundle);
