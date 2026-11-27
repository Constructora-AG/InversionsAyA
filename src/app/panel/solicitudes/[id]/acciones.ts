"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db } from "@/lib/db";
import type { EstadoAccion } from "@/components/BotonAccion";

function refrescar(solicitud: number) {
  revalidatePath(`/panel/solicitudes/${solicitud}`);
  revalidatePath("/panel/solicitudes");
  revalidatePath("/panel/creditos");
  revalidatePath("/panel");
}

export async function decidir(solicitud: number, estado: 1 | 2 | 3, _prev: EstadoAccion, _form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario("solicitud_aprobacion");
  const { data, error } = await db().rpc("decidir_solicitud", { p_solicitud: solicitud, p_estado: estado, p_usuario: u.usuario });
  if (error) return { error: error.message };
  refrescar(solicitud);
  if (estado === 1 && data) redirect(`/panel/creditos/${data}?aprobado=1`);
  return { ok: true, mensaje: estado === 2 ? "Solicitud rechazada." : "Solicitud marcada en proceso." };
}

export async function anular(solicitud: number, _prev: EstadoAccion, _form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario("solicitud_anulacion");
  const { error } = await db().rpc("anular_solicitud", { p_solicitud: solicitud, p_usuario: u.usuario });
  if (error) return { error: error.message };
  refrescar(solicitud);
  return { ok: true, mensaje: "Solicitud anulada." };
}
