/* PDFs con la marca de Autos del Sur RC (jsPDF + autoTable cargados desde admin.html) */
import { AGENCIA, fmtN, fmtM, fmtFecha, hoy } from "./admin-data.js";

const RED = [230, 46, 45], BLACK = [10, 10, 10], GRAY = [90, 90, 90];

export async function loadLogo() {
  try {
    const blob = await (await fetch("LOGO.jpg")).blob();
    return await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
  } catch { return null; }
}

function header(doc, logo, titulo) {
  const W = doc.internal.pageSize.getWidth();
  doc.setFillColor(...BLACK); doc.rect(0, 0, W, 34, "F");
  doc.setFillColor(...RED); doc.rect(0, 34, W, 1.6, "F");
  if (logo) doc.addImage(logo, "JPEG", 10, 3, 28, 28);
  doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(16);
  doc.text(AGENCIA.nombre, 42, 15);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(200, 200, 200);
  doc.text(AGENCIA.direccion, 42, 21);
  doc.text("Tel / WhatsApp: " + AGENCIA.telefono + "  ·  " + AGENCIA.email, 42, 26);
  doc.setTextColor(...BLACK); doc.setFont("helvetica", "bold"); doc.setFontSize(20);
  doc.text(titulo, W / 2, 50, { align: "center" });
  doc.setDrawColor(...RED); doc.setLineWidth(0.8); doc.line(W / 2 - 22, 53, W / 2 + 22, 53);
}

function footer(doc) {
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const n = doc.internal.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFillColor(...BLACK); doc.rect(0, H - 12, W, 12, "F");
    doc.setFontSize(8); doc.setTextColor(200, 200, 200); doc.setFont("helvetica", "normal");
    doc.text(AGENCIA.nombre + " · " + AGENCIA.direccion + " · " + AGENCIA.telefono, 10, H - 5);
    doc.text(i + " / " + n, W - 10, H - 5, { align: "right" });
  }
}

export async function pdfStock(vehiculos) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const logo = await loadLogo();
  header(doc, logo, "STOCK DISPONIBLE");
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...GRAY);
  doc.text("Actualizado: " + fmtFecha(hoy()) + "  ·  " + vehiculos.length + " unidades", doc.internal.pageSize.getWidth() / 2, 60, { align: "center" });
  doc.autoTable({
    startY: 65,
    head: [["#", "Unidad", "Año", "Km", "Transmisión", "Combustible", "Precio"]],
    body: vehiculos.map((v, i) => [
      i + 1, v.nombre || "", v.anio || "-", v.km ? fmtN(v.km) + " km" : "-", v.transmision || "-", v.combustible || "-",
      v.precio ? fmtM(v.precio, v.moneda) : "Consultar"
    ]),
    theme: "grid",
    styles: { fontSize: 9, cellPadding: 3, lineColor: [210, 210, 210], lineWidth: 0.2, valign: "middle" },
    headStyles: { fillColor: RED, textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [246, 246, 246] },
    columnStyles: { 0: { cellWidth: 9, halign: "center" }, 1: { fontStyle: "bold" }, 6: { halign: "right", fontStyle: "bold" } },
    margin: { left: 10, right: 10, bottom: 16 }
  });
  footer(doc);
  doc.save("STOCK-DISPONIBLE-Autos-del-Sur.pdf");
}

/* q = {cliente, tel, vehiculo, moneda, precio, entrega, saldoVeh, saldoARS, dolar, modalidades:[{nombre,tna,rows:[{n,cuota,total}]}]} */
export async function pdfCotizacion(q) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const logo = await loadLogo();
  header(doc, logo, "COTIZACIÓN DE FINANCIACIÓN");
  const datos = [
    ["Cliente", q.cliente || "-"], ["Vehículo", q.vehiculo || "-"],
    ["Precio", fmtM(q.precio, q.moneda)], ["Entrega / anticipo", fmtM(q.entrega, q.moneda)],
    ["Saldo a financiar", fmtM(q.saldoVeh, q.moneda)]
  ];
  if (q.moneda === "USD") { datos.push(["Cotización dólar", "$" + fmtN(q.dolar)]); datos.push(["Saldo a financiar en pesos", fmtM(q.saldoARS, "ARS")]); }
  datos.push(["Fecha", fmtFecha(hoy())]);
  doc.autoTable({
    startY: 60, body: datos, theme: "plain",
    styles: { fontSize: 10, cellPadding: 2.2 },
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 55, textColor: GRAY }, 1: { fontStyle: "bold" } },
    margin: { left: 14, right: 14 }
  });
  q.modalidades.forEach(m => {
    const y = doc.lastAutoTable.finalY + 8;
    doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...RED);
    doc.text(m.nombre + " (" + m.tna + "% anual)", 14, y);
    doc.autoTable({
      startY: y + 3,
      head: [["Cuotas", "Valor de cuota", "Total a pagar"]],
      body: m.rows.map(r => [r.n + " cuotas", fmtM(r.cuota, "ARS"), fmtM(r.total, "ARS")]),
      theme: "grid", styles: { fontSize: 10, cellPadding: 3, lineColor: [210, 210, 210], lineWidth: 0.2 },
      headStyles: { fillColor: BLACK, textColor: 255 },
      columnStyles: { 1: { fontStyle: "bold", halign: "right" }, 2: { halign: "right" } },
      alternateRowStyles: { fillColor: [246, 246, 246] },
      margin: { left: 14, right: 14, bottom: 16 }
    });
  });
  const y = doc.lastAutoTable.finalY + 8;
  doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...GRAY);
  const nota = "Cotización orientativa, sujeta a evaluación y aprobación crediticia. Las cuotas en modalidad UVA se ajustan periódicamente por UVA/CER, por lo que el valor indicado es el de la cuota inicial estimada. Valores en pesos.";
  doc.text(doc.splitTextToSize(nota, 182), 14, y);
  footer(doc);
  doc.save("Cotizacion-" + (q.cliente || "cliente").replace(/\s+/g, "-") + ".pdf");
}
