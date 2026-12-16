const fs = require("node:fs");
const source = fs.readFileSync(0, "utf8");
const button = 'u.jsx("span",{className:"mobile-settings-symbol","aria-hidden":"true",children:"⋯"}),u.jsx("span",{children:"Más"})';
if (source.split(button).length !== 2) throw new Error("Unexpected mobile sections button.");
const squares = [
  [3, 3], [14, 3], [3, 14], [14, 14],
].map(([x, y]) => `u.jsx("rect",{x:${x},y:${y},width:7,height:7,rx:1})`).join(",");
const icon = `u.jsxs("svg",{viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:2,"aria-hidden":"true",children:[${squares}]})`;
process.stdout.write(source.replace(button, icon + ',u.jsx("span",{children:"Secciones"})'));
