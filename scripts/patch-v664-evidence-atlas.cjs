const fs = require('node:fs');
const ts = require('typescript');
const {loadEnv} = require('vite');
const bundle = fs.readFileSync(0, 'utf8');
const { outputText } = ts.transpileModule(fs.readFileSync('src/components/vite/EvidenceAtlasMap.tsx','utf8'),{
 compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},
});
const sharedSatelliteMaps = loadEnv('production', process.cwd()).VITE_ATLAS_SHARED_SATELLITE_MAPS || '';
const component=outputText.replace(/^import .*;\r?\n/gm,'')
 .replace(/import\.meta\.env\.VITE_ATLAS_SHARED_SATELLITE_MAPS/g, () => JSON.stringify(sharedSatelliteMaps))
 .replace('export default function EvidenceAtlasMap','function EvidenceAtlasMap');
if(/^\s*(import|export)\s/m.test(component))throw new Error('Unexpected module syntax in the evidence map.');
const oldMapUrl = /,ms=D\?`https:\/\/www\.openstreetmap\.org\/export\/embed\.html\?bbox=[^`]+`:""(?=;return)/;
const injected = '\nconst AtlasEvidenceLocation=(()=>{';
const installed = bundle.indexOf(injected);
let patched;
if (installed>=0) {
 if (!/return EvidenceAtlasMap;\s*\}\)\(\);\s*$/.test(bundle)) throw new Error('Unexpected end of the Atlas module.');
 patched=bundle.slice(0,installed);
} else {
 const start=bundle.indexOf('e.jsxs("div",{className:"admin-map-panel"');
 const end=bundle.indexOf('e.jsxs("div",{className:"admin-readiness"',start);
 if(start<0||end<0||!bundle.slice(start,end).includes('D?e.jsx("iframe",{title:"Mapa administrativo"')){
  throw new Error('The evidence map does not match the deployed component.');
 }
 patched=bundle.slice(0,start)+'e.jsx(AtlasEvidenceLocation,{latest:D}),'+bundle.slice(end);
 if(!oldMapUrl.test(patched))throw new Error('The obsolete map URL was not found.');
 patched=patched.replace(oldMapUrl,'');
}
process.stdout.write(patched+`\nconst AtlasEvidenceLocation=(()=>{
 const {_jsx,_jsxs,_Fragment}={_jsx:e.jsx,_jsxs:e.jsxs,_Fragment:Symbol.for('react.fragment')};
 const {useRef,useState}=x;
 const MapIcon=Es,MapPin=Ge;
 ${component}
 return EvidenceAtlasMap;
})();`);
