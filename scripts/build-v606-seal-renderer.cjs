const fs = require('node:fs');
const ts = require('typescript');

const file = 'src/components/vite/institutionalReceiptPdf.ts';
const source = ts.createSourceFile(file, fs.readFileSync(file,'utf8'), ts.ScriptTarget.Latest, true);
let renderer;
function find(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'drawRequestStatusSeal') {
    renderer = node.initializer.getText(source);
    return;
  }
  ts.forEachChild(node,find);
}
find(source);
if (!renderer) throw Error('Institutional stamp renderer is missing');

const layout = fs.readFileSync('src/components/vite/incidentDecisionSeals.ts','utf8');
const compile = value => ts.transpileModule(value,{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext},
}).outputText;
process.stdout.write(JSON.stringify({
  layout: compile(layout).replace('export function drawIncidentDecisionSeals','function drawIncidentDecisionSeals'),
  renderer: compile(`const renderer = ${renderer};`).trim().replace(/^const renderer = /,'').replace(/;$/,''),
}));
