"use server";

import { redirect } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { cargar, eliminar, listar, type Conversacion } from "@/lib/asistente/conversaciones";
import type { MensajeChat } from "@/lib/asistente/motor";

/**
 * Lista, apertura y borrado de conversaciones. Las preguntas van por la ruta de streaming
 * (./stream/route.ts), que muestra la respuesta a medida que se genera.
 */

/** El asistente ve todos los datos de la cartera: solo el superadmin. */
async function exigirAsistente() {
  const u = await exigirUsuario();
  if (!u.esSuperadmin) redirect("/panel?denegado=1");
  return u;
}

export async function listarConversaciones(): Promise<Conversacion[]> {
  const u = await exigirAsistente();
  return listar(u.usuario);
}

export async function abrirConversacion(id: string): Promise<MensajeChat[] | null> {
  const u = await exigirAsistente();
  return cargar(u.usuario, id);
}

export async function eliminarConversacion(id: string): Promise<void> {
  const u = await exigirAsistente();
  await eliminar(u.usuario, id);
}
