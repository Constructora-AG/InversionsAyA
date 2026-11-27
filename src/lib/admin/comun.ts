/** Utilidades compartidas por los módulos de administración. */

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const texto = (form: FormData, campo: string, max = 255) =>
  String(form.get(campo) ?? "").replace(/<[^>]*>/g, "").trim().slice(0, max);

/** Usuario: letras, números, punto, guion y guion bajo (3–50). */
export const USUARIO_RE = /^[A-Za-z0-9._-]{3,50}$/;

/** Fecha-hora UTC guardada sin zona → texto en hora de Colombia. */
export function fechaHoraBogota(ts: string | null | undefined): string {
  if (!ts) return "—";
  const d = new Date(ts.replace(" ", "T") + (ts.endsWith("Z") ? "" : "Z"));
  if (Number.isNaN(d.getTime())) return ts;
  return new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" }).format(d);
}

/** Origen público de la petición (para enlaces en correos). */
export function origenPeticion(h: Headers): string {
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** ¿La cuenta sigue bloqueada? (bloqueado_hasta en UTC sin zona). */
export function estaBloqueado(bloqueadoHasta: string | null | undefined): boolean {
  if (!bloqueadoHasta) return false;
  return new Date(bloqueadoHasta.replace(" ", "T") + (bloqueadoHasta.endsWith("Z") ? "" : "Z")).getTime() > Date.now();
}
