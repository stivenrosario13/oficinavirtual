const fs = require('node:fs');
const ts = require('typescript');

let bundle = fs.readFileSync(process.argv[2], 'utf8');
function replaceOnce(before, after) {
  if (bundle.split(before).length !== 2) throw new Error(`Unexpected V673 module near ${before.slice(0, 95)}`);
  bundle = bundle.replace(before, () => after);
}

const start = bundle.indexOf('const [PortalProfessionalHome,PortalProfessionalPanel]=(()=>{');
const end = bundle.indexOf('function dy(', start);
if (start < 0 || end < 0 || !/return \[PortalHome,PortalControlPanel\];\s*\}\)\(\);\s*$/.test(bundle.slice(start, end))) {
  throw new Error('The current home view was not found.');
}
const { outputText } = ts.transpileModule(fs.readFileSync('src/components/vite/PortalHome.tsx', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
});
const component = outputText.replace(/^import .*;\r?\n/gm, '')
  .replace('export default function PortalHome', 'function PortalHome')
  .replace('export function PortalControlPanel', 'function PortalControlPanel');
if (/^\s*(import|export)\s/m.test(component)) throw new Error('Unexpected home module syntax.');
bundle = bundle.slice(0,start) + `const [PortalProfessionalHome,PortalProfessionalPanel]=(()=>{
  const {_jsx,_jsxs,_Fragment}={_jsx:u.jsx,_jsxs:u.jsxs,_Fragment:Symbol.for('react.fragment')};
  const {useState,useMemo,useEffect}=D;
  const apiFetch=mt;
  const ArrowUpRight=props=>_jsx("svg",{...props,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:2,children:_jsx("path",{d:"M7 17 17 7M7 7h10v10"})});
  ${component}
  return [PortalHome,PortalControlPanel];
})();\n` + bundle.slice(end);

const source = ts.createSourceFile('portal.js', bundle, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
const edits = [];
const property = (obj, name) => obj.properties.find(p=>ts.isPropertyAssignment(p) && p.name.getText(source).replace(/^["']|["']$/g,'')===name);
function children(node) {
  const value=property(node.arguments[1], 'children')?.initializer;
  if (!value || !ts.isArrayLiteralExpression(value)) throw new Error('Expected existing navigation children.');
  return value;
}
const string = node => node && ts.isStringLiteral(node) ? node.text : '';
function visit(node) {
  if (ts.isCallExpression(node) && node.arguments[1] && ts.isObjectLiteralExpression(node.arguments[1])) {
    const options = node.arguments[1];
    if (string(property(options,'aria-label')?.initializer)==='Secciones principales en móvil') {
      const array=children(node);
      const [sections,settings]=array.elements.map(item=>item.getText(source));
      if (!sections.includes('mobile-more-shortcut') || !settings.includes('mobile-settings-shortcut')) throw new Error('Unexpected existing order.');
      edits.push([array.getStart(source),array.getEnd(),`[
        u.jsxs("button",{type:"button",className:b==="home"?"active":"","aria-current":b==="home"?"page":void 0,onClick:()=>k("home"),children:[u.jsx("svg",{viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:2,"aria-hidden":"true",children:u.jsx("path",{d:"m3 10 9-7 9 7v10H3z M9 20v-6h6v6"})}),u.jsx("span",{children:"Inicio"})]}),
        mobilePrimary&&u.jsxs("button",{type:"button",className:mobileViews[mobilePrimary.id]?.includes(b)?"active":"","aria-current":mobileViews[mobilePrimary.id]?.includes(b)?"page":void 0,onClick:mobilePrimary.onSelect,children:[u.jsx(mobilePrimary.icon,{}),u.jsx("span",{children:mobileLabels[mobilePrimary.id]}),mobilePrimary.id==="support"&&re>0&&u.jsx("em",{className:"ticket-alert-badge",children:re>99?"99+":re})]}),
        ${sections},
        ${settings}
      ]`]);
    }
    if (string(property(options,'id')?.initializer)==='mobile-settings-links') {
      const existing=children(children(node).elements[1]);
      const order=['Mi panel','Ubicaciones de agencias','Reportes ejecutivos','Usuarios y permisos','Almacenamiento'];
      const values=existing.elements.map(item=>item.getText(source));
      if (values.length!==order.length||!order.every(label=>values.filter(s=>s.includes(`children:"${label}"`)).length===1)) throw new Error('Unexpected settings menu.');
      edits.push([existing.getStart(source),existing.getEnd(),`[${order.map(label=>values.find(s=>s.includes(`children:"${label}"`))).join(',')}]`]);
    }
  }
  ts.forEachChild(node, visit);
}
visit(source);
if(edits.length!==2) throw new Error('Expected both mobile menu definitions.');
for(const [start,end,replacement] of edits.sort((a,b)=>b[0]-a[0])) bundle=bundle.slice(0,start)+replacement+bundle.slice(end);
replaceOnce('main-nav mobile-main-nav ${ae||r.role', 'main-nav mobile-main-nav portal-mobile-ordered ${ae||r.role');
const definitions='const quickAccessModules=canOpenControlPanel?';
if(bundle.split(definitions).length!==2)throw new Error('Missing quick access list.');
const insertion=bundle.indexOf('\n',bundle.indexOf(definitions));
bundle=bundle.slice(0,insertion)+`
const mobilePrimary=[...(J?["warehouse"]:[]),"support","audit","warehouse","forms","workshop","reception","control-panel"].map(id=>quickAccessModules.find(module=>module.id===id)).find(Boolean);
const mobileLabels={support:ae?"Mis tickets":"Soporte",audit:"Auditoría",warehouse:"Almacén",forms:"Formularios",workshop:"Taller",reception:"Solicitudes","control-panel":"Panel"};
const mobileViews={support:["tickets","managerSupport"],audit:["audit"],warehouse:["warehouse"],forms:["incidentReports","reception"],workshop:["workshop"],reception:["reception"],"control-panel":["controlPanel"]};
`+bundle.slice(insertion);

const homeButtonStart=bundle.indexOf('u.jsxs("button",{type:"button",title:"Inicio"');
const homeButtonEnd=bundle.indexOf(',!Pt&&r.permissions.canViewDashboard',homeButtonStart);
if(homeButtonStart<0||homeButtonEnd<0)throw new Error('Missing existing Inicio sidebar button.');
const homeButton=bundle.slice(homeButtonStart,homeButtonEnd);
bundle=bundle.slice(0,homeButtonStart)+bundle.slice(homeButtonEnd+1);
const general='u.jsx("span",{className:"sidebar-section-label",children:"General"}),';
replaceOnce(general,general+homeButton+',');
process.stdout.write(bundle);
