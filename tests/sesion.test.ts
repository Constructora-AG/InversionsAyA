/**
 * Tokens de sesión: el token del paso MFA (solo contraseña) no puede usarse como sesión.
 *   pnpm vitest run tests/sesion.test.ts
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";

vi.mock("server-only", () => ({}));

const tarro = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (tarro.has(n) ? { name: n, value: tarro.get(n)! } : undefined),
    set: (n: string, v: string) => void tarro.set(n, v),
    delete: (n: string) => void tarro.delete(n),
  }),
}));

process.env.SESSION_SECRET = "x".repeat(40);
const s = await import("../src/lib/auth/session");

beforeEach(() => tarro.clear());

describe("tipos de token", () => {
  it("una sesión real se lee", async () => {
    await s.crearSesion("ana");
    expect(await s.leerSesion()).toEqual({ usuario: "ana" });
  });

  it("el token MFA copiado a la cookie de sesión NO da sesión", async () => {
    await s.crearPendienteMfa("ana");
    tarro.set(s.COOKIE_SESION, tarro.get(s.COOKIE_MFA)!);
    expect(await s.leerSesion()).toBeNull();
    expect(await s.leerPendienteMfa()).toEqual({ usuario: "ana" });
  });

  it("el token de sesión no sirve como pendiente MFA", async () => {
    await s.crearSesion("ana");
    tarro.set(s.COOKIE_MFA, tarro.get(s.COOKIE_SESION)!);
    expect(await s.leerPendienteMfa()).toBeNull();
  });

  it("tokens antiguos sin tipo se rechazan", async () => {
    const clave = new TextEncoder().encode(process.env.SESSION_SECRET);
    const viejo = await new SignJWT({ usuario: "ana" }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(clave);
    tarro.set(s.COOKIE_SESION, viejo);
    expect(await s.leerSesion()).toBeNull();
  });
});
