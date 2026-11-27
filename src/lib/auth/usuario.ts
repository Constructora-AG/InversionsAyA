import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { db, ok } from "@/lib/db";
import { leerSesion } from "./session";
import { PERMISOS, USUARIO_ADMINISTRADOR, USUARIO_SUPERADMIN, type Permiso } from "./permisos";

export interface UsuarioActual {
  usuario: string;
  nombre: string;
  email: string;
  /** usuario "admin" o algún rol con la bandera administrador. */
  esAdmin: boolean;
  esSuperadmin: boolean;
  permisos: Set<Permiso>;
  puede: (p: Permiso) => boolean;
}

/**
 * Usuario de la sesión con sus permisos (unión de todos sus roles),
 * como RolesModelo::obtenerPermiso(). Se memoriza por petición.
 */
export const usuarioActual = cache(async (): Promise<UsuarioActual | null> => {
  const sesion = await leerSesion();
  if (!sesion) return null;

  const u = ok(
    await db().from("usuarios").select("usuario, nombre, email, activo").eq("usuario", sesion.usuario).maybeSingle(),
  );
  if (!u || u.activo !== 1) return null;

  const filas = ok(
    await db().from("usuarios_roles").select("roles(*)").eq("usuario", u.usuario),
  ) as unknown as { roles: Record<string, number> | null }[];

  const esSuperadmin = u.usuario === USUARIO_SUPERADMIN;
  const esAdminUsuario = u.usuario === USUARIO_ADMINISTRADOR || esSuperadmin;
  const roles = filas.map((f) => f.roles).filter((r): r is Record<string, number> => !!r);
  const esAdmin = esAdminUsuario || roles.some((r) => Number(r.administrador) === 1);

  const permisos = new Set<Permiso>(
    esAdminUsuario ? PERMISOS : PERMISOS.filter((p) => roles.some((r) => Number(r[p]) === 1)),
  );

  return {
    usuario: u.usuario,
    nombre: u.nombre,
    email: u.email,
    esAdmin,
    esSuperadmin,
    permisos,
    puede: (p) => permisos.has(p),
  };
});

/** Exige sesión (y opcionalmente un permiso) en páginas y acciones del servidor. */
export async function exigirUsuario(permiso?: Permiso | "admin" | "superadmin"): Promise<UsuarioActual> {
  const u = await usuarioActual();
  if (!u) redirect("/login");
  if (permiso === "superadmin" && !u.esSuperadmin) redirect("/panel?denegado=1");
  if (permiso === "admin" && !u.esAdmin) redirect("/panel?denegado=1");
  if (permiso && permiso !== "admin" && permiso !== "superadmin" && !u.puede(permiso)) redirect("/panel?denegado=1");
  return u;
}
