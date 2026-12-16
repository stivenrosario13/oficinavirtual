const fs = require('node:fs');
const ts = require('typescript');
const before = fs.readFileSync(0, 'utf8');
const badge = ',!!(bt.get(sn).tickets+bt.get(sn).findings)&&e.jsxs("button",{onClick:()=>Bo(sn),children:[sn,": ",bt.get(sn).tickets," tickets · ",bt.get(sn).findings," hallazgos"]})';
if (before.split(badge).length !== 2) throw new Error('Expected one unassigned-region badge');
const source = before.replace(badge, '');
const errors = ts.createSourceFile('TicketCenter.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS).parseDiagnostics;
if (errors.length) throw new Error(errors.map(error => error.messageText).join('\n'));
process.stdout.write(source);
