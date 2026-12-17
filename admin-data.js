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
