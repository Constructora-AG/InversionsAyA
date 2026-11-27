import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";

export interface EstadoSistema {
  bloqueado: boolean;
  titulo_bloqueo: string;
  mensaje_bloqueo: string;
  aviso_activo: boolean;
  aviso_tipo: "info" | "warning" | "danger" | "success";
  aviso_mensaje: string;
}

const ABIERTO: EstadoSistema = {
  bloqueado: false,
  titulo_bloqueo: "Servicio temporalmente suspendido",
  mensaje_bloqueo: "",
  aviso_activo: false,
  aviso_tipo: "warning",
  aviso_mensaje: "",
};

/**
 * Estado global del sistema (tabla sistema_bloqueo, fila 1), como SistemaBloqueo::estado().
 * Si la base de datos falla, el sistema queda ABIERTO (fail-open), igual que el original.
 */
export const estadoSistema = cache(async (): Promise<EstadoSistema> => {
  try {
    const { data, error } = await db()
      .from("sistema_bloqueo")
      .select("bloqueado, titulo_bloqueo, mensaje_bloqueo, aviso_activo, aviso_tipo, aviso_mensaje")
      .eq("id", 1)
      .maybeSingle();
    if (error || !data) return ABIERTO;
    return {
      bloqueado: data.bloqueado === true || Number(data.bloqueado) === 1,
      titulo_bloqueo: data.titulo_bloqueo || ABIERTO.titulo_bloqueo,
      mensaje_bloqueo: data.mensaje_bloqueo ?? "",
      aviso_activo: data.aviso_activo === true || Number(data.aviso_activo) === 1,
      aviso_tipo: (["info", "warning", "danger", "success"].includes(data.aviso_tipo) ? data.aviso_tipo : "warning") as EstadoSistema["aviso_tipo"],
      aviso_mensaje: data.aviso_mensaje ?? "",
    };
  } catch {
    return ABIERTO;
  }
});
