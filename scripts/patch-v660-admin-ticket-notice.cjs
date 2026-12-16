const fs = require('node:fs');

const bundle = fs.readFileSync(0, 'utf8');
const notice = 'u.jsx(D.Suspense,{fallback:null,children:u.jsx(__TicketWorkAlerts,{session:r,fetcher:mt,onOpen:jt,paused:Fl})}),';
if (bundle.split(notice).length !== 2) {
 throw new Error('The floating ticket notice was not found at the expected entry point.');
}
process.stdout.write(bundle.replace(notice, () => 'r.role!=="Administrator"&&'+notice));
