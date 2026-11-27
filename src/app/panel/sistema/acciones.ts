"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db } from "@/lib/db";
import { texto } from "@/lib/admin/comun";
import type { EstadoAccion } from "@/components/BotonAccion";

export async function guardarSistema(_prev: EstadoAccion, form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario("superadmin");
  const bloqueado = form.get("bloqueado") === "1";
  const avisoActivo = form.get("aviso_activo") === "1";
  const avisoMensaje = texto(form, "aviso_mensaje", 500);
  if (avisoActivo && !avisoMensaje) return { error: "Escriba el texto del aviso o desactívelo." };

  const { error } = await db().rpc("guardar_sistema_bloqueo", {
    p_bloqueado: bloqueado,
    p_titulo: texto(form, "titulo_bloqueo", 200),
    p_mensaje: texto(form, "mensaje_bloqueo", 2000),
    p_aviso_activo: avisoActivo,
    p_aviso_tipo: String(form.get("aviso_tipo") ?? "warning"),
    p_aviso_mensaje: avisoMensaje,
    p_actor: u.usuario,
  });
  if (error) return { error: error.message };
  revalidatePath("/panel", "layout");
  return { ok: true, mensaje: bloqueado ? "Sistema bloqueado para los demás usuarios." : "Estado del sistema guardado." };
}
