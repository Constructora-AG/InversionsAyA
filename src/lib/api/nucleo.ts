/**
 * Núcleo de la API REST v2: protocolo, autenticación, límite, scopes, validación y router.
 * Réplica de administrador/api/v2/index.php. No toca la base directamente: recibe
 * las dependencias (para probarlo sin servidor). Ver route.ts para el cableado real.
 */
import { createHash } from "node:crypto";
import { CATALOGO, RECURSOS, openapi, schema } from "./catalogo";

export const LIMITE_POR_MINUTO = 120;

export interface LlaveAutenticada {
  id: number;
  activo: boolean;
  scopes: string;
  usadas?: number;
  ventana?: number;
}

export interface Dependencias {
  /** Estado de bloqueo del sistema (fail-open). */
  bloqueo: () => Promise<{ bloqueado: boolean; mensaje: string }>;
  /** Busca la llave por hash, cuenta la petición y actualiza ultimo_uso. null si no existe. */
  autenticar: (hash: string) => Promise<LlaveAutenticada | null>;
  /** Ejecuta una función api_v2_<recurso> de la base. */
  rpc: (funcion: string, args: Record<string, unknown>) => Promise<unknown>;
  /** "Hoy" en Bogotá, AAAA-MM-DD. */
  hoy: () => string;
  /** Instante actual (ms). */
  ahora?: () => number;
}

export interface Respuesta {
  status: number;
  headers: Record<string, string>;
  cuerpo: string;
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "X-API-Key, Content-Type",
};

/** Fecha ISO 8601 con zona de Bogotá (como date('c') del original). */
export function fechaIso(ms = Date.now()): string {
  const d = new Date(ms - 5 * 3600_000);
  return d.toISOString().slice(0, 19) + "-05:00";
}

class ErrorApi extends Error {
  constructor(public status: number, mensaje: string) {
    super(mensaje);
  }
}

/** Parámetros de la query string con las mismas reglas del original. */
class Parametros {
  constructor(private q: URLSearchParams) {}
  texto(n: string): string | null {
    const v = this.q.getAll(n);
    if (v.length === 0) return null;
    if (v.length > 1) throw new ErrorApi(400, `Parámetro '${n}' debe ser un valor simple, no una lista`);
    const t = v[0].trim();
    return t === "" ? null : t;
  }
  requerido(n: string): string {
    const v = this.texto(n);
    if (v === null) throw new ErrorApi(400, `Parámetro requerido: ${n}`);
    return v;
  }
  entero(n: string): number | null {
    const v = this.texto(n);
    if (v === null) return null;
    if (!/^-?\d+$/.test(v)) throw new ErrorApi(400, `Parámetro '${n}' debe ser un número entero`);
    return Number(v);
  }
  fecha(n: string): string | null {
    const v = this.texto(n);
    if (v === null) return null;
    const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
    if (!d || d.toISOString().slice(0, 10) !== v) throw new ErrorApi(400, `Parámetro '${n}' debe ser una fecha AAAA-MM-DD`);
    return v;
  }
  cliente(): { tipo: string; id: string } | null {
    const tipo = this.texto("tipo_cliente");
    const id = this.texto("id_cliente");
    if (tipo === null && id === null) return null;
    if (tipo === null || id === null) throw new ErrorApi(400, "Para filtrar por cliente envíe tipo_cliente e id_cliente juntos");
    return { tipo, id };
  }
  /** (int) de PHP: lo que no es número vale 0. */
  intPhp(n: string): number {
    const v = parseInt(this.q.get(n) ?? "", 10);
    return Number.isFinite(v) ? v : 0;
  }
}

export async function procesar(req: { metodo: string; url: string; headers: Headers }, deps: Dependencias): Promise<Respuesta> {
  const ahora = deps.ahora?.() ?? Date.now();
  const headers: Record<string, string> = { ...CORS, "Content-Type": "application/json; charset=utf-8" };
  const json = (status: number, data: unknown, error = ""): Respuesta => ({
    status,
    headers,
    cuerpo: JSON.stringify(error ? { generado_en: fechaIso(ahora), error: { codigo: status, mensaje: error } } : { generado_en: fechaIso(ahora), data }),
  });

  try {
    if (req.metodo === "OPTIONS") return { status: 204, headers, cuerpo: "" };
    if (req.metodo !== "GET") {
      headers.Allow = "GET, OPTIONS";
      return json(405, null, "API de solo lectura: solo se permiten peticiones GET");
    }

    const bloqueo = await deps.bloqueo();
    if (bloqueo.bloqueado) return json(503, null, bloqueo.mensaje.trim() || "Servicio temporalmente suspendido.");

    const url = new URL(req.url);
    const q = url.searchParams;
    const llave = req.headers.get("x-api-key") ?? q.get("api_key") ?? "";
    if (llave === "") return json(401, null, "API key requerida. Incluye el header X-API-Key.");

    const k = await deps.autenticar(createHash("sha256").update(llave).digest("hex"));
    if (!k) return json(403, null, "API key inválida.");
    if (!k.activo) return json(403, null, "API key desactivada.");

    const ventana = k.ventana ?? Math.floor(ahora / 60_000);
    const usadas = k.usadas ?? 0;
    headers["X-RateLimit-Limit"] = String(LIMITE_POR_MINUTO);
    headers["X-RateLimit-Remaining"] = String(Math.max(0, LIMITE_POR_MINUTO - usadas));
    headers["X-RateLimit-Reset"] = String((ventana + 1) * 60);
    if (usadas > LIMITE_POR_MINUTO) {
      headers["Retry-After"] = String(Math.max(1, (ventana + 1) * 60 - Math.floor(ahora / 1000)));
      return json(429, null, `Límite de peticiones excedido (${LIMITE_POR_MINUTO} por minuto). Intente de nuevo en un momento.`);
    }

    // Recurso: ?recurso=nombre o /api/v2/nombre; la raíz devuelve schema.
    let recurso = (q.get("recurso") ?? "").trim().toLowerCase();
    if (!recurso) {
      const m = url.pathname.match(/\/api\/v2\/([a-z_]+)\/?$/i);
      if (m) recurso = m[1].toLowerCase();
    }
    if (!recurso) recurso = "schema";

    const p = new Parametros(q);
    const pagina = Math.max(1, p.intPhp("pagina") || 1);
    const limite = Math.min(200, Math.max(1, q.has("limite") ? p.intPhp("limite") : 50));

    // Scopes
    // Sin alcances = sin acceso a ningún recurso. Solo "*" los da todos.
    const scopesRaw = (k.scopes ?? "").trim();
    const permitidos = scopesRaw.toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
    headers["X-API-Scopes"] = scopesRaw;
    if (RECURSOS.includes(recurso) && !permitidos.includes("*") && !permitidos.includes(recurso)) {
      return json(403, null, `La API key no tiene acceso al recurso '${recurso}'. Recursos permitidos: ${permitidos.join(", ") || "ninguno"}`);
    }

    const base = `${url.protocol === "http:" && !/^(localhost|127\.)/.test(url.hostname) ? "https:" : url.protocol}//${url.host}/api/v2/`;
    const rpc = (f: string, args: Record<string, unknown> = {}) => deps.rpc(f, args);

    switch (recurso) {
      case "schema":
        return json(200, { ...schema(base), tu_acceso: permitidos.includes("*") ? "*" : permitidos.filter((r) => RECURSOS.includes(r)) });
      case "openapi":
        return { status: 200, headers, cuerpo: JSON.stringify(openapi(base), null, 4) };

      case "kpis":
        return json(200, await rpc("api_v2_kpis"));
      case "cartera":
        return json(200, await rpc("api_v2_cartera"));
      case "cartera_rangos":
        return json(200, await rpc("api_v2_cartera_rangos"));
      case "mora": {
        const orden = (p.texto("orden") ?? "saldo").toLowerCase();
        if (!["saldo", "dias"].includes(orden)) return json(400, null, "Parámetro 'orden' inválido: use saldo o dias");
        return json(200, await rpc("api_v2_mora", { p_orden: orden }));
      }
      case "proyeccion": {
        const meses = Math.min(24, Math.max(1, q.has("meses") ? p.intPhp("meses") : 6));
        return json(200, await rpc("api_v2_proyeccion", { p_meses: meses }));
      }
      case "rentabilidad":
        return json(200, await rpc("api_v2_rentabilidad"));
      case "recaudo": {
        const hoy = deps.hoy();
        const desde = p.fecha("desde") ?? hoy.slice(0, 8) + "01";
        const hasta = p.fecha("hasta") ?? hoy;
        if (desde > hasta) return json(400, null, "'desde' no puede ser posterior a 'hasta'");
        return json(200, await rpc("api_v2_recaudo", { p_desde: desde, p_hasta: hasta, p_pagina: pagina, p_limite: limite }));
      }
      case "clasificacion":
        return json(200, await rpc("api_v2_clasificacion"));

      case "creditos": {
        const estado = p.entero("estado");
        const cl = p.cliente();
        return json(200, await rpc("api_v2_creditos", { p_estado: estado, p_tipo: cl?.tipo ?? null, p_id: cl?.id ?? null, p_pagina: pagina, p_limite: limite }));
      }
      case "credito": {
        const id = p.requerido("id");
        const d = await rpc("api_v2_credito", { p_id: id });
        return d ? json(200, d) : json(404, null, `Crédito '${id}' no encontrado`);
      }
      case "pagos":
        return json(200, await rpc("api_v2_pagos", { p_credito: p.requerido("credito") }));
      case "amortizacion": {
        const c = p.requerido("credito");
        const d = await rpc("api_v2_amortizacion", { p_credito: c });
        return d ? json(200, d) : json(404, null, `Crédito '${c}' no encontrado`);
      }

      case "solicitudes": {
        const estado = p.entero("estado");
        const cl = p.cliente();
        return json(200, await rpc("api_v2_solicitudes", { p_estado: estado, p_tipo: cl?.tipo ?? null, p_id: cl?.id ?? null, p_pagina: pagina, p_limite: limite }));
      }
      case "solicitud": {
        const id = p.requerido("id");
        const d = await rpc("api_v2_solicitud", { p_id: id });
        return d ? json(200, d) : json(404, null, `Solicitud '${id}' no encontrada`);
      }

      case "clientes": {
        const morosos = p.entero("morosos");
        if (morosos !== null && morosos !== 0 && morosos !== 1) return json(400, null, "Parámetro 'morosos' inválido: use 0 o 1");
        const buscar = p.texto("buscar");
        if (buscar !== null && [...buscar].length < 2) return json(400, null, "Parámetro 'buscar' demasiado corto: mínimo 2 caracteres");
        return json(200, await rpc("api_v2_clientes", { p_morosos: morosos, p_buscar: buscar, p_pagina: pagina, p_limite: limite }));
      }
      case "cliente": {
        const tipo = p.requerido("tipo");
        const id = p.requerido("id");
        const d = await rpc("api_v2_cliente", { p_tipo: tipo, p_id: id });
        return d ? json(200, d) : json(404, null, `Cliente ${tipo}-${id} no encontrado`);
      }

      case "pagadurias":
        return json(200, await rpc("api_v2_pagadurias"));
      case "pagaduria": {
        const tipo = p.requerido("tipo");
        const id = p.requerido("id");
        const d = await rpc("api_v2_pagaduria", { p_tipo: tipo, p_id: id });
        return d ? json(200, d) : json(404, null, `Pagaduría ${tipo}-${id} no encontrada`);
      }
      case "lineas":
        return json(200, await rpc("api_v2_lineas"));
      case "tasa_usura":
        return json(200, await rpc("api_v2_tasa_usura"));
      case "terceros": {
        const rol = p.texto("rol");
        if (rol !== null && !["seguro", "fianza", "corretaje"].includes(rol.toLowerCase())) {
          return json(400, null, "Parámetro 'rol' inválido: use seguro, fianza o corretaje");
        }
        return json(200, await rpc("api_v2_terceros", { p_rol: rol?.toLowerCase() ?? null }));
      }

      default:
        return json(404, null, `Recurso '${recurso}' no encontrado. Consulta ?recurso=schema para ver los recursos disponibles.`);
    }
  } catch (e) {
    if (e instanceof ErrorApi) return json(e.status, null, e.message);
    console.error("API v2:", e instanceof Error ? e.message : e);
    return json(500, null, "Error interno del servidor");
  }
}

export { CATALOGO };
