const fs=require('node:fs');
const assert=require('node:assert/strict');
const ts=require('typescript');

const bundle=fs.readFileSync(0,'utf8');
const parse=source=>ts.createSourceFile('benefits.js',source,ts.ScriptTarget.Latest,true);
const find=(tree,name)=>tree.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text===name);
const tree=parse(bundle),current=find(tree,'J');
assert(current&&current.getText(tree).includes('completeRecipient'));

const source=fs.readFileSync('src/components/vite/LaborBenefitsProgress.tsx','utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const nextTree=parse(compiled);
const next=find(nextTree,'LaborBenefitsProgress').getText(nextTree).replace('export default function LaborBenefitsProgress(', 'function J(');
assert(next.startsWith('function J(')&&next.includes('scannerReady'));

const output=bundle.slice(0,current.getStart(tree))+next+bundle.slice(current.getEnd());
assert.deepEqual(parse(output).parseDiagnostics,[]);
process.stdout.write(output);
