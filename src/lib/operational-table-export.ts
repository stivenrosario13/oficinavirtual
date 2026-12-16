type OperationalTable = {
  title: string;
  subtitle: string;
  filename: string;
  worksheet?: string;
  headings: string[];
  rows: (string | number)[][];
  widths: number[];
};

export async function exportOperationalTable(table: OperationalTable, format: "xlsx" | "pdf") {
  if (format === "xlsx") {
    const { Workbook } = await import("exceljs");
    const workbook = new Workbook();
    workbook.creator = "Grupo Tejeda";
    const sheet = workbook.addWorksheet(table.worksheet ?? "Auditoría operativa", {
      views: [{ state: "frozen", ySplit: 4, showGridLines: false }],
      pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "4:4" },
    });
    sheet.columns = table.widths.map(width => ({ width }));
    sheet.mergeCells(1, 1, 1, table.headings.length);
    sheet.mergeCells(2, 1, 2, table.headings.length);
    sheet.getCell("A1").value = table.title;
    sheet.getCell("A1").font = { name: "Aptos", bold: true, size: 18, color: { argb: "FF16425C" } };
    sheet.getRow(1).height = 30;
    sheet.getCell("A2").value = table.subtitle;
    sheet.getRow(4).values = table.headings;
    sheet.getRow(4).height = 33;
    sheet.getRow(4).eachCell(cell => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0E4E69" } };
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.alignment = { vertical: "middle", wrapText: true };
    });
    sheet.addRows(table.rows);
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber <= 4) return;
      row.height = Math.min(409, Math.max(19, ...table.widths.map((width, i) =>
        Math.ceil(String(row.getCell(i + 1).value ?? "").length / Math.max(8, width - 3)) * 15 + 4)));
      row.eachCell(cell => {
        cell.alignment = { vertical: "top", wrapText: true };
        if (rowNumber % 2 === 0) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0F6FA" } };
      });
    });
    sheet.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: table.headings.length } };
    sheet.pageSetup.printArea = `A1:${sheet.getColumn(table.headings.length).letter}${Math.max(4, sheet.rowCount)}`;
    const bytes = new Uint8Array(await workbook.xlsx.writeBuffer());
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = table.filename + ".xlsx";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    return;
  }

  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
  const margin = 10;
  const width = 277;
  const maxY = 195;
  const sum = table.widths.reduce((total, next) => total + next, 0);
  const widths = table.widths.map(value => width * value / sum);
  let y = 0;
  const header = () => {
    pdf.setTextColor(21, 55, 77);
    pdf.setFont("helvetica", "bold").setFontSize(15);
    pdf.text(table.title, margin, 13);
    pdf.setFont("helvetica", "normal").setFontSize(8);
    pdf.text(pdf.splitTextToSize(table.subtitle, width), margin, 20);
    y = 28;
    pdf.setFont("helvetica", "bold").setFontSize(7);
    pdf.setFillColor(14, 78, 105).rect(margin, y, width, 11, "F");
    pdf.setTextColor(255, 255, 255);
    let x = margin;
    table.headings.forEach((label, i) => {
      pdf.text(pdf.splitTextToSize(label, widths[i] - 4), x + 2, y + 4);
      x += widths[i];
    });
    y += 11;
    pdf.setFont("helvetica", "normal").setFontSize(7).setTextColor(23, 48, 65);
  };
  header();
  if (!table.rows.length) pdf.text("No hay registros con estos filtros.", margin, y + 6);
  table.rows.forEach((row, index) => {
    const cells = row.map((cell, i) => pdf.splitTextToSize(String(cell ?? "—"), widths[i] - 4) as string[]);
    while (cells.some(lines => lines.length)) {
      const remaining = Math.max(...cells.map(lines => lines.length));
      const capacity = Math.floor((maxY - y - 3) / 3.4);
      if (capacity < 1 || (remaining > capacity && remaining <= 45 && y > 39)) {
        pdf.addPage();
        header();
        continue;
      }
      const count = Math.min(remaining, capacity);
      const rowHeight = Math.max(7, count * 3.4 + 3);
      if (index % 2 === 0) pdf.setFillColor(240, 246, 250).rect(margin, y, width, rowHeight, "F");
      let x = margin;
      cells.forEach((lines, i) => {
        const visible = lines.splice(0, count);
        if (visible.length) pdf.text(visible, x + 2, y + 4, { lineHeightFactor: 1.35 });
        x += widths[i];
      });
      y += rowHeight;
    }
  });
  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page).setFont("helvetica", "normal").setFontSize(8).setTextColor(57, 86, 103);
    pdf.text(`Oficina Virtual · Página ${page} de ${pages}`, 287, 205, { align: "right" });
  }
  pdf.save(table.filename + ".pdf");
}
