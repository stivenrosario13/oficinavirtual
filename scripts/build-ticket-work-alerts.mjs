import { createRequire } from "node:module";
import path from "node:path";

const { build } = createRequire(import.meta.resolve("vite"))("esbuild");
const [directory, release] = process.argv.slice(2);
const version = release?.match(/^V\d+/)?.[0];
if (!directory || !version) throw new Error("Expected an output directory and release.");

const runtime = {
  react: `import{a}from "./icons-BP13l6N_-V589-V590-V599-${version}.js";export const{useEffect,useMemo,useRef,useState}=a;`,
  "react/jsx-runtime": `import{j}from "./index-V599-UNICO-${version}.js?v=${release}";export const{jsx,jsxs}=j;`,
};

await build({
  entryPoints: {
    [`TicketWorkAlerts-${version}`]: "src/components/vite/TicketWorkAlerts.tsx",
    [`SupportCaseFacts-${version}`]: "src/components/vite/SupportCaseFacts.tsx",
  },
  outdir: path.resolve(directory),
  bundle: true,
  minify: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  jsx: "automatic",
  define: { "import.meta.env": "{}" },
  tsconfig: "tsconfig.app.json",
  plugins: [{
    name: "deployed-react",
    setup(builder) {
      builder.onResolve({ filter: /^react(?:\/jsx-runtime)?$/ }, args => ({ path: args.path, namespace: "deployed" }));
      builder.onResolve({ filter: /^\.\//, namespace: "deployed" }, args => ({ path: args.path, external: true }));
      builder.onLoad({ filter: /.*/, namespace: "deployed" }, args => ({ contents: runtime[args.path] }));
    },
  }],
});
