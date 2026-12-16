const fs = require("node:fs");
let source = fs.readFileSync(0, "utf8");

function replaceOnce(before, after) {
  if (source.split(before).length !== 2) throw new Error("Unexpected ticket workspace marker: " + before);
  source = source.replace(before, after);
}

const ticket = 'e.jsxs("div",{className:"ticket-card-head"';
replaceOnce(ticket,
  'a&&e.jsx(__SupportCaseFacts,{type:s.ticketType,department:W[s.assignedDepartment]||s.assignedDepartment,category:La.find(x=>x[0]===s.category)?.[1]||$t[s.category]||s.category,creator:s.createdByName,assignee:s.assignedTechnicianName||he.find(x=>x.id===s.assignedTechnicianId)?.name,assigned:!!s.assignedTechnicianId}),' + ticket);
const finding = 'e.jsx("strong",{children:s.title}),e.jsxs("span",{children:[s.codigo," · ",s.terminal]}),e.jsx("small",{children:s.grupo}),e.jsxs("small",{children:["Auditoría realizada por:"';
replaceOnce(finding, finding.replace('e.jsx("strong",{children:s.title}),',
  'e.jsx("strong",{children:s.title}),e.jsx(__SupportCaseFacts,{type:"FINDING",department:W[s.department]||s.department,category:s.title,creator:s.supervisorName,assignee:s.assignedTechnicianName||he.find(x=>x.id===s.assignedTechnicianId)?.name,assigned:!!s.assignedTechnicianId}),'));
replaceOnce('children:"CENTRO OPERATIVO"}),e.jsx("strong",{children:"Tickets"})',
  'children:"CENTRO OPERATIVO"}),e.jsx("strong",{children:"Tickets vía supervisores"})');
replaceOnce('"Tickets de soporte"', '"Tickets vía supervisores"');

process.stdout.write('import __SupportCaseFacts from "./SupportCaseFacts-V629.js";' + source);
