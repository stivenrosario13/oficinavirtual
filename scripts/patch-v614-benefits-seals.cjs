const fs=require('node:fs');
const assert=require('node:assert/strict');
const ts=require('typescript');
const bundle=fs.readFileSync(0,'utf8');
const read=path=>fs.readFileSync(path,'utf8');
const ast=ts.createSourceFile('benefits.js',bundle,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
const compile=value=>ts.transpileModule(value,{compilerOptions:{
  jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,
}}).outputText.replace(/^import [^\r\n]*\r?\n/gm,'');
const locate=(tree,name)=>tree.statements.find(statement=>ts.isFunctionDeclaration(statement)&&statement.name?.text===name);
const progress=compile(read('src/components/vite/LaborBenefitsProgress.tsx'));
const progressStart='export default function LaborBenefitsProgress({ item, onChanged }) {';
assert(progress.startsWith(progressStart));
const newProgress=progress.replace(progressStart,'function J({ item, onChanged }) {\n    const useState=M,useRef=(value)=>te.useRef(value),submitDocumentAction=Z,isLaborBenefits=z,benefitsStatusLabel=j,_jsx=I,_jsxs=x;');

const pdfSource=ts.createSourceFile('labor-benefits-pdf.ts',read('src/lib/labor-benefits-pdf.ts'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
const pdf=locate(pdfSource,'buildBenefitsSealedCopy').getText(pdfSource);
const start='export async function buildBenefitsSealedCopy(original, item, logo, origin) {';
let newPdf=compile(pdf);
assert(newPdf.startsWith(start));
newPdf=newPdf.replace(start,'async function qe(original, item, logo, origin) {\n    const isLaborBenefits=z,regenerateLaborBenefitsPdf=ne,administrativeCustodyLayout=ee,administrativeSealLayout=X;')
  .replace("import('pdf-lib')",'import("./benefits-BYDCCSTV-V611.js")')
  .replace("import('qrcode')",'import("./benefits-IYML5U6U-V611.js")')
  .replace("import('../components/vite/warehouseCustodySealPdf')",'import("./benefits-I4AKGMCG-V611.js")');
assert(!newPdf.includes("import('"));
const authorization=compile(read('src/lib/labor-benefits-authorization-pdf.ts')).replace(/^export function /m,'function ');
assert(authorization.includes('function drawBenefitsAuthorizationSeal(')&&!authorization.includes('export function'));

let output=bundle;
const replacements=[{node:locate(ast,'J'),code:newProgress},{node:locate(ast,'qe'),code:authorization+'\n'+newPdf}];
assert(replacements.every(x=>x.node));
for(const {node,code} of replacements.sort((a,b)=>b.node.getStart(ast)-a.node.getStart(ast))){
  output=output.slice(0,node.getStart(ast))+code+output.slice(node.getEnd());
}
assert.equal(ts.createSourceFile('benefits-patched.js',output,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS).parseDiagnostics.length,0);
process.stdout.write(output);
