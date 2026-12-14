import "server-only";
import { db, ok } from "@/lib/db";
import type { MensajeChat, Paso } from "./motor";

/** Conversaciones del asistente, por usuario (tabla asistente_conversaciones, migración 0075). */
export interface Conversacion { id: string; titulo: string; updated_at: string }

export async function listar(usuario: string): Promise<Conversacion[]> {
  return ok(
    await db().from("asistente_conversaciones").select("id, titulo, updated_at").eq("usuario", usuario).order("updated_at", { ascending: false }).limit(50),
  ) as Conversacion[];
}

export async function cargar(usuario: string, id: string): Promise<MensajeChat[] | null> {
  const c = ok(await db().from("asistente_conversaciones").select("mensajes").eq("id", id).eq("usuario", usuario).maybeSingle()) as { mensajes: MensajeChat[] } | null;
  return c?.mensajes ?? null;
}

export async function eliminar(usuario: string, id: string): Promise<void> {
  ok(await db().from("asistente_conversaciones").delete().eq("id", id).eq("usuario", usuario));
}

/**
 * Agrega la pregunta y la respuesta a la conversación, en la base (asistente_guardar, migración 0077):
 * dos preguntas simultáneas no se pisan. Crea la conversación si `id` es null o si se borró mientras
 * se respondía (con el `historial` que se tenía).
 */
export async function guardar(
  usuario: string,
  id: string | null,
  historial: MensajeChat[],
  pregunta: string,
  respuesta: string,
  pasos: Paso[],
): Promise<{ id: string; titulo: string }> {
  const ahora = new Date().toISOString();
  const nuevos: MensajeChat[] = [{ role: "user", content: pregunta, at: ahora }, { role: "assistant", content: respuesta, pasos, at: ahora }];
  const fila = ok(
    await db()
      .rpc("asistente_guardar", {
        p_id: id,
        p_usuario: usuario,
        p_titulo: pregunta.replace(/\s+/g, " ").slice(0, 70),
        p_historial: historial,
        p_nuevos: nuevos,
      })
      .single(),
  ) as { id: string; titulo: string };
  return { id: fila.id, titulo: fila.titulo };
}
