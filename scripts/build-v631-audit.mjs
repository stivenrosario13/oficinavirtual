import fs from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const { build } = createRequire(import.meta.resolve("vite"))("esbuild");
const [directory, release, excelAsset, pdfAsset] = process.argv.slice(2);
const version = release?.match(/^V\d+/)?.[0];
if (!directory || !version || !excelAsset || !pdfAsset) throw new Error("Missing deployed asset paths.");
const runtime = {
  react: `import{a}from "./icons-BP13l6N_-V589-V590-V599-${version}.js";export const{Fragment,useCallback,useEffect,useMemo,useRef,useState}=a;`,
  "react/jsx-runtime": `import{j}from "./index-V599-UNICO-${version}.js?v=${release}";export const{jsx,jsxs}=j;`,
};
await build({
  entryPoints: {
    [`OperationalAccessReports-${version}`]: "src/components/vite/OperationalAccessReports.tsx",
    [`supervisor-assignment-label-${version}`]: "src/lib/supervisor-assignment-label.ts",
  },
  outdir: path.resolve(directory),
  bundle: true,
  minify: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  jsx: "automatic",
  tsconfig: "tsconfig.app.json",
  define: { "import.meta.env": "{}" },
  plugins: [{
    name: "deployed-app",
    setup(builder) {
      builder.onResolve({ filter: /^react(?:\/jsx-runtime)?$/ }, args => ({ path: args.path, namespace: "deployed" }));
      builder.onResolve({ filter: /^\.\//, namespace: "deployed" }, args => ({ path: args.path, external: true }));
      builder.onLoad({ filter: /.*/, namespace: "deployed" }, args => ({ contents: runtime[args.path] }));
      builder.onResolve({ filter: /^exceljs$/ }, () => ({ path: `./operational-xlsx-${version}.js`, external: true }));
      builder.onResolve({ filter: /^jspdf$/ }, () => ({ path: `./operational-pdf-${version}.js`, external: true }));
    },
  }],
});

await fs.writeFile(path.join(directory, `operational-xlsx-${version}.js`),
  `import{e}from${JSON.stringify("./" + excelAsset)};export const Workbook=e.Workbook??e.default.Workbook;\n`);
await fs.writeFile(path.join(directory, `operational-pdf-${version}.js`),
  `export{E as jsPDF}from${JSON.stringify("./" + pdfAsset)};\n`);
