const fs = require('node:fs');

const bundle = fs.readFileSync(0, 'utf8');
const duplicatePanel = 'e.jsx(ExecutiveFindingsPanel,{report:i,periodText:x,downloading:p,downloadSection:z,label:A}),';
if (bundle.split(duplicatePanel).length !== 2) {
 throw new Error('The secondary findings panel did not match the expected release.');
}
const start = bundle.indexOf('const ExecutiveFindingsPanel=(()=>{');
const end = bundle.indexOf('function Fe(', start);
if (start < 0 || end < 0) throw new Error('The secondary findings component was not found.');
process.stdout.write((bundle.slice(0, start) + bundle.slice(end)).replace(duplicatePanel, ''));
