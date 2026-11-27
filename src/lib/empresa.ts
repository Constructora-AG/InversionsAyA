import "server-only";
import { cache } from "react";
import { db, ok } from "@/lib/db";

export interface Empresa {
  nombre: string;
  nit: string;
  direccion: string;
  telefono: string;
  email: string;
  pagina_web: string;
}

/** Datos de la empresa para encabezados de PDF y correos. Nunca incluye la clave SMTP. */
export const obtenerEmpresa = cache(async (): Promise<Empresa> => {
  const c = ok(
    await db().from("configuracion").select("nombre, nit, direccion, telefono, email, pagina_web").limit(1).maybeSingle(),
  ) as Empresa | null;
  return (
    c ?? { nombre: "INVERSIONES Y SOLUCIONES A&A SAS", nit: "901152322", direccion: "", telefono: "", email: "", pagina_web: "" }
  );
});

/** Registra una acción en la bitácora (tabla log), como RolesModelo::guardarLog(). */
export async function guardarLog(usuario: string, modulo: string, accion: string, extra: string | number = "") {
  await db().rpc("guardar_log", { p_usuario: usuario, p_modulo: modulo, p_accion: accion, p_extra: String(extra) });
}
