import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {existsSync,readFileSync} from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const require=createRequire('C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const {chromium}=require('playwright');
const root=path.resolve(process.argv[2]||'api/wwwroot');
const html=readFileSync(path.join(root,'index.html'),'utf8');
const mainPath=html.match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1];
const workspaceFile=path.basename(readFileSync(path.join(root,mainPath.slice(1)),'utf8').match(/\.\/UsersPermissionsWorkspace-([^"']+\.js)/)?.[0]||'');
assert(mainPath&&workspaceFile,'No se encontraron los módulos compilados.');

const server=createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 const file=path.join(root,pathname==='/'?'index.html':pathname.slice(1));
 if(!existsSync(file)){res.writeHead(404);res.end();return;}
 let data=readFileSync(file);
 if(pathname===mainPath)data=Buffer.from(data.toString().replace(/(\w+)\.createRoot\(document\.getElementById\("root"\)\)/,'(globalThis.qaRoot=$1.createRoot(document.getElementById("root")))'));
 res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
 res.end(data);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true,channel:'msedge'});
try{
 const page=await browser.newPage();
 await page.route('**/api/**',route=>{
  const pathname=new URL(route.request().url()).pathname;
  const json=pathname.endsWith('/groups-catalog')?{groups:['Grupo QA']}:
   pathname.endsWith('/access-profiles')?{profiles:[]}:{users:[]};
  return route.fulfill({json});
 });
 await page.goto(`http://127.0.0.1:${server.address().port}/?_release=V581-GRUPOS-TODOS-USUARIOS-COMPILACION-LIMPIA-20261124`);
 await page.waitForFunction(()=>globalThis.qaRoot);
 await page.evaluate(async({mainPath,workspaceFile})=>{
  const main=await import(mainPath);
  const workspace=await import(`/assets/${workspaceFile}`);
  globalThis.qaRoot.render(main.j.jsx(workspace.U,{session:{id:'qa',permissions:{canManageUsers:true}}}));
 },{mainPath,workspaceFile});
 await page.getByRole('button',{name:'Nuevo usuario',exact:true}).click();
 await page.getByRole('button',{name:'Grupos asignados (0)',exact:true}).click();
 await page.getByText('Grupo QA',{exact:true}).click();
 await page.getByRole('button',{name:'Grupos asignados (1)',exact:true}).waitFor();
 console.log(JSON.stringify({release:'V581',groupsTab:true,groupSelection:true,workspaceFile}));
}finally{
 await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
