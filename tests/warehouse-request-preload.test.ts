import {beforeEach,describe,expect,it,vi} from 'vitest';

describe('precarga profesional de solicitudes de Almacén',()=>{
  beforeEach(()=>vi.resetModules());

  it('precarga la bandeja completa para rol o equipo de Almacén y comparte la petición',async()=>{
    const cache=await import('../src/lib/request-board-cache');
    const response={ok:true,json:async()=>[{id:1}]} as Response;
    const fetcher=vi.fn(async()=>response) as unknown as typeof fetch;
    cache.prepareRequestBoards({id:'diorly',role:'Warehouse',supportTeam:'WAREHOUSE'},fetcher);
    const rows=await cache.loadBoard<{id:number}>('diorly',cache.warehouseBoardUrl+'all',()=>cache.readBoard(cache.warehouseBoardUrl+'all',fetcher),true);
    expect(rows).toEqual([{id:1}]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('precarga también a una operadora de Almacén sin permisos de autorización',async()=>{
    const cache=await import('../src/lib/request-board-cache');
    const fetcher=vi.fn(async()=>({ok:true,json:async()=>[]} as Response)) as unknown as typeof fetch;
    cache.prepareRequestBoards({id:'ana',role:'Warehouse',supportTeam:'WAREHOUSE'},fetcher);
    await cache.loadBoard('ana',cache.warehouseBoardUrl+'all',()=>cache.readBoard(cache.warehouseBoardUrl+'all',fetcher),true);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('usa la lista completa en las carpetas de Almacén y filtra el departamento en memoria',async()=>{
    const source=(await import('node:fs')).readFileSync('src/components/vite/WarehousePdfRequests.tsx','utf8');
    expect(source).toContain("!warehouse && departmentName && !vittini");
    expect(source).toContain('item.department === selectedDepartment');
  });
});
