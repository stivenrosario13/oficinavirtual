const fs=require('node:fs');
const assert=require('node:assert/strict');
const ts=require('typescript');
const name=process.argv[2];
let bundle=fs.readFileSync(0,'utf8');
const read=path=>fs.readFileSync(path,'utf8');
const parse=text=>ts.createSourceFile('form.ts',text,ts.ScriptTarget.Latest,true);
const find=(tree,symbol)=>tree.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text===symbol);
const compile=text=>ts.transpileModule(text,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
function replace(before,after){
  assert.equal(bundle.split(before).length,2,`${name}: unexpected matches for ${before.slice(0,100)}`);
  bundle=bundle.replace(before,()=>after);
}
const layout=compile(read('src/components/vite/administrativeSealLayout.ts'));
const spaces=layout.match(/^export const administrativeFormSealSpaces = .*;$/m)?.[0].replace('export ','');
const observations=layout.match(/^export const administrativeObservationsSpace = .*;$/m)?.[0].replace('export ','');
assert(spaces&&observations);
const tree=parse(bundle);

if(name.startsWith('labor-benefits-workflow-')){
  const source=parse(read('src/components/vite/administrativeFormPdf.ts'));
  const generator=compile(find(source,'buildAdministrativeFormPdf').getText(source))
    .replace('export async function buildAdministrativeFormPdf(', 'async function Y(')
    .replace("import('jspdf')",'import("./benefits-UIS473CF-V625.js")')
    .replace("import('qrcode')",'import("./benefits-IYML5U6U-V625.js")');
  assert(generator.startsWith('async function Y(')&&!generator.includes("import('"));
  replace(find(tree,'Y').getText(tree),spaces+'\n'+observations+'\n'+generator);
}else if(name.startsWith('administrative-form-data-')){
  const generator=tree.statements.find(node=>ts.isFunctionDeclaration(node)&&node.getText(tree).includes('REAL-ADMINISTRATIVE-FORM-V376|RECEIPT_SIGNATURE_PAGE='));
  assert(generator?.name);
  replace(generator.getText(tree),`async function ${generator.name.text}(input){const module=await import("./labor-benefits-workflow-V587-V589-V590-V599-V625.js");return module.buildAdministrativeFormPdf(input);}`);
}else{
  const source=parse(read('src/components/vite/administrativeLegacySealPage.ts'));
  const legacy=compile(find(source,'addLegacyAdministrativeSealPage').getText(source))
    .replace('export async function','async function')
    .replace('    const request =','    const administrativeSealLayout=qe,administrativeCustodyLayout=Qe,buildAdministrativeFormPdf=__buildAdministrativeFormPdf;\n    const request =');
  assert(legacy.includes('buildAdministrativeFormPdf=__buildAdministrativeFormPdf'));
  replace('buildBenefitsSealedCopy as __buildBenefitsSealedCopy,','buildBenefitsSealedCopy as __buildBenefitsSealedCopy,buildAdministrativeFormPdf as __buildAdministrativeFormPdf,');
  replace('async function sa(a,r,C,m){',spaces+'\n'+legacy+'\nasync function sa(a,r,C,m){');
  replace('const w=await y.load(_),v=w.getSubject()||""','const w=await y.load(_);await addLegacyAdministrativeSealPage(w,r,C,m,bytes=>y.load(bytes));const v=w.getSubject()||""');
  const shrink=bundle.match(/if\(\(i==null\?void 0:i\.page\)===0&&\(!p\|\|g\)\)xe\(n,i\.x,i\.y,i\.width,i\.height\);else\{const j=15\*t,[\s\S]*?\}if\(p\)\{const j=new Date\(p\.at\)/)?.[0];
  assert(shrink?.includes('embedPage'));
  replace(shrink,'if(i?.page===0)xe(n,i.x,i.y,i.width,i.height);if(p&&g){const j=new Date(p.at)');
}
assert.deepEqual(parse(bundle).parseDiagnostics,[]);
process.stdout.write(bundle);
