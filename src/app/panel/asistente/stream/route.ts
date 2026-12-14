import Anthropic from "@anthropic-ai/sdk";
import { usuarioActual } from "@/lib/auth/usuario";
import { asistenteConfigurado, responder, type EventoAsistente, type Paso } from "@/lib/asistente/motor";
import { cargar, guardar } from "@/lib/asistente/conversaciones";

/**
 * POST /panel/asistente/stream  { id: string | null, mensaje: string }
 * Responde en streaming (NDJSON, un evento por línea): texto a medida que se genera, cada consulta
 * que corre y, al final, la respuesta guardada en la conversación. Solo el superadmin.
 */
export const dynamic = "force-dynamic";
// Cada pregunta puede encadenar varias consultas.
export const maxDuration = 300;

type Linea = EventoAsistente | { tipo: "fin"; id: string; titulo: string; respuesta: string; pasos: Paso[] } | { tipo: "error"; error: string };

const json = (status: number, error: string) =>
  new Response(JSON.stringify({ error }), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

function mensajeDeError(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return "La API key de Anthropic no es válida. Revise ANTHROPIC_API_KEY.";
  if (e instanceof Anthropic.RateLimitError) return "El servicio de IA está saturado en este momento. Intente de nuevo en un minuto.";
  if (e instanceof Anthropic.APIError) return `El servicio de IA respondió con un error (${e.status ?? "sin código"}). Intente de nuevo.`;
  return `El asistente no pudo responder: ${e instanceof Error ? e.message : "error inesperado"}.`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Sin Origin (misma página, algunos navegadores) se acepta; «null» o un origen ilegible, no. */
function mismoOrigen(req: Request): boolean {
  const origen = req.headers.get("origin");
  if (!origen) return true;
  try {
    return new URL(origen).host === new URL(req.url).host;
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  // Solo desde la propia plataforma (las Server Actions hacen esta verificación solas; una ruta no).
  if (!mismoOrigen(req)) return json(403, "Origen no permitido.");

  const u = await usuarioActual();
  if (!u || !u.esSuperadmin) return json(403, "No tiene permiso para usar el asistente.");
  if (!asistenteConfigurado()) return json(503, "El asistente no está configurado: falta la variable ANTHROPIC_API_KEY en el servidor.");

  const cuerpo = (await req.json().catch(() => ({}))) as { id?: unknown; mensaje?: unknown };
  const pregunta = String(cuerpo.mensaje ?? "").trim().slice(0, 4000);
  if (!pregunta) return json(400, "Escriba una pregunta.");

  let id = typeof cuerpo.id === "string" && UUID.test(cuerpo.id) ? cuerpo.id : null;
  const previos = id ? await cargar(u.usuario, id) : null;
  if (!previos) id = null;
  const historial = previos ?? [];

  const codificador = new TextEncoder();
  const cuerpoRespuesta = new ReadableStream<Uint8Array>({
    async start(controller) {
      // Si el navegador se desconecta (cerró el panel), se sigue trabajando y se guarda la conversación.
      const enviar = (l: Linea) => {
        try {
          controller.enqueue(codificador.encode(`${JSON.stringify(l)}\n`));
        } catch {
          // Flujo cerrado por el navegador.
        }
      };
      try {
        const { respuesta, pasos } = await responder(u.nombre || u.usuario, historial, pregunta, enviar);
        const guardada = await guardar(u.usuario, id, historial, pregunta, respuesta, pasos);
        enviar({ tipo: "fin", id: guardada.id, titulo: guardada.titulo, respuesta, pasos });
      } catch (e) {
        enviar({ tipo: "error", error: mensajeDeError(e) });
      } finally {
        try {
          controller.close();
        } catch {
          // Ya cerrado.
        }
      }
    },
  });

  return new Response(cuerpoRespuesta, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
