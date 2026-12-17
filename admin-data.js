/* Constantes y utilidades del CRM - Autos del Sur RC */

export const AGENCIA = {
  nombre: "AUTOS DEL SUR RC",
  direccion: "Guido Spano 291 · Glew, 1856",
  direccionLarga: "Guido Spano 291, Glew, Buenos Aires (1856)",
  telefono: "+54 11 6816-1816",
  wa: "5491168161816",
  email: "catrielbenjamin@gmail.com",
  web: "Instagram @autosdelsurrc"
};

/* Documentación del vehículo. file:true => permite adjuntar PDF/PNG/JPG */
export const DOCS = [
  { k: "titulo",         l: "Título",              file: true },
  { k: "cedula",         l: "Cédula verde" },
  { k: "form08",         l: "Formulario 08" },
  { k: "informeDominio", l: "Informe de dominio",  file: true },
  { k: "informeMulta",   l: "Informe de multa",    file: true },
  { k: "verificacion",   l: "Verificación policial" },
  { k: "duplicado",      l: "Duplicado" },
  { k: "manuales",       l: "Manuales" },
  { k: "llaves",         l: "Llaves (2 juegos)" }
];

export const ESTADOS = ["Disponible", "Reservado", "Vendido"];
export const TIPOS = ["Auto", "Utilitario", "Camioneta", "Moto", "Cuatriciclo"];
export const TRANS = ["Manual", "Automática"];
export const COMB = ["Nafta", "Diésel", "GNC", "Nafta/GNC", "Híbrido", "Eléctrico"];
export const CUOTAS = [12, 18, 24, 36, 42];

/* Firestore limita cada documento a 1 MiB. Un archivo en base64 pesa ~33% más,
   por eso el tope real de archivo es ~700 KB (< 1 MB). */
export const MAX_FILE = 700 * 1024;

export const fmtN = n => Number(n || 0).toLocaleString("es-AR");
export const fmtM = (n, m) => (m === "USD" ? "U$S " : "$") + fmtN(Math.round(n || 0));
export const toNum = s => Number(String(s ?? "").replace(/\./g, "").replace(",", ".").replace(/[^\d.-]/g, "")) || 0;
export const hoy = () => new Date().toISOString().slice(0, 10);
export const fmtFecha = s => (s ? String(s).split("-").reverse().join("/") : "");

/* Cuota francesa mensual. tnaPct = tasa nominal anual en %. */
export function cuota(saldo, tnaPct, n) {
  const i = tnaPct / 100 / 12;
  return i ? (saldo * i) / (1 - Math.pow(1 + i, -n)) : saldo / n;
}

/* Cotizador progresivo respecto a 12 cuotas (factor = n / 12) */
export function cotizarProgresivo(montoBase, pctBase, n, pctOverride = null) {
  const pctTotal = pctOverride != null ? Number(pctOverride) : Number(pctBase || 0) * (n / 12);
  const totalFinanciado = Number(montoBase || 0) * (1 + pctTotal / 100);
  const valorCuota = n > 0 ? totalFinanciado / n : 0;
  return { n, pctTotal, totalFinanciado, valorCuota };
}

/* Comprime una imagen JPG/PNG/WEBP en el navegador antes de guardarla en Firestore */
export function compressImage(file, maxDim = 1200, maxBytes = 420 * 1024) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width: w, height: h } = img;
      if (w > maxDim || h > maxDim) {
        if (w >= h) { h = Math.round((h * maxDim) / w); w = maxDim; }
        else { w = Math.round((w * maxDim) / h); h = maxDim; }
      }
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      let q = 0.82, scale = 1, data = "";
      for (let step = 0; step < 6; step++) {
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        ctx.fillStyle = "#0A0A0A";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        data = canvas.toDataURL("image/jpeg", q);
        const approxBytes = Math.round((data.length * 3) / 4);
        if (approxBytes <= maxBytes) break;
        if (q > 0.55) q -= 0.12;
        else scale *= 0.82;
      }
      const finalBytes = Math.round((data.length * 3) / 4);
      if (finalBytes > MAX_FILE) return reject(new Error("La imagen sigue superando el límite permitido tras comprimir."));
      resolve({ name: file.name.replace(/\.[^.]+$/, "") + ".jpg", type: "image/jpeg", size: finalBytes, data });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("No se pudo leer la imagen.")); };
    img.src = url;
  });
}

/* Número de WhatsApp argentino (formato internacional 549...) */
export function waNum(tel) {
  let d = String(tel || "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("54")) return d;
  d = d.replace(/^0+/, "").replace(/^(\d{2,4})15/, "$1");
  return "549" + d;
}

/* Convierte entre ARS y USD con la cotización configurada */
export const conv = (monto, de, a, dolar) => (de === a ? monto : de === "USD" ? monto * dolar : monto / dolar);
