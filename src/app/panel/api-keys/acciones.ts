"use server";

import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db } from "@/lib/db";
import { guardarLog } from "@/lib/empresa";
import { texto } from "@/lib/admin/comun";
import { normalizarScopes } from "@/lib/admin/recursos-api";
import type { EstadoAccion } from "@/components/BotonAccion";

export interface EstadoNuevaKey extends EstadoAccion {
  llave?: string;
  scopes?: string;
}

const MSJ_SIN_ALCANCE = "Elija al menos un recurso, o marque «Acceso a todos los recursos». Para quitar el acceso, desactive la key.";

function scopesDelFormulario(form: FormData): string {
  return form.get("todos") === "1" ? "*" : normalizarScopes(form.getAll("scopes").map(String));
}

export async function crearApiKey(_prev: EstadoNuevaKey, form: FormData): Promise<EstadoNuevaKey> {
  const u = await exigirUsuario("admin");
  const nombre = texto(form, "nombre", 100);
  const descripcion = texto(form, "descripcion", 500);
  if (!nombre) return { error: "El nombre es obligatorio" };
  const scopes = scopesDelFormulario(form);
  if (!scopes) return { error: MSJ_SIN_ALCANCE };

  // ak_ + 48 hexadecimales = 51 caracteres. En BD solo el SHA-256 y el prefijo.
  const llave = "ak_" + randomBytes(24).toString("hex");
  const { error } = await db().from("api_keys").insert({
    nombre,
    descripcion: descripcion || null,
    api_key: null,
    api_key_hash: createHash("sha256").update(llave).digest("hex"),
    api_key_prefix: llave.slice(0, 12),
    scopes,
    activo: true,
    creado_por: u.usuario,
  });
  if (error) return { error: error.message };
  await guardarLog(u.usuario, "API Keys", `API key creada: ${nombre}`, llave.slice(0, 12));
  revalidatePath("/panel/api-keys");
  return { ok: true, mensaje: "API key creada exitosamente", llave, scopes };
}

export async function guardarScopes(id: number, _prev: EstadoAccion, form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario("admin");
  const scopes = scopesDelFormulario(form);
  if (!scopes) return { error: MSJ_SIN_ALCANCE };
  const { error } = await db().from("api_keys").update({ scopes }).eq("id", id);
  if (error) return { error: error.message };
  await guardarLog(u.usuario, "API Keys", `Acceso de la API key #${id} actualizado`, scopes.slice(0, 120));
  revalidatePath("/panel/api-keys");
  return { ok: true, mensaje: "Acceso de la key actualizado" };
}

export async function cambiarEstadoKey(id: number, activar: boolean, _prev: EstadoAccion, _form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario("admin");
  const { error } = await db().from("api_keys").update({ activo: activar }).eq("id", id);
  if (error) return { error: error.message };
  await guardarLog(u.usuario, "API Keys", `API key #${id} ${activar ? "activada" : "desactivada"}`, id);
  revalidatePath("/panel/api-keys");
  return { ok: true, mensaje: activar ? "Key activada" : "Key desactivada" };
}

export async function eliminarKey(id: number, _prev: EstadoAccion, _form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario("admin");
  await db().from("api_rate_limit").delete().eq("key_id", id);
  const { error } = await db().from("api_keys").delete().eq("id", id);
  if (error) return { error: error.message };
  await guardarLog(u.usuario, "API Keys", `API key #${id} eliminada`, id);
  revalidatePath("/panel/api-keys");
  return { ok: true, mensaje: "API key eliminada" };
}
