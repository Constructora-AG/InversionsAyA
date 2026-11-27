import "server-only";

/** Estado estándar de los formularios de maestros (useActionState). */
export interface EstadoForm {
  ok?: boolean;
  error?: string;
  mensaje?: string;
}

/** Texto limpio de un campo (sin etiquetas HTML, recortado y con longitud máxima). */
export function texto(form: FormData, nombre: string, max = 500): string {
  return String(form.get(nombre) ?? "")
    .replace(/<[^>]*>/g, "")
    .trim()
    .slice(0, max);
}

/** Número en formato colombiano ("1.234.567,5") o simple ("1234567.5"). NaN si está vacío o es inválido. */
export function numero(form: FormData, nombre: string): number {
  const t = String(form.get(nombre) ?? "").replace(/\s|\$|%/g, "");
  if (!t) return NaN;
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/\.(?=\d{3}(\D|$))/g, ""));
}

/** Entero (o NaN). */
export function entero(form: FormData, nombre: string): number {
  const n = numero(form, nombre);
  return Number.isInteger(n) ? n : NaN;
}

/** Fecha YYYY-MM-DD o null si está vacía. Lanza si el formato no es válido. */
export function fechaOpcional(form: FormData, nombre: string): string | null {
  const v = String(form.get(nombre) ?? "").trim();
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error("La fecha no es válida.");
  return v;
}

/** 0/1 desde un select o checkbox. */
export function bandera(form: FormData, nombre: string): 0 | 1 {
  const v = String(form.get(nombre) ?? "");
  return v === "1" || v === "on" || v === "true" ? 1 : 0;
}

export const correoValido = (s: string) => !s || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s);

/** Mensaje de un error de Postgres (las funciones lanzan mensajes ya legibles). */
export const mensajeError = (e: { message: string } | null | undefined) => e?.message ?? "Ocurrió un error inesperado.";

/** Tipos de documento de terceros y pagadurías (vistas/pagadurias.php, terceros_*.php). */
export const TIPOS_DOCUMENTO: Record<string, string> = {
  NIT: "NIT",
  CC: "Cédula",
  TI: "Tarjeta de identidad",
  CE: "Cédula de extranjería",
};
