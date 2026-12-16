const fs=require('node:fs');
const assert=require('node:assert/strict');
const ts=require('typescript');
let bundle=fs.readFileSync(0,'utf8');

function replace(oldText,newText){
  assert.equal(bundle.split(oldText).length,2,`Unexpected number of occurrences: ${oldText}`);
  bundle=bundle.replace(oldText,()=>newText);
}
replace(
  "const start = buffer.toUpperCase().lastIndexOf('REAL-CHEQUES');",
  "const start = Math.max(buffer.toUpperCase().lastIndexOf('REAL-CHEQUES'), buffer.toUpperCase().lastIndexOf(\"REAL'CHEQUES\"));"
);
const source=fs.readFileSync('src/components/vite/LaborBenefitsProgress.tsx','utf8');
const transpiled=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
const findMatcher=text=>text.match(/function matchQr\(raw\) \{[\s\S]*?(?=\n    function queueRead)/)?.[0];
const previous=findMatcher(bundle),next=findMatcher(transpiled);
assert(previous&&next&&next.includes('Ç'));
replace(previous,next);
assert.deepEqual(ts.createSourceFile('benefits.js',bundle,ts.ScriptTarget.Latest,true).parseDiagnostics,[]);
process.stdout.write(bundle);
