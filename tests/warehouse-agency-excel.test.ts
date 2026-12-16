import { Workbook } from "exceljs";
import { expect, it } from "vitest";
import { parseWarehouseAgencyWorkbook } from "../src/lib/warehouse-agency-excel";

it("imports five visible agencies from a saved workbook with 38 agency rows", async () => {
  const workbook = new Workbook();
  const agencySheet = workbook.addWorksheet("Agencias");
  const articleSheet = workbook.addWorksheet("Artículos");
  agencySheet.getCell("B7").value = "Código de agencia";
  articleSheet.getCell("B7").value = "Código de artículo";
  articleSheet.getCell("B8").value = "P1";
  articleSheet.getCell("D8").value = 1;

  const agencies = Array.from({ length: 38 }, (_, index) => ({
    id: `id-${index}`, codigo: `QA-${index}`, terminal: `Terminal ${index}`, grupo: "QA",
  }));
  const visible = new Set([0, 3, 12, 26, 37]);
  for (const [index, agency] of agencies.entries()) {
    const row = agencySheet.getRow(index + 8);
    row.getCell(2).value = agency.codigo;
    row.hidden = !visible.has(index);
  }
  const formattedBlank = agencySheet.getRow(46);
  formattedBlank.getCell(3).value = "Agencia nueva (Tecnología)";
  formattedBlank.hidden = true;

  const data = await workbook.xlsx.writeBuffer();
  const result = await parseWarehouseAgencyWorkbook(data, agencies, [{ productId: "P1", name: "Router" }]);

  expect(result.errors).toEqual([]);
  expect(result.agencies.map(({ agency }) => agency.codigo)).toEqual(
    [...visible].map(index => agencies[index].codigo),
  );
  expect(result.hiddenAgencyRows).toBe(33);
  expect(result.agencies.map(({ rowNumber }) => rowNumber)).toEqual([8, 11, 20, 34, 45]);

  for (const [index] of agencies.entries()) {
    const row = agencySheet.getRow(index + 8);
    row.hidden = false;
    if (!visible.has(index)) row.getCell(2).value = null;
    row.getCell(3).value = "Agencia nueva (Tecnología)";
  }

  const sparse = await parseWarehouseAgencyWorkbook(await workbook.xlsx.writeBuffer(), agencies, [{ productId: "P1", name: "Router" }]);
  expect(sparse.errors).toEqual([]);
  expect(sparse.agencies.map(({ rowNumber }) => rowNumber)).toEqual([8, 11, 20, 34, 45]);
  expect(sparse.hiddenAgencyRows).toBe(0);
});
