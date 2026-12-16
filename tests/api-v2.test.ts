/**
 * API REST v2.
 * 1) Protocolo (sin base de datos): métodos, auth, bloqueo, límite, scopes, parámetros, 404.
 * 2) Integración contra la base real (si hay SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY):
 *    crea una API key temporal, recorre TODOS los recursos y la borra.
 */
import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { procesar, type Dependencias } from "../src/lib/api/nucleo";
import { RECURSOS } from "../src/lib/api/catalogo";

const LLAVE = "ak_prueba_protocolo";
const HASH = createHash("sha256").update(LLAVE).digest("hex");

function falsas(o: Partial<Dependencias> & { scopes?: string; usadas?: number; activo?: boolean } = {}): Dependencias & { llamadas: string[] } {
  const llamadas: string[] = [];
  return {
    llamadas,
    bloqueo: o.bloqueo ?? (async () => ({ bloqueado: false, mensaje: "" })),
    autenticar:
      o.autenticar ??
      (async (h) => (h === HASH ? { id: 1, activo: o.activo ?? true, scopes: o.scopes ?? "*", usadas: o.usadas ?? 1, ventana: 1000 } : null)),
    rpc: async (f, args) => {
      llamadas.push(`${f}${JSON.stringify(args)}`);
      if (f === "api_v2_credito") return args.p_id === "268" ? { consecutivo: 268 } : null;
      return { ok: f };
    },
    hoy: () => "2026-11-27",
    ahora: () => 60_000_000,
  };
}

const pedir = (ruta: string, deps: Dependencias, metodo = "GET", llave: string | null = LLAVE) =>
  procesar({ metodo, url: `https://aya.test${ruta}`, headers: new Headers(llave ? { "X-API-Key": llave } : {}) }, deps);
const cuerpo = (r: { cuerpo: string }) => JSON.parse(r.cuerpo);

describe("API v2 · protocolo", () => {
  it("OPTIONS 204 con CORS; otros métodos 405", async () => {
    const o = await pedir("/api/v2/kpis", falsas(), "OPTIONS");
    expect(o.status).toBe(204);
    expect(o.headers["Access-Control-Allow-Origin"]).toBe("*");
    const p = await pedir("/api/v2/kpis", falsas(), "POST");
    expect(p.status).toBe(405);
    expect(p.headers.Allow).toBe("GET, OPTIONS");
  });

  it("bloqueo → 503 con el mensaje configurado", async () => {
    const r = await pedir("/api/v2/kpis", falsas({ bloqueo: async () => ({ bloqueado: true, mensaje: "Pago pendiente" }) }));
    expect(r.status).toBe(503);
    expect(cuerpo(r).error).toEqual({ codigo: 503, mensaje: "Pago pendiente" });
  });

  it("sin llave 401, inválida 403, desactivada 403; acepta ?api_key", async () => {
    expect((await pedir("/api/v2/kpis", falsas(), "GET", null)).status).toBe(401);
    expect(cuerpo(await pedir("/api/v2/kpis", falsas(), "GET", "otra")).error.mensaje).toBe("API key inválida.");
    expect(cuerpo(await pedir("/api/v2/kpis", falsas({ activo: false }))).error.mensaje).toBe("API key desactivada.");
    expect((await pedir(`/api/v2/kpis?api_key=${LLAVE}`, falsas(), "GET", null)).status).toBe(200);
  });

  it("límite: cabeceras X-RateLimit-* y 429 con Retry-After al pasar de 120", async () => {
    const ok = await pedir("/api/v2/kpis", falsas({ usadas: 120 }));
    expect(ok.status).toBe(200);
    expect(ok.headers["X-RateLimit-Remaining"]).toBe("0");
    const no = await pedir("/api/v2/kpis", falsas({ usadas: 121 }));
    expect(no.status).toBe(429);
    expect(Number(no.headers["Retry-After"])).toBeGreaterThan(0);
  });

  it("scopes: vacío no da acceso a ningún recurso", async () => {
    for (const scopes of ["", "  ", ","]) {
      const d = falsas({ scopes });
      expect((await pedir("/api/v2/kpis", d)).status).toBe(403);
      expect(d.llamadas).toEqual([]);
    }
  });

  it("scopes: permite solo lo autorizado; schema siempre accesible y lista tu_acceso", async () => {
    const d = falsas({ scopes: "kpis,mora" });
    expect((await pedir("/api/v2/mora", d)).status).toBe(200);
    const no = await pedir("/api/v2/creditos", d);
    expect(no.status).toBe(403);
    expect(cuerpo(no).error.mensaje).toContain("no tiene acceso al recurso 'creditos'");
    const s = cuerpo(await pedir("/api/v2/", d));
    expect(s.data.tu_acceso).toEqual(["kpis", "mora"]);
    expect(s.data.endpoints.map((e: { recurso: string }) => e.recurso)).toEqual(RECURSOS);
  });

  it("recurso por ruta o por ?recurso; raíz = schema; desconocido 404", async () => {
    const d = falsas();
    await pedir("/api/v2/cartera", d);
    await pedir("/api/v2/?recurso=lineas", d);
    expect(d.llamadas).toEqual(['api_v2_cartera{}', 'api_v2_lineas{}']);
    expect(cuerpo(await pedir("/api/v2", d)).data.nombre).toBe("API Financiera A&A v2");
    expect((await pedir("/api/v2/nada", d)).status).toBe(404);
  });

  it("validación de parámetros igual al original", async () => {
    const d = falsas();
    expect(cuerpo(await pedir("/api/v2/mora?orden=x", d)).error.mensaje).toBe("Parámetro 'orden' inválido: use saldo o dias");
    expect(cuerpo(await pedir("/api/v2/credito", d)).error.mensaje).toBe("Parámetro requerido: id");
    expect(cuerpo(await pedir("/api/v2/creditos?estado=dos", d)).error.mensaje).toBe("Parámetro 'estado' debe ser un número entero");
    expect(cuerpo(await pedir("/api/v2/creditos?tipo_cliente=CC", d)).error.mensaje).toBe("Para filtrar por cliente envíe tipo_cliente e id_cliente juntos");
    expect(cuerpo(await pedir("/api/v2/recaudo?desde=2026-02-30", d)).error.mensaje).toBe("Parámetro 'desde' debe ser una fecha AAAA-MM-DD");
    expect(cuerpo(await pedir("/api/v2/recaudo?desde=2026-11-20&hasta=2026-11-01", d)).error.mensaje).toBe("'desde' no puede ser posterior a 'hasta'");
    expect(cuerpo(await pedir("/api/v2/clientes?buscar=a", d)).error.mensaje).toBe("Parámetro 'buscar' demasiado corto: mínimo 2 caracteres");
    expect(cuerpo(await pedir("/api/v2/clientes?morosos=3", d)).error.mensaje).toBe("Parámetro 'morosos' inválido: use 0 o 1");
    expect(cuerpo(await pedir("/api/v2/terceros?rol=x", d)).error.mensaje).toBe("Parámetro 'rol' inválido: use seguro, fianza o corretaje");
    expect(cuerpo(await pedir("/api/v2/kpis?orden=a&orden=b", d)).data).toBeTruthy();
    expect(cuerpo(await pedir("/api/v2/mora?orden=a&orden=b", d)).error.mensaje).toBe("Parámetro 'orden' debe ser un valor simple, no una lista");
  });

  it("paginación como PHP: limite 1..200 (50 por defecto), pagina ≥ 1; recaudo por defecto el mes en curso", async () => {
    const d = falsas();
    await pedir("/api/v2/creditos?limite=999&pagina=-3", d);
    await pedir("/api/v2/solicitudes", d);
    await pedir("/api/v2/recaudo", d);
    expect(d.llamadas[0]).toContain('"p_pagina":1,"p_limite":200');
    expect(d.llamadas[1]).toContain('"p_pagina":1,"p_limite":50');
    expect(d.llamadas[2]).toContain('"p_desde":"2026-11-01","p_hasta":"2026-11-27"');
  });

  it("404 de registro inexistente con el texto del original", async () => {
    const d = falsas();
    expect((await pedir("/api/v2/credito?id=268", d)).status).toBe(200);
    expect(cuerpo(await pedir("/api/v2/credito?id=1", d)).error.mensaje).toBe("Crédito '1' no encontrado");
  });

  it("openapi 3.0.3 sin sobre y con todas las rutas", async () => {
    const r = cuerpo(await pedir("/api/v2/openapi", falsas()));
    expect(r.openapi).toBe("3.0.3");
    expect(Object.keys(r.paths)).toEqual(["/schema", ...RECURSOS.map((x) => `/${x}`)]);
    expect(r.servers[0].url).toBe("https://aya.test/api/v2");
  });
});

// ── Integración contra la base real ─────────────────────────────────────────
const URL_BASE = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

describe.skipIf(!URL_BASE || !KEY)("API v2 · integración con la base", () => {
  const llave = "ak_" + randomBytes(24).toString("hex");
  const hash = createHash("sha256").update(llave).digest("hex");
  let idLlave = 0;
  const rest = (ruta: string, init: RequestInit = {}) =>
    fetch(`${URL_BASE}/rest/v1/${ruta}`, {
      ...init,
      headers: { apikey: KEY!, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers ?? {}) },
    });
  const deps: Dependencias = {
    bloqueo: async () => ({ bloqueado: false, mensaje: "" }),
    autenticar: async (h) => {
      const r = await rest("rpc/api_v2_autenticar", { method: "POST", body: JSON.stringify({ p_hash: h, p_limite: 120 }) });
      return r.json();
    },
    rpc: async (f, args) => {
      const r = await rest(`rpc/${f}`, { method: "POST", body: JSON.stringify(args) });
      if (!r.ok) throw new Error(`${f}: ${r.status} ${await r.text()}`);
      return r.json();
    },
    hoy: () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date()),
  };

  beforeAll(async () => {
    const r = await rest("api_keys", {
      method: "POST",
      body: JSON.stringify({ nombre: "PRUEBA AUTOMÁTICA (borrar)", api_key_hash: hash, api_key_prefix: llave.slice(0, 12), scopes: "*", activo: true, creado_por: "pruebas" }),
    });
    idLlave = (await r.json())[0].id;
  });
  afterAll(async () => {
    if (idLlave) {
      await rest(`api_rate_limit?key_id=eq.${idLlave}`, { method: "DELETE" });
      await rest(`api_keys?id=eq.${idLlave}`, { method: "DELETE" });
    }
  });

  const consultas: Record<string, string> = {
    kpis: "", cartera: "", cartera_rangos: "", mora: "?orden=dias", proyeccion: "?meses=3", rentabilidad: "",
    recaudo: "?desde=2026-11-01&hasta=2026-11-30&limite=5", clasificacion: "", creditos: "?estado=2&limite=3",
    credito: "?id=268", pagos: "?credito=268", amortizacion: "?credito=268", solicitudes: "?estado=1&limite=2",
    solicitud: "?id=281", clientes: "?buscar=niebles", cliente: "?tipo=CC&id=1129541110", pagadurias: "",
    pagaduria: "?tipo=NIT&id=800129395-1", lineas: "", tasa_usura: "", terceros: "?rol=seguro",
  };

  it("cada recurso responde 200 con datos y la key registra su uso", async () => {
    for (const rec of RECURSOS) {
      const r = await procesar({ metodo: "GET", url: `https://aya.test/api/v2/${rec}${consultas[rec] ?? ""}`, headers: new Headers({ "X-API-Key": llave }) }, deps);
      const b = JSON.parse(r.cuerpo);
      expect(r.status, `${rec}: ${r.cuerpo.slice(0, 200)}`).toBe(200);
      expect(b.data, rec).not.toBeNull();
    }
    const k = await (await rest(`api_keys?id=eq.${idLlave}&select=ultimo_uso`)).json();
    expect(k[0].ultimo_uso).toBeTruthy();
  }, 60_000);

  it("formas clave: paginación, detalle, 404 y desactivación de la llave", async () => {
    const g = async (ruta: string) => {
      const r = await procesar({ metodo: "GET", url: `https://aya.test/api/v2/${ruta}`, headers: new Headers({ "X-API-Key": llave }) }, deps);
      return { status: r.status, b: JSON.parse(r.cuerpo) };
    };
    const lista = await g("creditos?limite=2");
    expect(lista.b.data.items).toHaveLength(2);
    expect(lista.b.data.paginacion).toMatchObject({ pagina: 1, limite: 2 });
    expect((await g("credito?id=268")).b.data.cliente).toBe("NIEBLES FONTALVO WILMAN JOSE");
    expect((await g("credito?id=999999")).status).toBe(404);
    expect((await g("pagaduria?tipo=NIT&id=no-existe")).status).toBe(404);
    const amort = (await g("amortizacion?credito=268")).b.data;
    expect(amort.cuotas_totales).toBe(amort.items.length);

    await rest(`api_keys?id=eq.${idLlave}`, { method: "PATCH", body: JSON.stringify({ activo: false }) });
    expect((await g("kpis")).b.error.mensaje).toBe("API key desactivada.");
  }, 60_000);

});
