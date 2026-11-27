"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db } from "@/lib/db";
import { guardarLog } from "@/lib/empresa";
import type { EstadoAccion } from "@/components/BotonAccion";

const NOMBRE_RE = /^respaldo_\d{4}-\d{2}-\d{2}_\d{6}_(auto|manual)\.dump$/;

export async function solicitarRespaldo(_prev: EstadoAccion, _form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario("superadmin");
  const { data: pendientes } = await db().from("respaldos_solicitudes").select("id").in("estado", ["pendiente", "en_proceso"]).limit(1);
  if (pendientes && pendientes.length > 0) return { error: "Ya hay un respaldo en cola. Espere a que termine." };
  const { error } = await db().from("respaldos_solicitudes").insert({ solicitado_por: u.usuario });
  if (error) return { error: error.message };
  revalidatePath("/panel/respaldos");
  return { ok: true, mensaje: "Respaldo solicitado. Estará listo en menos de 5 minutos." };
}

export async function eliminarRespaldo(nombre: string, _prev: EstadoAccion, _form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario("superadmin");
  if (!NOMBRE_RE.test(nombre)) return { error: "Nombre de respaldo no válido." };
  const { error } = await db().storage.from("respaldos").remove([nombre]);
  if (error) return { error: error.message };
  await guardarLog(u.usuario, "Respaldos", "Respaldo eliminado", nombre);
  revalidatePath("/panel/respaldos");
  return { ok: true, mensaje: "Respaldo eliminado." };
}
