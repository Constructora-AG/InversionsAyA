"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db } from "@/lib/db";
import { texto } from "@/lib/admin/comun";
import { CLAVES_PERMISOS } from "@/lib/admin/permisos-ui";
import type { EstadoAccion } from "@/components/BotonAccion";

export async function guardarRol(id: number | null, _prev: EstadoAccion, form: FormData): Promise<EstadoAccion> {
  const actor = await exigirUsuario("admin");
  const nombre = texto(form, "nombre", 256);
  if (!nombre) return { error: "El nombre del rol es obligatorio" };

  const marcados = new Set(form.getAll("permisos").map(String));
  const datos: Record<string, string> = { nombre };
  for (const clave of CLAVES_PERMISOS) datos[clave] = marcados.has(clave) ? "1" : "0";

  const { data, error } = await db().rpc("guardar_rol", { p_id: id, p_datos: datos, p_actor: actor.usuario });
  if (error) return { error: error.message };

  revalidatePath("/panel/roles");
  if (id === null) redirect(`/panel/roles/${data}?creado=1`);
  revalidatePath(`/panel/roles/${id}`);
  return { ok: true, mensaje: "Rol modificado correctamente" };
}

export async function eliminarRol(id: number, _prev: EstadoAccion, _form: FormData): Promise<EstadoAccion> {
  const actor = await exigirUsuario("admin");
  const { error } = await db().rpc("eliminar_rol", { p_id: id, p_actor: actor.usuario });
  if (error) return { error: error.message };
  revalidatePath("/panel/roles");
  redirect("/panel/roles?eliminado=1");
}
