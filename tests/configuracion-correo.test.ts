import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({ superadmin: false, guardado: null as null | { p: Record<string, string>; p_password_email: string | null } }));
const ACTUAL = { servidor_email: "correo.ejemplo.test", puerto_salida_email: 465, ssl_email: 1, usuario_email: "avisos@ejemplo.test", password_email: "guardada" };
let enBase: { [c in keyof typeof ACTUAL]: (typeof ACTUAL)[c] | null } | null = ACTUAL;

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/usuario", () => ({ exigirUsuario: async () => ({ usuario: "prueba", esAdmin: true, esSuperadmin: estado.superadmin }) }));
vi.mock("@/lib/db", () => {
  const q = { select: () => q, limit: () => q, maybeSingle: async () => ({ data: enBase, error: null }) };
  return {
    ok: (r: { data: unknown }) => r.data,
    db: () => ({ from: () => q, rpc: async (_f: string, args: typeof estado.guardado) => { estado.guardado = args; return { error: null }; } }),
  };
});

async function guardar(campos: Record<string, string>) {
  const { guardarConfiguracion } = await import("@/app/panel/configuracion/acciones");
  const form = new FormData();
  for (const [c, v] of Object.entries({ nombre: "Empresa Ficticia", nit: "900000000", ...campos })) form.set(c, v);
  return guardarConfiguracion({}, form);
}
const SMTP = { servidor_email: ACTUAL.servidor_email, puerto_salida_email: "465", ssl_email: "1", usuario_email: ACTUAL.usuario_email, password_email: "" };

describe("configuración del correo saliente", () => {
  beforeEach(() => { estado.superadmin = false; estado.guardado = null; enBase = ACTUAL; vi.stubEnv("SMTP_PASSWORD", ""); });
  afterEach(() => vi.unstubAllEnvs());

  it("un administrador guarda los datos de la empresa sin tocar el correo saliente", async () => {
    expect((await guardar({ telefono: "123" })).ok).toBe(true);
    expect(Object.keys(estado.guardado!.p)).not.toContain("servidor_email");
    expect(estado.guardado!.p_password_email).toBeNull();
  });

  it.each(Object.keys(SMTP))("un administrador no puede enviar el campo %s", async (campo) => {
    expect((await guardar({ [campo]: "otro" })).error).toMatch(/Solo el superadmin/);
    expect(estado.guardado).toBeNull();
  });

  it("el superadmin guarda sin repetir la contraseña si no cambia el correo", async () => {
    estado.superadmin = true;
    expect((await guardar(SMTP)).ok).toBe(true);
  });

  it.each([["servidor_email", "otro.ejemplo.test"], ["puerto_salida_email", "587"], ["ssl_email", "0"], ["usuario_email", "otro@ejemplo.test"]])(
    "el superadmin debe escribir la contraseña para cambiar %s",
    async (campo, valor) => {
      estado.superadmin = true;
      expect((await guardar({ ...SMTP, [campo]: valor })).error).toMatch(/escriba también la contraseña/);
      expect(estado.guardado).toBeNull();
      expect((await guardar({ ...SMTP, [campo]: valor, password_email: "ficticia" })).ok).toBe(true);
      expect(estado.guardado!.p[campo]).toBe(valor);
    },
  );

  it("los valores vacíos en la base equivalen a los que muestra la página: no son un cambio", async () => {
    estado.superadmin = true;
    enBase = { ...ACTUAL, puerto_salida_email: null, ssl_email: null };
    expect((await guardar({ ...SMTP, telefono: "123" })).ok).toBe(true);
  });

  it("sin contraseña guardada no hay nada que proteger", async () => {
    estado.superadmin = true;
    enBase = null;
    expect((await guardar(SMTP)).ok).toBe(true);
  });

  describe("con la variable SMTP_PASSWORD", () => {
    beforeEach(() => { estado.superadmin = true; vi.stubEnv("SMTP_PASSWORD", "ficticia-variable"); });

    it("para cambiar de servidor hay que escribir la de la variable", async () => {
      const otro = { ...SMTP, servidor_email: "otro.ejemplo.test" };
      expect((await guardar({ ...otro, password_email: "x" })).error).toMatch(/no coincide con la variable/);
      expect((await guardar(otro)).error).toMatch(/escriba también la contraseña/);
      expect(estado.guardado).toBeNull();
      expect((await guardar({ ...otro, password_email: "ficticia-variable" })).ok).toBe(true);
    });

    it("no guarda una copia en la base", async () => {
      await guardar({ ...SMTP, password_email: "ficticia-variable" });
      expect(estado.guardado!.p_password_email).toBeNull();
    });

    it("se exige aunque la base no tenga contraseña", async () => {
      enBase = { ...ACTUAL, password_email: null };
      expect((await guardar({ ...SMTP, servidor_email: "otro.ejemplo.test" })).error).toMatch(/escriba también la contraseña/);
    });
  });
});
