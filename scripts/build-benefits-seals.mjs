import path from 'node:path';
import {createRequire} from 'node:module';

const {build}=createRequire(import.meta.resolve('vite'))('esbuild');
const [outdir,version,release]=process.argv.slice(2);
const main=`./index-${version}-UNICO.js?v=${release}`;
const aliases={
 'react':`export {a as __react} from './icons-BP13l6N_-V589-V590-${version}.js'; import {a} from './icons-BP13l6N_-V589-V590-${version}.js'; export const useState=(...args)=>a.useState(...args);`,
 'react/jsx-runtime':`import {j} from '${main}'; export const jsx=(...args)=>j.jsx(...args), jsxs=(...args)=>j.jsxs(...args), Fragment=Symbol.for('react.fragment');`,
 'api-fetch':`export {a as apiFetch} from '${main}';`,
 'pdf-lib':`export {PDFDocument,StandardFonts,rgb} from './index-Cn5qmVkF-V589-V590-${version}.js';`,
};

await build({
 stdin:{contents:`
 export {default as LaborBenefitsProgress} from './src/components/vite/LaborBenefitsProgress';
 export * from './src/lib/labor-benefits-workflow';
 export * from './src/lib/labor-benefits-pdf';
 export {buildAdministrativeFormPdf} from './src/components/vite/administrativeFormPdf';`,resolveDir:process.cwd(),loader:'tsx',sourcefile:'benefits-seals.tsx'},
 outdir,entryNames:`labor-benefits-workflow-V587-V589-V590-${version}`,chunkNames:'benefits-[hash]',
 bundle:true,splitting:true,format:'esm',platform:'browser',target:'es2022',jsx:'automatic',minify:true,
 plugins:[{name:'published-runtime',setup(builder){
  builder.onResolve({filter:/^(react|react\/jsx-runtime|pdf-lib)$/},args=>({path:args.path,namespace:'published'}));
  builder.onResolve({filter:/[\/]api-fetch$/},()=>({path:'api-fetch',namespace:'published'}));
  builder.onResolve({filter:/^@\//},args=>({path:path.resolve('src',args.path.slice(2)+'.ts')}));
  builder.onResolve({filter:/^\.\//,namespace:'published'},args=>({path:args.path,external:true}));
  builder.onLoad({filter:/.*/,namespace:'published'},args=>({contents:aliases[args.path],loader:'js'}));
 }}],
});
