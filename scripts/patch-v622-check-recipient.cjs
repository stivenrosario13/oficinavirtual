const fs=require('node:fs');
const assert=require('node:assert/strict');
const ts=require('typescript');

const bundle=fs.readFileSync(0,'utf8');
const read=path=>fs.readFileSync(path,'utf8');
const parse=source=>ts.createSourceFile('benefits.ts',source,ts.ScriptTarget.Latest,true);
const find=(tree,name)=>tree.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text===name);
const compile=source=>ts.transpileModule(source,{compilerOptions:{
  jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,
}}).outputText;

const tree=parse(bundle);
const progressTree=parse(compile(read('src/components/vite/LaborBenefitsProgress.tsx')));
const progress=find(progressTree,'LaborBenefitsProgress').getText(progressTree)
  .replace('export default function LaborBenefitsProgress(', 'function J(');
const helpers=compile(read('src/lib/labor-benefits-workflow.ts')).match(/^export const benefitsRecipientNoteLabel = .*;\r?\nexport function benefitsRecipientFromNote\([^)]*\) \{[\s\S]*?^}/m)?.[0]
  .replace(/^export /gm,'');
assert(helpers&&progress.startsWith('function J('));

const pdfTree=parse(read('src/lib/labor-benefits-pdf.ts'));
const pdf=compile(find(pdfTree,'buildBenefitsSealedCopy').getText(pdfTree))
  .replace('export async function buildBenefitsSealedCopy(original, item, logo, origin) {',
    'async function qe(original, item, logo, origin) {\n    const isLaborBenefits=z,regenerateLaborBenefitsPdf=ne,administrativeCustodyLayout=ee,administrativeSealLayout=X;')
  .replace("import('pdf-lib')",'import("./benefits-BYDCCSTV-V621.js")')
  .replace("import('qrcode')",'import("./benefits-IYML5U6U-V621.js")')
  .replace("import('../components/vite/warehouseCustodySealPdf')",'import("./benefits-I4AKGMCG-V621.js")');
assert(pdf.startsWith('async function qe(')&&!pdf.includes("import('"));

const replacements=[{node:find(tree,'J'),text:helpers+'\n'+progress},{node:find(tree,'qe'),text:pdf}];
assert(replacements.every(entry=>entry.node));
let output=bundle;
for(const {node,text} of replacements.sort((a,b)=>b.node.getStart(tree)-a.node.getStart(tree))){
  output=output.slice(0,node.getStart(tree))+text+output.slice(node.getEnd());
}
assert.deepEqual(parse(output).parseDiagnostics,[]);
process.stdout.write(output);
