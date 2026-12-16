import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { db } from "@/lib/db";
import { SISTEMA, sesion } from "./contexto";

/**
 * Asistente IA · bucle de herramientas con Claude (Messages API, SDK oficial), en streaming.
 *
 * El modelo escribe consultas SQL de solo lectura con la herramienta consultar_sql; se ejecutan en
 * la base con asistente_consulta() (migraciones 0075, 0077 y 0078): transacción de solo lectura; el plan de
 * cada consulta se revisa antes de ejecutarla (solo las tablas de las vistas del esquema `asistente`
 * y un costo máximo). Solo lo usa el superadmin.
 *
 * El bucle es manual (no el tool runner) para registrar cada paso, avisar al navegador qué consulta
 * corre y devolver los errores de la base al modelo como tool_result con is_error. El texto llega
 * en tiempo real por `emitir`.
 *
 * Credenciales: ANTHROPIC_API_KEY. Modelo: ASISTENTE_MODELO (por defecto claude-opus-5-5).
 */
const MODELO = process.env.ASISTENTE_MODELO || "claude-opus-5-5";
const MAX_PASOS = 12;
const MAX_RESULTADO = 40_000;
const MAX_REINTENTOS = 2;

export interface Paso { proposito: string; sql: string; filas: number; error?: string }
export interface MensajeChat { role: "user" | "assistant"; content: string; pasos?: Paso[]; at: string }

/** Eventos que recibe el navegador mientras el asistente trabaja. */
export type EventoAsistente =
  | { tipo: "texto"; texto: string }
  | { tipo: "turno" }
  | { tipo: "consulta"; proposito: string }
  | { tipo: "paso"; paso: Paso };

export const asistenteConfigurado = () => Boolean(process.env.ANTHROPIC_API_KEY);

const HERRAMIENTAS: Anthropic.Beta.BetaTool[] = [
  {
    name: "consultar_sql",
    description:
      "Ejecuta una consulta SELECT de solo lectura (PostgreSQL) sobre las vistas del asistente y devuelve las filas en JSON (máximo 300).",
    // La entrada llega en streaming sin validar del lado de la API: se valida en validarEntrada().
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        proposito: { type: "string", description: "Qué buscas con la consulta, en una frase (se muestra al usuario)." },
        sql: { type: "string", description: "Consulta SELECT o WITH sobre las vistas del asistente, sin punto y coma." },
      },
      required: ["proposito", "sql"],
      additionalProperties: false,
    },
  },
];

/** Valida la entrada de consultar_sql contra su esquema (la API no lo hace con eager_input_streaming). */
function validarEntrada(entrada: unknown): { proposito: string; sql: string } | null {
  if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) return null;
  const e = entrada as Record<string, unknown>;
  const claves = Object.keys(e);
  if (claves.some((k) => k !== "proposito" && k !== "sql")) return null;
  if (typeof e.proposito !== "string" || typeof e.sql !== "string" || !e.sql.trim()) return null;
  return { proposito: e.proposito, sql: e.sql.trim() };
}

/** Ejecuta una consulta del modelo y devuelve el texto para el tool_result. */
async function consultar(proposito: string, sql: string): Promise<{ paso: Paso; contenido: string; error: boolean }> {
  const { data, error } = await db().rpc("asistente_consulta", { q: sql });
  if (error) return { paso: { proposito, sql, filas: 0, error: error.message }, contenido: `ERROR: ${error.message}`, error: true };
  const filas = Array.isArray(data) ? data : [];
  let texto = JSON.stringify(filas);
  if (texto.length > MAX_RESULTADO) texto = `${texto.slice(0, MAX_RESULTADO)}… (resultado truncado: agrega filtros o agrupa)`;
  return { paso: { proposito, sql, filas: filas.length }, contenido: texto, error: false };
}

/**
 * Responde una pregunta con el historial de la conversación (solo los textos de turnos anteriores).
 * Lanza los errores de la API (tipados del SDK); el llamador los traduce para el usuario.
 */
export async function responder(
  nombreUsuario: string,
  historial: MensajeChat[],
  pregunta: string,
  emitir: (e: EventoAsistente) => void = () => {},
): Promise<{ respuesta: string; pasos: Paso[] }> {
  const client = new Anthropic();
  const hoy = new Date().toLocaleDateString("es-CO", { timeZone: "America/Bogota", weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    ...historial.slice(-16).map((m) => ({ role: m.role, content: m.content }) as Anthropic.Beta.BetaMessageParam),
    { role: "user", content: pregunta },
  ];
  const pasos: Paso[] = [];
  // Texto que el modelo escribió en turnos con consultas: si se agotan los pasos, no se pierde.
  const parciales: string[] = [];
  let reintentos = 0;

  for (let i = 0; i < MAX_PASOS; i++) {
    emitir({ tipo: "turno" });
    const stream = client.beta.messages.stream({
      model: MODELO,
      max_tokens: 64000,
      // Análisis de datos con cifras: profundidad alta (en Opus 5.5 el valor por defecto es medium).
      output_config: { effort: "high" },
      // Si un clasificador de seguridad declina, la API reintenta con el modelo de respaldo.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      // Caché: herramientas + instrucciones fijas (bloque 1) y la conversación que crece en el bucle.
      cache_control: { type: "ephemeral" },
      system: [
        { type: "text", text: SISTEMA, cache_control: { type: "ephemeral" } },
        { type: "text", text: sesion(nombreUsuario, hoy) },
      ],
      tools: HERRAMIENTAS,
      messages,
    });
    stream.on("text", (delta) => emitir({ tipo: "texto", texto: delta }));

    // finalMessage() rechaza si una entrada de herramienta no se pudo leer o si se cortó la
    // conexión: se reintenta el turno. Los errores de la API (tipados) se relanzan.
    let r: Anthropic.Beta.BetaMessage;
    try {
      r = await stream.finalMessage();
      reintentos = 0;
    } catch (err) {
      if (err instanceof Anthropic.APIError || reintentos++ >= MAX_REINTENTOS) throw err;
      i--;
      continue;
    }

    // Un rechazo puede cortar una herramienta a medias: nunca se ejecuta lo de ese turno.
    if (r.stop_reason === "refusal") {
      return { respuesta: "No puedo ayudar con esa solicitud. Intenta reformularla con una pregunta sobre los datos de la cartera.", pasos };
    }

    const texto = r.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    const herramientas = r.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");

    if (r.stop_reason === "max_tokens") {
      // Una entrada cortada por max_tokens suele parecer válida: no se ejecuta.
      const nota = "\n\n_(La respuesta se cortó por su extensión. Pide una parte más acotada.)_";
      return { respuesta: (texto || "No alcancé a terminar la respuesta.") + nota, pasos };
    }
    if (r.stop_reason !== "tool_use" || herramientas.length === 0) {
      return { respuesta: texto || "No obtuve una respuesta. Intenta de nuevo.", pasos };
    }

    if (texto) parciales.push(texto);
    // Se devuelve el contenido completo (incluidos los bloques de razonamiento) sin modificarlo.
    messages.push({ role: "assistant", content: r.content });
    const resultados: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const b of herramientas) {
      const entrada = b.name === "consultar_sql" ? validarEntrada(b.input) : null;
      if (!entrada) {
        resultados.push({
          type: "tool_result", tool_use_id: b.id, is_error: true,
          content: b.name === "consultar_sql" ? JSON.stringify({ INVALID_JSON: JSON.stringify(b.input) }) : "ERROR: herramienta desconocida.",
        });
        continue;
      }
      emitir({ tipo: "consulta", proposito: entrada.proposito });
      const c = await consultar(entrada.proposito, entrada.sql);
      pasos.push(c.paso);
      emitir({ tipo: "paso", paso: c.paso });
      resultados.push({ type: "tool_result", tool_use_id: b.id, content: c.contenido, is_error: c.error || undefined });
    }
    messages.push({ role: "user", content: resultados });
  }

  const nota = "No alcancé a terminar el análisis. Intenta con una pregunta más acotada.";
  return { respuesta: parciales.length ? `${parciales.join("\n\n")}\n\n_(${nota})_` : nota, pasos };
}
