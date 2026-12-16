const fs = require('node:fs');
const assert = require('node:assert/strict');
const ts = require('typescript');
const source = fs.readFileSync(0,'utf8');
const bottomOnly = process.argv.includes('--bottom-only');
const ast = ts.createSourceFile('entry.js',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
const targets = new Set(['locations','storage','users','executiveReports','dashboard']);
const edits = [];
const text = node => node.getText(ast);
const property = (object,key) => ts.isObjectLiteralExpression(object) && object.properties.find(p =>
  ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) && p.name.text===key)?.initializer;
const roots = new Map();

function collect(node) {
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText(ast)==='u') {
    for(const [key,marker] of [['className','sidebar-nav'],['aria-label','Secciones principales en móvil'],['className','topbar-view-context']]){
      const value=property(node.arguments[1] ?? ast,key);
      if(value&&ts.isStringLiteral(value)&&value.text===marker){
        assert(!roots.has(marker),marker);
        roots.set(marker,node);
      }
    }
  }
  ts.forEachChild(node,collect);
}
collect(ast);
assert.equal(roots.size,3);

function buttons(marker) {
  const children=property(roots.get(marker).arguments[1],'children');
  assert(ts.isArrayLiteralExpression(children),marker);
  const grouped=[];
  for (const item of children.elements) {
    let button=item;
    while(ts.isBinaryExpression(button)&&button.operatorToken.kind===ts.SyntaxKind.AmpersandAmpersandToken) button=button.right;
    if(!ts.isCallExpression(button)||text(button.arguments[0])!=='"button"')continue;
    const click=property(button.arguments[1],'onClick');
    const target=click&&/^\(\)=>k\("([^"]+)"\)$/.exec(text(click))?.[1];
    if(!targets.has(target))continue;
    grouped.push(text(item));
    edits.push({at:button.arguments[1].getStart(ast)+1,value:'"data-mobile-preference":"",'});
  }
  assert.equal(grouped.length,targets.size,marker);
  return {at:children.getStart(ast)+1,grouped};
}

const settingsIcon='u.jsx("span",{className:"mobile-settings-symbol","aria-hidden":"true",children:"⚙"})';
const sidebar=buttons('sidebar-nav');
edits.push({at:sidebar.at,value:'u.jsxs("details",{id:"mobile-settings-links",className:"mobile-settings-links",children:['+
  'u.jsxs("summary",{children:['+settingsIcon+',u.jsx("span",{children:"Configuración"})]}),'+
  'u.jsxs("div",{children:['+sidebar.grouped.join(',')+']})]}),' });
const dock=buttons('Secciones principales en móvil');
function sheetButton(mode,label,icon,extra='') {
  return 'u.jsxs("button",{type:"button",className:"mobile-settings-shortcut '+extra+'","aria-controls":"portal-sidebar",onClick:()=>{'+
    'const sheet=document.getElementById("portal-sidebar"),group=document.getElementById("mobile-settings-links");'+
    (bottomOnly?'if(sheet){sheet.dataset.mobileSheet="'+mode+'";sheet.scrollTop=0;}':'')+
    'if(group instanceof HTMLDetailsElement)group.open='+ (mode==='settings')+';be(true);'+
    'requestAnimationFrame(()=>'+(mode==='settings'?'group?.querySelector("summary")':'sheet?.querySelector(".sidebar-mobile-close")')+'?.focus());'+
    '},children:['+icon+',u.jsx("span",{children:"'+label+'"})]}),';
}
let shortcuts=sheetButton('settings','Configuración',settingsIcon);
if(bottomOnly){
  const nav=roots.get('Secciones principales en móvil');
  const gate=nav.parent;
  assert(ts.isBinaryExpression(gate)&&gate.right===nav&&text(gate.left)==='!["Administrative","Department"].includes(r.role)&&!Me');
  edits.push({at:gate.getStart(ast),end:nav.getStart(ast),value:''});
  shortcuts=sheetButton('more','Más', 'u.jsx("span",{className:"mobile-settings-symbol","aria-hidden":"true",children:"⋯"})','mobile-more-shortcut')+shortcuts;
}
edits.push({at:dock.at,value:shortcuts});
const top=property(roots.get('topbar-view-context').arguments[1],'children');
const brand='u.jsxs("span",{className:"mobile-header-brand",children:[u.jsx("img",{src:"/loto-real-logo-transparent.png",alt:"Loto Real"}),u.jsx("strong",{children:"Grupo Tejeda"})]})';
edits.push({at:top.getStart(ast),value:'['+brand+',',end:top.getEnd()});

let output=source;
for (const edit of edits.sort((a,b)=>b.at-a.at)) {
  output=output.slice(0,edit.at)+edit.value+(edit.end&&edit.value?source.slice(edit.at,edit.end)+']':'')+output.slice(edit.end??edit.at);
}
assert.equal(ts.createSourceFile('patched.js',output,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS).parseDiagnostics.length,0);
process.stdout.write(output);
