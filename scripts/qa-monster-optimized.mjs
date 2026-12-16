import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const result = JSON.parse(fs.readFileSync(process.env.QA_PACKAGE_RESULT||'outputs/v559-package-result.json', 'utf8').replace(/^\uFEFF/, ''));
const stage = path.resolve(process.argv[2] || result.Stage);
const reference=process.env.QA_FRONTEND_REFERENCE||'release-reference/v558';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
for (const suffix of ['V536', 'V554']) {
  const runtime = fs.mkdtempSync(path.resolve('outputs/v559-smoke-'));
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !/^(STORAGE|LICENSE|VAPID|CONNECTIONSTRINGS|MSSQL|DATA_PROTECTION|ASPNETCORE)/i.test(key)));
  Object.assign(env, {
    ConnectionStrings__DefaultConnection: 'Server=127.0.0.1,1;Database=V559_Smoke_NoData;User Id=qa;Password=qa-local-only;Connect Timeout=1;TrustServerCertificate=True',
    LICENSE_ENFORCEMENT_ENABLED: 'false',
    ASPNETCORE_ENVIRONMENT: 'Production',
  });
  const child = spawn(path.join(stage, `RegistroAgencias.SqlServer.${suffix}.exe`),
    ['--urls', 'http://127.0.0.1:0', '--contentRoot', runtime, '--webroot', path.join(stage, 'wwwroot')],
    {cwd: runtime, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']});
  let output = '';
  child.stdout.on('data', bytes => { output = (output+bytes.toString()).slice(-200000); });
  child.stderr.on('data', () => {});
  try {
    let address;
    for (let i=0; i<150; i++) {
      address = output.match(/Now listening on:\s*(http:\/\/127\.0\.0\.1:\d+)/)?.[1];
      if (address) break;
      if (child.exitCode !== null) throw Error(`${suffix}: startup failed (${child.exitCode})`);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(address, `${suffix}: startup timeout`);
    const response = await fetch(`${address}/api/version`,{signal:AbortSignal.timeout(15000)});
    assert.equal(response.status, 200);
    const version = await response.json();
    assert.equal(version.release, result.BackendRelease);
    assert.equal(version.assembly, `RegistroAgencias.SqlServer.${suffix}`);
    assert.equal(version.backendOptimizations, 'preferred-working-sql-route-targeted-user-lookup-once-only-catalog-v559');
    for (const [asset, mime] of [['index-ORIGINAL-V558.js', 'javascript'], ['index-Quqp-uX8.css', 'css']]) {
      const assetResponse = await fetch(`${address}/assets/${asset}?v=qa-v559`,{signal:AbortSignal.timeout(15000)});
      assert.equal(assetResponse.status, 200);
      assert.ok(assetResponse.headers.get('content-type')?.includes(mime));
      const original = fs.readFileSync(path.join(reference,'wwwroot/assets', asset));
      assert.equal(hash(Buffer.from(await assetResponse.arrayBuffer())),hash(original));
    }
    console.log(JSON.stringify({assembly: version.assembly, release: version.release, startup: 'passed', staticMimeAndBytes: 'passed'}));
  } finally {
    if (child.exitCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
  }
}
