const fs = require('node:fs');
const ts = require('typescript');
const name = process.argv[2];
let bundle = fs.readFileSync(0, 'utf8');

if (name.startsWith('administrative-requests-board-')) {
  const source = fs.readFileSync('src/components/vite/AdministrativeRequestsBoard.tsx', 'utf8');
  const start = source.indexOf('export function contractProgress(');
  const end = source.indexOf('function formGroup(', start);
  if (start < 0 || end <= start) throw new Error('Source stage component not found');
  const compiled = ts.transpileModule(source.slice(start, end), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
  }).outputText
    .replace(/^import .*;\r?\n/gm, '')
    .replace(/^export /gm, '')
    .replace(/\b(_jsx|_jsxs|_Fragment|useState|useMemo|dateFormatter|matchesAgencyOwner)\b/g, name => ({
      _jsx: 't', _jsxs: 'a', _Fragment: 'M', useState: 'm', useMemo: 'C',
      dateFormatter: 'ge', matchesAgencyOwner: 've',
    })[name])
    .replace('function AgencyOwnerLookup(', 'function fe(');
  const from = bundle.indexOf('function fe({items:');
  const to = bundle.indexOf('function he(', from);
  if (from < 0 || to <= from) throw new Error('Published lookup not found');
  bundle = bundle.slice(0, from) + compiled + bundle.slice(to);
} else {
  const previous = 'e.jsx(__OwnerLookup,{items:S,loading:q,onOpen:Be})';
  if (bundle.split(previous).length !== 2 || !bundle.includes('onRefresh:C,onOpen:Be')) {
    throw new Error('Published contract lookup hook not found');
  }
  bundle = bundle.replace(previous, 'e.jsx(__OwnerLookup,{items:S,loading:q,refreshing:$,onOpen:Be,onRefresh:()=>void C()})');
}
const diagnostics = ts.createSourceFile(name, bundle, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS).parseDiagnostics;
if (diagnostics.length) throw new Error(diagnostics.map(item => item.messageText).join('\n'));
process.stdout.write(bundle);
