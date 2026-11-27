/** Aritmética de fechas "YYYY-MM-DD" sin zona horaria (cálculos en UTC puro). */

const aUtc = (f: string) => Date.UTC(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8, 10));
const aTexto = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const esFecha = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Días de `desde` a `hasta` (positivo si hasta es posterior). */
export const diasEntre = (desde: string, hasta: string) => Math.round((aUtc(hasta) - aUtc(desde)) / 86_400_000);

export const sumarDias = (f: string, n: number) => aTexto(aUtc(f) + n * 86_400_000);

/** Último día del mes de la fecha dada. */
export function finDeMes(f: string): string {
  return aTexto(Date.UTC(+f.slice(0, 4), +f.slice(5, 7), 0));
}

export const inicioDeMes = (f: string) => f.slice(0, 8) + "01";

/** Suma meses a un primer día de mes ("2026-11-01" + 2 → "2027-01-01"). */
export function sumarMeses(primerDia: string, n: number): string {
  return aTexto(Date.UTC(+primerDia.slice(0, 4), +primerDia.slice(5, 7) - 1 + n, 1));
}

/** Suma meses calendario a cualquier fecha, recortando al fin de mes (como strtotime '+N months' aproximado). */
export function sumarMesesFecha(f: string, n: number): string {
  const a = +f.slice(0, 4), m = +f.slice(5, 7) - 1 + n, d = +f.slice(8, 10);
  const ultimo = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
  return aTexto(Date.UTC(a, m, Math.min(d, ultimo)));
}

export const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
export const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** "2026-11" → "Nov 26" (etiqueta de mes del original). */
export const etiquetaMes = (ym: string) => `${MESES_CORTOS[+ym.slice(5, 7) - 1]} ${ym.slice(2, 4)}`;

/** "2026-11-05" → "05/11/2026" */
export const dmy = (f: string | null | undefined) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : "-");

/** round() de PHP: medio hacia afuera de cero. */
export function redondear(x: number, dec = 2): number {
  const f = 10 ** dec;
  return (Math.sign(x) * Math.round(Math.abs(x) * f + Number.EPSILON)) / f;
}
