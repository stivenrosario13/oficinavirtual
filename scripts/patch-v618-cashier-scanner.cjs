const fs = require('node:fs');
const assert = require('node:assert/strict');
const ts = require('typescript');

const bundle = fs.readFileSync(0, 'utf8');
const parse = source => ts.createSourceFile('benefits.js', source, ts.ScriptTarget.Latest, true);
const tree = parse(bundle);
const progress = tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'J');
assert(progress);

const source = fs.readFileSync('src/components/vite/LaborBenefitsProgress.tsx', 'utf8');
const replacement = ts.transpileModule(source, {compilerOptions: {
  jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
}}).outputText
  .replace(/^import [^\r\n]+\r?\n/gm, '')
  .replace("import('jsqr')", 'import("./jsQR-BRuiD_ME-V589-V590-V599-V617.js").then(module=>module.j)')
  .replace('export default function LaborBenefitsProgress(', 'function J(');
assert(replacement.includes('function J(') && replacement.includes('jsQR-BRuiD_ME'));
const scoped = 'const useState=M,useRef=te.useRef,useEffect=te.useEffect,submitDocumentAction=Z,isLaborBenefits=z,benefitsStatusLabel=j,_jsx=I,_jsxs=x;\n'+replacement;
const output = bundle.slice(0, progress.getStart(tree))+scoped+bundle.slice(progress.getEnd());
assert.deepEqual(parse(output).parseDiagnostics, []);
process.stdout.write(output);
