const fs = require('node:fs');
const assert = require('node:assert/strict');
const ts = require('typescript');

const source = fs.readFileSync(0,'utf8');
const layout = fs.readFileSync('src/components/vite/administrativeSealLayout.ts','utf8');
const offsets = Object.fromEntries(['status','delivery'].map(key=>{
  const match = layout.match(new RegExp(key+':\\{x:[\\d.]+,top:([\\d.]+)'));
  assert(match,`Missing PDF offset for ${key}`);
  return [key,Number(match[1])];
}));
const oldSection = /const custodyShown=h\.useRef\(false\),\[jumpToCustody,setJumpToCustody\]=h\.useState\(false\);[\s\S]*?\},\[showCustodySeals,jumpToCustody,T,R,o\]\);/g;
assert.equal([...source.matchAll(oldSection)].length,1);
let output=source.replace(oldSection,`const custodyShown=h.useRef(false),[sealTarget,setSealTarget]=h.useState(null);
  function revealSeals(target){D(1);setSealTarget(target);}
  h.useEffect(()=>{
    if(!showCustodySeals){custodyShown.current=false;return;}
    if(custodyShown.current)return;
    custodyShown.current=true;revealSeals("authorization");
  },[showCustodySeals]);
  h.useLayoutEffect(()=>{
    if(!showCustodySeals||!sealTarget||T||R!==1||!o)return;
    const element=S.current,paper=I.current;
    if(!element||!paper?.height)return;
    const start=sealTarget==="authorization"?${offsets.status}:${offsets.delivery};
    const rect=paper.getBoundingClientRect();
    const paperTop=rect.top-element.getBoundingClientRect().top+element.scrollTop;
    element.scrollTop=paperTop+rect.height*(start/297)-12;
    element.scrollIntoView({block:"nearest"});setSealTarget(null);
  },[showCustodySeals,sealTarget,T,R,o]);`);
const oldButton='showCustodySeals&&e.jsx("button",{type:"button",disabled:T,onClick:revealCustodySeals,children:"Ver sellos de entrega y recepción"}),';
assert.equal(output.split(oldButton).length,2);
output=output.replace(oldButton,'showCustodySeals&&e.jsx("button",{type:"button",disabled:T,onClick:()=>revealSeals("authorization"),children:"Ver QR autorizado"}),showCustodySeals&&e.jsx("button",{type:"button",disabled:T,onClick:()=>revealSeals("custody"),children:"Ver sellos de entrega y recepción"}),');
assert.deepEqual(ts.createSourceFile('viewer.js',output,ts.ScriptTarget.Latest,true).parseDiagnostics,[]);
process.stdout.write(output);
