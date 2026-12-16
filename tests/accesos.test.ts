/** Accesos que no deben darse por omisión: API keys, terceros que son clientes y portal público. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS_RECURSOS, normalizarScopes } from "@/lib/admin/recursos-api";

const m = vi.hoisted(() => ({ permisos: [] as string[], cliente: null as null | { id: string; terceros: { nombre: string } }, guardado: [] as unknown[], limite: true }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT:${u}`); } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/empresa", () => ({ guardarLog: async () => {} }));
vi.mock("@/lib/auth/usuario", () => ({ exigirUsuario: async () => ({ usuario: "prueba", puede: (p: string) => m.permisos.includes(p) }) }));
vi.mock("@/lib/db", () => {
  const q = { select: () => q, eq: async () => ({ error: null }), maybeSingle: async () => ({ data: m.cliente, error: null }), insert: async (v: unknown) => { m.guardado.push(v); return { error: null }; } };
  const consulta = { select: () => consulta, eq: () => consulta, maybeSingle: q.maybeSingle };
  return {
    ok: (r: { data: unknown }) => r.data,
    db: () => ({
      from: (t: string) => (t === "clientes" ? consulta : { ...q, update: (v: unknown) => { m.guardado.push(v); return q; } }),
      rpc: async (f: string, p: unknown) => { if (f === "portal_registrar_intento") return { data: m.limite, error: null }; m.guardado.push(p); return { error: null }; },
    }),
  };
});
const formulario = (c: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(c)) f.set(k, v); return f; };

beforeEach(() => { m.permisos = []; m.cliente = null; m.guardado = []; m.limite = true; });

describe("alcances de una API key", () => {
  it("una lista vacía o sin recursos válidos no da acceso", () => {
    expect([normalizarScopes([]), normalizarScopes(""), normalizarScopes(["inventado"])]).toEqual(["", "", ""]);
    expect(normalizarScopes(["*"])).toBe("*");
    expect(normalizarScopes(IDS_RECURSOS)).toBe("*");
    expect(normalizarScopes(["mora", "kpis", "mora"])).toBe("mora,kpis");
  });

  it("crear o editar una key sin elegir recursos da error y no guarda", async () => {
    const { crearApiKey, guardarScopes } = await import("@/app/panel/api-keys/acciones");
    expect((await crearApiKey({}, formulario({ nombre: "Prueba" }))).error).toMatch(/al menos un recurso/);
    expect((await guardarScopes(1, {}, formulario({}))).error).toMatch(/al menos un recurso/);
    expect(m.guardado).toEqual([]);
    expect((await guardarScopes(1, {}, formulario({ scopes: "mora" }))).ok).toBe(true);
    expect(m.guardado).toEqual([{ scopes: "mora" }]);
  });
});

describe("terceros que también son clientes", () => {
  const datos = () => formulario({ tipo: "CC", id: "1", nombre: "ANA FICTICIA" });
  it("registrarlos o modificarlos exige el permiso de editar clientes", async () => {
    const { modificarTercero } = await import("@/app/panel/terceros/acciones");
    m.cliente = { id: "1", terceros: { nombre: "ANA FICTICIA" } };
    expect((await modificarTercero("corretaje", {}, datos())).error).toMatch(/también es cliente/);
    expect(m.guardado).toEqual([]);
    const { crearTercero } = await import("@/app/panel/terceros/acciones");
    expect((await crearTercero("corretaje", {}, datos())).error).toMatch(/también es cliente/);
    expect(m.guardado).toEqual([]);
    m.permisos = ["cliente_edicion"];
    expect((await modificarTercero("corretaje", {}, datos())).ok).toBe(true);
  });
  it("un tercero que no es cliente se modifica sin ese permiso", async () => {
    const { modificarTercero } = await import("@/app/panel/terceros/acciones");
    expect((await modificarTercero("corretaje", {}, datos())).ok).toBe(true);
  });
});
