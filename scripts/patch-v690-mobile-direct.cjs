const fs = require('node:fs');
const ts = require('typescript');

let bundle = fs.readFileSync(process.argv[2], 'utf8');
const source = fs.readFileSync('src/App.tsx', 'utf8');
const start = source.indexOf('  const mobileMainViews:');
const mapEnd = source.indexOf('  const keepsPreviousMobileMenu', start);
const toggleStart = source.indexOf('  const toggleMobileDirectory', mapEnd);
const end = source.indexOf('  const searchModules', start);
if (start < 0 || mapEnd < 0 || toggleStart < 0 || end < 0) throw new Error('Source navigation controls are missing.');

function transpile(code) {
  return ts.transpileModule(code, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
  }).outputText.replace(/^import .*;\r?\n/gm, '');
}

const controls = transpile(source.slice(start, mapEnd) + source.slice(toggleStart, end))
  .replace(/\bsidebarOpen\b/g, 'ie').replace(/\bsetSidebarOpen\b/g, 'be');
const component = transpile(fs.readFileSync('src/components/vite/MobileDirectMenu.tsx', 'utf8'))
  .replace('export default function MobileDirectMenu', 'function MobileDirectMenu');
if (/^\s*(import|export)\s/m.test(component + controls)) throw new Error('Unexpected navigation module syntax.');
const code = `const PortalMobileDirectMenu=(()=>{
const {_jsx,_jsxs,_Fragment}={_jsx:u.jsx,_jsxs:u.jsxs,_Fragment:Symbol.for("react.fragment")};
const {useEffect,useState}=D;
const Home=()=>_jsx("svg",{viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:2,"aria-hidden":"true",children:_jsx("path",{d:"m3 10 9-7 9 7v10H3z M9 20v-6h6v6"})});
const LayoutGrid=()=>_jsx("svg",{viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:2,"aria-hidden":"true",children:_jsx("path",{d:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"})});
${component}
return MobileDirectMenu;
})();\n`;

const entry = 'function dy(';
if (bundle.split(entry).length !== 2) throw new Error('Home module location is ambiguous.');
bundle = bundle.replace(entry, () => code + entry);
const legacyStart = bundle.indexOf('const mobilePrimary=');
const legacyEnd = bundle.indexOf(' return u.jsxs("div",', legacyStart);
if (legacyStart < 0 || legacyEnd < 0) throw new Error('Current dock state was not found.');
bundle = bundle.slice(0, legacyStart) + 'const keepsPreviousMobileMenu=ae||Ot;\n' + controls + bundle.slice(legacyStart);

const nav = bundle.indexOf('"aria-label":"Secciones principales en móvil"');
const navStart = bundle.lastIndexOf('u.jsxs("nav",', nav);
const navBoundary = '\n      ]})]})}),u.jsxs("main"';
const navEnd = bundle.indexOf(navBoundary, nav);
if (nav < 0 || navStart < 0 || navEnd < 0) throw new Error('Current dock markup was not found.');
const navClosing = navEnd + '\n      ]})'.length;
bundle = bundle.slice(0, navStart) + 'keepsPreviousMobileMenu?' + bundle.slice(navStart, navClosing) + ':null' + bundle.slice(navClosing);

const editorAnchor = 'u.jsx("button",{type:"button",className:"sidebar-mobile-close"';
if (bundle.split(editorAnchor).length !== 2) throw new Error('Sidebar header location is ambiguous.');
bundle = bundle.replace(editorAnchor, () => 'u.jsx("button",{type:"button",className:"mobile-directory-edit","aria-haspopup":"dialog","aria-controls":"mobile-shortcuts",onClick:()=>document.querySelector("#mobile-shortcuts")?.showModal(),children:"Editar barra"}),' + editorAnchor);
const footer = 'u.jsx("footer",{children:"© 2026 Oficina Virtual · Control seguro y confidencial · Web V483"})]})]}),';
if (bundle.split(footer).length !== 2) throw new Error('App shell location is ambiguous.');
bundle = bundle.replace(footer, () => footer + '!keepsPreviousMobileMenu&&u.jsx(PortalMobileDirectMenu,{modules:quickAccessModules,accountId:r.id,view:b,activeViews:mobileMainViews,unreadTickets:re,directoryOpen:ie,onHome:()=>k("home"),onDirectory:toggleMobileDirectory}),');
process.stdout.write(bundle);
