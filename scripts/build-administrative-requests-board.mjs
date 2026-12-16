import {createRequire} from 'node:module';
import path from 'node:path';

const {build}=createRequire(import.meta.resolve('vite'))('esbuild');
const directory=process.argv[2];
if(!directory) throw Error('Falta la carpeta de compilación.');
const target=process.argv[3];
const iconModule=target==='V625'?'./icons-BP13l6N_-V589-V590-V599-V625.js':'./icons-BP13l6N_.js?v=V561-COLOR-PRESTACIONES-V560-20261121';
const mainModule=target==='V625'?'./index-V599-UNICO-V625.js?v=V625-RECEPCION-Y-RETIRO-ADMINISTRATIVO':'./index-V588-UNICO.js?v=V588-FORMULARIOS-ADMINISTRATIVOS-20261124';
const runtime={
 react:`import {a as react} from "${iconModule}";export const useState=react.useState,useMemo=react.useMemo,useDeferredValue=react.useDeferredValue;`,
 'react/jsx-runtime':`import {j} from "${mainModule}";export const jsx=j.jsx,jsxs=j.jsxs,Fragment=Symbol.for("react.fragment");`,
};

await build({
 entryPoints:['src/components/vite/AdministrativeRequestsBoard.tsx'],
 outfile:path.join(directory,'administrative-requests-board-V588.js'),
 bundle:true,minify:true,format:'esm',platform:'browser',target:'es2022',jsx:'automatic',tsconfig:'tsconfig.app.json',
 loader:{'.css':'empty'},
 plugins:[{name:'published-react',setup(builder){
  builder.onResolve({filter:/^react(?:\/jsx-runtime)?$/},args=>({path:args.path,namespace:'published-react'}));
  builder.onResolve({filter:/^\.\//,namespace:'published-react'},args=>({path:args.path,external:true}));
  builder.onLoad({filter:/.*/,namespace:'published-react'},args=>({contents:runtime[args.path],loader:'js'}));
 }}],
});
