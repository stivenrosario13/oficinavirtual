import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';

describe('lector QR para retiro de Almacén',()=>{
  const source=readFileSync('src/components/vite/WarehouseRequestPickupButton.tsx','utf8');

  it('recibe el QR antes del nombre y avanza con Enter',()=>{
    const qr=source.indexOf('Escanear QR del formulario o del sello AUTORIZADO');
    const receiver=source.indexOf('Nombre de quien recibe');
    expect(qr).toBeGreaterThan(0);
    expect(qr).toBeLessThan(receiver);
    expect(source.slice(qr,receiver)).toContain('autoFocus');
    expect(source.slice(qr,receiver)).toContain('maxLength={2048}');
    expect(source.slice(qr,receiver)).toContain('receiver.current?.focus()');
  });

  it('mantiene bloqueado el retiro hasta tener QR y receptor',()=>{
    expect(source).toContain("disabled={busy||name.trim().length<3||!qr.trim()}");
    expect(source).toContain("body:JSON.stringify({documentId:item.id,sealQr:qr,receivedBy:name.trim()})");
  });
});
