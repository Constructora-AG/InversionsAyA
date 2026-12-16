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

const ana = { usuario: "ana", password: "$2y$hash-ficticio", mfa_enabled: false, mfa_secret: null };

beforeEach(() => tarro.clear());

describe("tipos de token", () => {
  it("una sesión real se lee", async () => {
    await s.crearSesion(ana);
    expect(await s.leerSesion()).toEqual({ usuario: "ana", huella: s.huellaCredencial(ana) });
  });

  it("el token MFA copiado a la cookie de sesión NO da sesión", async () => {
    await s.crearPendienteMfa(ana);
    tarro.set(s.COOKIE_SESION, tarro.get(s.COOKIE_MFA)!);
    expect(await s.leerSesion()).toBeNull();
    expect((await s.leerPendienteMfa())?.usuario).toBe("ana");
  });

  it("el token de sesión no sirve como pendiente MFA", async () => {
    await s.crearSesion(ana);
    tarro.set(s.COOKIE_MFA, tarro.get(s.COOKIE_SESION)!);
    expect(await s.leerPendienteMfa()).toBeNull();
  });

  it("tokens antiguos sin tipo se rechazan", async () => {
    const clave = new TextEncoder().encode(process.env.SESSION_SECRET);
    const viejo = await new SignJWT({ usuario: "ana" }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(clave);
    tarro.set(s.COOKIE_SESION, viejo);
    expect(await s.leerSesion()).toBeNull();
  });

  it("una sesión sin huella de la credencial se rechaza", async () => {
    const clave = new TextEncoder().encode(process.env.SESSION_SECRET);
    tarro.set(s.COOKIE_SESION, await new SignJWT({ usuario: "ana", typ: "sesion" }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(clave));
    expect(await s.leerSesion()).toBeNull();
  });
});

describe("huella de la credencial", () => {
  const huella = s.huellaCredencial(ana);
  it("cambia con la contraseña, al activar o quitar el MFA y con el usuario", () => {
    const conMfa = { ...ana, mfa_enabled: true, mfa_secret: "SECRETOFICTICIO" };
    expect(new Set([huella, ...[{ ...ana, password: "otra" }, { ...ana, usuario: "eva" }, conMfa, { ...conMfa, mfa_secret: "OTROSECRETO" }].map(s.huellaCredencial)]).size).toBe(5);
  });
  it("no cambia por un secreto MFA sin activar ni expone la contraseña", () => {
    expect(s.huellaCredencial({ ...ana, mfa_secret: "SINACTIVAR" })).toBe(huella);
    expect(huella).not.toContain("hash-ficticio");
  });
});
