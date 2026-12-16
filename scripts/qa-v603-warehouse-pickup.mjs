import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(process.env.WAREHOUSE_QA_PLAYWRIGHT || 'C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs');
const { chromium } = require('playwright');
const root = path.resolve(process.argv[2]);
const html = readFileSync(path.join(root, 'index.html'), 'utf8');
const main = html.match(/src="(\/assets\/index-V599-UNICO-V\d+\.js\?[^"]+)"/)?.[1];
assert(main);
const version = main.match(/-(V\d+)\.js\?/)[1];
const asset = readdirSync(path.join(root, 'assets')).find(name => name.startsWith('WarehousePdfRequests-') && name.endsWith(`-${version}.js`));
assert(asset);
const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost');
  try {
    const file = path.join(root, url.pathname === '/' ? 'index.html' : url.pathname);
    let body = readFileSync(file);
    if (url.pathname === main.split('?')[0]) {
      const source = body.toString();
      const patched = source.replace(/(\w+)\.createRoot\(document\.getElementById\("root"\)\)/,
        '(globalThis.qaRoot=$1.createRoot(document.getElementById("root")))');
      assert.notEqual(patched, source);
      body = Buffer.from(patched);
    }
    const contentType = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.json') ? 'application/json' : 'text/html';
    response.writeHead(200, { 'content-type': contentType });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  for (const [login, role, deniedDetail] of [
    ['diorly.abreu', 'Warehouse', true],
    ['ana.rodriguez', 'Warehouse', false],
    ['administrador', 'Administrator', false],
  ]) {
    const width = Number(process.env.QA_MOBILE_WIDTH || 0);
    const page = await browser.newPage(width ? {viewport:{width,height:568},isMobile:true,hasTouch:true} : {});
    const errors = [];
    const writes = [];
    let detailReads = 0;
    page.on('pageerror', error => errors.push(error.message));
    const item = { id: 501, title: 'Solicitud QR de prueba', status: 'approved', originalFileName: 'qa.pdf', size: 100, department: 'Tecnología', recipientDepartment: 'Almacén', channel: 'requirements', createdUtc: '2026-11-26T12:00:00Z', warehouseAssigned: [{ quantity: 1, serial: 'QA-001' }] };
    await page.route('**/api/**', route => {
      const requested = new URL(route.request().url());
      if (requested.pathname === '/api/warehouse/fulfillment/withdraw') {
        writes.push(route.request().postDataJSON());
        return route.fulfill({ json: { ok: true, documentId: 501 } });
      }
      if (requested.pathname === '/api/institutional-documents/501') {
        detailReads++;
        return deniedDetail ? route.fulfill({ status: 403, json: {} }) : route.fulfill({ json: item });
      }
      return route.fulfill({ json: requested.pathname === '/api/institutional-documents' ? [item] : {} });
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => globalThis.qaRoot);
    await page.evaluate(async ({ main, asset, login, role }) => {
      const entry = await import(main);
      const { W: WarehousePdfRequests } = await import('/assets/' + asset);
      globalThis.qaRoot.render(entry.j.jsx(WarehousePdfRequests, {
        embedded: true,
        department: 'TECHNOLOGY',
        warehouseAccess: true,
        session: { id: login, email: login + '@example.test', role, supportTeam: role === 'Warehouse' ? 'WAREHOUSE' : null, permissions: {} },
      }));
    }, { main, asset, login, role });
    await page.getByRole('button', { name: 'Retiro de equipo por QR', exact: true }).click({ timeout: 12000 });
    const dialog = page.getByRole('dialog', { name: 'Retiro de equipo por QR' });
    await dialog.waitFor();
    if(width){
      const box=await dialog.boundingBox();
      assert(box && box.x>=0 && box.x+box.width<=width+1 && box.y>=0 && box.y+box.height<=569);
      for(const input of await dialog.locator('input').all()){
        const {font,height}=await input.evaluate(el=>({font:parseFloat(getComputedStyle(el).fontSize),height:el.getBoundingClientRect().height}));
        assert(font>=16&&height>=44);
      }
    }
    assert.equal(detailReads, 0, 'Opening the scanner must not depend on the PDF detail');
    assert.equal(await dialog.locator('input').first().evaluate(input => document.activeElement === input), true);
    await page.keyboard.type('SOL-ALM-TEST-501');
    await page.keyboard.press('Enter');
    const receiver = dialog.getByLabel('Nombre de quien recibe');
    assert.equal(await receiver.evaluate(input => document.activeElement === input), true);
    await receiver.fill('Receptor de prueba');
    await dialog.getByRole('button', { name: 'Confirmar retiro y actualizar formulario' }).click();
    await dialog.waitFor({ state: 'hidden' });
    assert.deepEqual(writes, [{ documentId: 501, sealQr: 'SOL-ALM-TEST-501', receivedBy: 'Receptor de prueba' }]);
    if (deniedDetail) {
      await page.getByText('El retiro fue registrado. Abre el formulario para ver sus sellos actualizados.').waitFor();
      assert.equal(await page.getByRole('button', { name: 'Equipo retirado', exact: true }).isDisabled(), true);
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log(login + ' · apertura, lector y confirmación verificados');
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
