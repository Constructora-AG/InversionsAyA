/** Formatos y catálogos compartidos (servidor y cliente). */

const fmtCop = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
const fmtNum = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });

export const cop = (v: number | string | null | undefined) => fmtCop.format(Number(v ?? 0));
export const num = (v: number | string | null | undefined) => fmtNum.format(Number(v ?? 0));
export const pct = (v: number | string | null | undefined, dec = 2) =>
  `${Number(v ?? 0).toLocaleString("es-CO", { minimumFractionDigits: dec, maximumFractionDigits: dec })} %`;

/** "2026-03-05" → "05 mar 2026" sin desfase de zona horaria. */
export function fecha(v: string | null | undefined): string {
  if (!v) return "—";
  const [a, m, d] = v.slice(0, 10).split("-").map(Number);
  if (!a) return "—";
  const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${String(d).padStart(2, "0")} ${meses[m - 1]} ${a}`;
}

/** Fecha de hoy en Colombia (YYYY-MM-DD). */
export function hoyBogota(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
}

export type Tono = "verde" | "ocre" | "terracota" | "tinta" | "gris";

export const ESTADOS_CREDITO: Record<number, { nombre: string; tono: Tono }> = {
  0: { nombre: "Pendiente", tono: "ocre" },
  1: { nombre: "Documentos recibidos", tono: "ocre" },
  2: { nombre: "Desembolsado", tono: "verde" },
  3: { nombre: "Cobro cartera", tono: "terracota" },
  4: { nombre: "Cobro jurídico", tono: "terracota" },
  5: { nombre: "Terminado", tono: "tinta" },
  6: { nombre: "Anulado", tono: "gris" },
  /** Residuo de $40.000 o menos dado por pagado (ver src/lib/creditos/saldado.ts). */
  7: { nombre: "Saldado", tono: "tinta" },
};

export const ESTADOS_SOLICITUD: Record<number, { nombre: string; tono: Tono }> = {
  0: { nombre: "Pendiente", tono: "ocre" },
  1: { nombre: "Aprobada", tono: "verde" },
  2: { nombre: "Rechazada", tono: "terracota" },
  3: { nombre: "En proceso", tono: "ocre" },
  4: { nombre: "Anulada", tono: "gris" },
};

export const PERIODICIDAD: Record<number, string> = { 0: "Quincenal", 1: "Mensual" };

export const COBRO_SEGURO: Record<number, string> = {
  0: "En la cuota (por millón)",
  1: "Variable, dentro del pagaré",
  2: "Fijo, sumado al pagaré",
};

/** Igual que vistas/solicitudes.php: 0 no aplica · 1 ahorros · 2 corriente. */
export const TIPOS_CUENTA: Record<number, string> = { 0: "No aplica", 1: "Ahorros", 2: "Corriente" };
