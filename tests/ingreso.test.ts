/** Ingreso y sesiones con una base en memoria: límites por conexión y por cuenta, revocación y bloqueo del sistema. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Secret, TOTP } from "otpauth";

type Fila = Record<string, unknown>;
const m = vi.hoisted(() => {
  process.env.SESSION_SECRET = "x".repeat(40);
  return { tarro: new Map<string, string>(), ip: "10.0.0.1", usuarios: [] as Record<string, unknown>[], roles: [] as Record<string, unknown>[], bloqueado: false, minuto: 0, intentos: new Map<string, { n: number; desde: number }>(), fallaLimite: false };
});

vi.mock("react", async (original) => ({ ...(await original<object>()), cache: (f: unknown) => f }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT:${u}`); } }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": m.ip }),
  cookies: async () => ({
    get: (n: string) => (m.tarro.has(n) ? { value: m.tarro.get(n)! } : undefined),
    set: (n: string, v: string) => void m.tarro.set(n, v),
    delete: (n: string) => void m.tarro.delete(n),
  }),
}));
vi.mock("@/lib/empresa", () => ({ guardarLog: async () => {} }));
vi.mock("@/lib/db", () => {
  const tabla = (nombre: string) => {
    const filtros: ((f: Fila) => boolean)[] = [];
    const borrar: ((clave: string) => boolean)[] = [];
    let uno = false, cambio: Fila | null = null, borra = false;
    const datos = (): Fila[] => (nombre === "usuarios" ? m.usuarios : nombre === "usuarios_roles" ? m.roles : nombre === "sistema_bloqueo" ? [{ id: 1, bloqueado: m.bloqueado }] : []);
    const q = {
      select: () => q, or: () => q,
      eq: (c: string, v: unknown) => {
        filtros.push((f) => f[c] === v);
        if (borra) borrar.push((k) => k.split("|")[c === "clave" ? 0 : 1] === v);
        return q;
      },
      in: (_c: string, v: string[]) => { borrar.push((k) => v.includes(k.split("|")[1])); return q; },
      update: (v: Fila) => { cambio = v; return q; },
      delete: () => { borra = true; return q; },
      maybeSingle: () => { uno = true; return q; },
      then: (listo: (r: unknown) => unknown) => {
        const r = datos().filter((f) => filtros.every((x) => x(f)));
        if (cambio) r.forEach((f) => Object.assign(f, cambio));
        if (borra) for (const k of [...m.intentos.keys()]) if (borrar.every((x) => x(k))) m.intentos.delete(k);
        return Promise.resolve({ data: uno ? (r[0] ?? null) : r, error: null }).then(listo);
      },
    };
    return q;
  };
  // Misma regla que portal_registrar_intento (0050): la ventana empieza en el primer intento.
  const rpc: Record<string, (p: Record<string, never>) => unknown> = {
    portal_registrar_intento: ({ p_clave, p_accion, p_limite, p_ventana_seg }) => {
      const k = `${p_clave}|${p_accion}`;
      const a = m.intentos.get(k);
      const vigente = a && (m.minuto - a.desde) * 60 <= p_ventana_seg;
      m.intentos.set(k, vigente ? { n: a.n + 1, desde: a.desde } : { n: 1, desde: m.minuto });
      return m.intentos.get(k)!.n <= p_limite;
    },
    guardar_log: () => null,
    modificar_usuario: ({ p_usuario, p_email }) => { Object.assign(m.usuarios.find((x) => x.usuario === p_usuario)!, { email: p_email }); return null; },
  };
  return {
    ok: (r: { data: unknown; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data; },
    db: () => ({
      from: tabla,
      rpc: async (f: string, p: Record<string, never>) => (f === "portal_registrar_intento" && m.fallaLimite ? { data: null, error: { message: "caído" } } : { data: rpc[f](p), error: null }),
    }),
  };
});

const { generarHash } = await import("@/lib/auth/credenciales");
const { exigirUsuario, usuarioActual } = await import("@/lib/auth/usuario");
const { acceder } = await import("@/app/login/actions");
const CLAVE = "Ficticia123";
const credencial = await generarHash(CLAVE);

const usuario = (nombre: string): Fila => ({ usuario: nombre, nombre, email: "", activo: 1, password: credencial.hash, salt: credencial.salt, mfa_enabled: false, mfa_secret: null, mfa_last_counter: null, intentos_fallidos: 0, bloqueado_hasta: null });
const fila = (n = "ana") => m.usuarios.find((u) => u.usuario === n)!;
const formulario = (c: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(c)) f.set(k, v); return f; };
async function entrar(nombre: string, contrasena: string, ip = "10.0.0.1"): Promise<string> {
  m.ip = ip;
  try {
    const r = await acceder({ paso: "credenciales" }, formulario({ paso: "credenciales", usuario: nombre, contrasena }));
    return r.error ?? r.paso;
  } catch (e) { return (e as Error).message; }
}

beforeEach(() => {
  m.tarro.clear(); m.intentos.clear(); m.bloqueado = false; m.fallaLimite = false; m.minuto = 0;
  m.usuarios = [usuario("ana"), usuario("superadmin")];
  m.roles = [{ usuario: "ana", roles: { administrador: 0, credito_ver: 1 } }];
});

const LIMITE = /Demasiados intentos/;
const SECRETO = "JBSWY3DPEHPK3PXP";
const codigoValido = () => new TOTP({ secret: Secret.fromBase32(SECRETO) }).generate();
async function codigo(valor: string, ip: string): Promise<string> {
  m.ip = ip;
  try {
    const r = await acceder({ paso: "mfa" }, formulario({ paso: "mfa", codigo: valor }));
    return r.error ?? r.paso;
  } catch (e) { return (e as Error).message; }
}

describe("límites de ingreso", () => {
  it("quien falla 5 veces frena su conexión, no a la otra persona", async () => {
    for (let i = 0; i < 5; i++) expect(await entrar("ana", "mala", "10.9.9.9")).toBe("Acceso no permitido");
    expect(await entrar("ana", CLAVE, "10.9.9.9")).toMatch(LIMITE);
    expect(await entrar("ana", CLAVE, "10.0.0.1")).toBe("REDIRECT:/panel");
  });

  it("una sola conexión no deja por fuera a otra persona aunque insista durante horas", async () => {
    for (m.minuto = 0; m.minuto < 300; m.minuto += 16) for (let i = 0; i < 6; i++) await entrar("ana", "mala", "10.9.9.9");
    expect(await entrar("ana", CLAVE, "10.0.0.1")).toBe("REDIRECT:/panel");
  });

  it("desde muchas conexiones la cuenta sí se frena, y se recupera a los 15 minutos", async () => {
    for (let i = 0; i < 20; i++) await entrar("ana", "mala", `10.1.0.${Math.floor(i / 5)}`);
    expect(await entrar("ana", CLAVE, "10.2.0.1")).toMatch(LIMITE);
    expect(fila().bloqueado_hasta).toBeTruthy();
    m.minuto = 16;
    expect(await entrar("ana", CLAVE, "10.2.0.1")).toBe("REDIRECT:/panel");
    expect(fila().bloqueado_hasta).toBeNull();
  });

  it("una conexión no puede probar muchos usuarios", async () => {
    for (let i = 0; i < 30; i++) await entrar(`u${i}`, "mala", "10.9.9.9");
    expect(await entrar("ana", CLAVE, "10.9.9.9")).toMatch(LIMITE);
  });

  it("un usuario inexistente recibe los mismos mensajes, también al agotar la cuenta", async () => {
    const real = [], falso = [];
    for (let i = 0; i < 22; i++) { real.push(await entrar("ana", "mala", `10.3.0.${i}`)); falso.push(await entrar("nadie", "mala", `10.3.1.${i}`)); }
    expect(falso).toEqual(real);
    expect(real.at(-1)).toMatch(LIMITE);
  });

  it("entrar bien reinicia el cupo", async () => {
    for (let v = 0; v < 3; v++) {
      for (let i = 0; i < 4; i++) await entrar("ana", "mala");
      expect(await entrar("ana", CLAVE)).toBe("REDIRECT:/panel");
    }
  });

  it("si el control falla, se niega", async () => {
    m.fallaLimite = true;
    expect(await entrar("ana", CLAVE)).toMatch(LIMITE);
  });

  it("un administrador puede quitar la espera en todas las conexiones", async () => {
    const { limpiarIntentos } = await import("@/lib/auth/intentos");
    for (let i = 0; i < 5; i++) await entrar("ana", "mala");
    await limpiarIntentos("ana");
    expect(await entrar("ana", CLAVE)).toBe("REDIRECT:/panel");
  });
});

describe("ingreso con MFA", () => {
  beforeEach(() => { Object.assign(fila(), { mfa_enabled: 1, mfa_secret: SECRETO }); });

  it.each([4, 19])("tras %i fallos ajenos entra, aunque se equivoque una vez en el código", async (ajenos) => {
    for (let i = 0; i < ajenos; i++) await entrar("ana", "mala", `10.6.0.${i}`);
    expect(await entrar("ana", CLAVE)).toBe("mfa");
    expect(await codigo("000000x", "10.0.0.1")).toMatch(/Código incorrecto/);
    expect(await codigo(codigoValido(), "10.0.0.1")).toBe("REDIRECT:/panel");
  });

  it("los códigos se limitan a 5 por cuenta aunque se cambie de conexión o se repita la contraseña", async () => {
    for (let i = 0; i < 5; i++) {
      expect(await entrar("ana", CLAVE, `10.5.0.${i}`)).toBe("mfa");
      expect(await codigo("abcdef", `10.5.0.${i}`)).toMatch(/Código incorrecto/);
    }
    expect(await entrar("ana", CLAVE, "10.5.0.99")).toBe("mfa");
    expect(await codigo(codigoValido(), "10.5.0.99")).toMatch(LIMITE);
  });

  it("si la contraseña cambia entre los dos pasos, el primero deja de valer", async () => {
    expect(await entrar("ana", CLAVE)).toBe("mfa");
    fila().password = "otro hash";
    expect(await codigo(codigoValido(), "10.0.0.1")).toBe("Acceso no permitido");
  });
});

describe("confirmaciones en el perfil", () => {
  const activar = async (c: Record<string, string>) => (await import("@/app/panel/perfil/acciones")).activarMfa(SECRETO, {}, formulario(c));
  beforeEach(async () => { expect(await entrar("ana", CLAVE)).toBe("REDIRECT:/panel"); });

  it("activar el MFA exige la contraseña", async () => {
    expect((await activar({ codigo: codigoValido() })).error).toMatch(/contraseña no es correcta/);
    expect((await activar({ codigo: codigoValido(), contrasena: CLAVE })).ok).toBe(true);
    expect((await usuarioActual())?.usuario).toBe("ana");
  });

  it("con el MFA activo no se puede reemplazar por otro", async () => {
    await activar({ codigo: codigoValido(), contrasena: CLAVE });
    expect((await activar({ codigo: codigoValido(), contrasena: CLAVE })).error).toMatch(/ya está activa/);
  });

  it("no permite probar la contraseña sin límite", async () => {
    for (let i = 0; i < 10; i++) await activar({ codigo: "000000", contrasena: "mala" });
    expect((await activar({ codigo: codigoValido(), contrasena: CLAVE })).error).toMatch(LIMITE);
  });
});

describe("la propia cuenta, con la sesión abierta", () => {
  beforeEach(async () => {
    m.roles = [{ usuario: "ana", roles: { administrador: 1 } }];
    expect(await entrar("ana", CLAVE)).toBe("REDIRECT:/panel");
  });
  const acciones = () => import("@/app/panel/usuarios/acciones");
  const datos = (c: Record<string, string>) => formulario({ nombre: "Ana", email: "ana@ejemplo.test", activo: "1", ...c });

  it("un administrador no cambia su contraseña ni quita su MFA desde Usuarios", async () => {
    const { guardarUsuario, resetearMfa } = await acciones();
    fila().email = "ana@ejemplo.test";
    expect((await guardarUsuario("ana", {}, datos({ contrasena: "Nueva12345", confirmacion: "Nueva12345" }))).error).toMatch(/Mi perfil/);
    expect((await resetearMfa("ana", {}, new FormData())).error).toMatch(/Mi perfil/);
    expect((await guardarUsuario("ana", {}, datos({ nombre: "Ana María" }))).ok).toBe(true);
  });

  it("cambiar su correo exige la contraseña actual", async () => {
    const { guardarUsuario } = await acciones();
    expect((await guardarUsuario("ana", {}, datos({ contrasena_actual: "mala" }))).error).toMatch(/contraseña actual/);
    expect(fila().email).toBe("");
    expect((await guardarUsuario("ana", {}, datos({ contrasena_actual: CLAVE }))).ok).toBe(true);
    expect(fila().email).toBe("ana@ejemplo.test");
  });

  it("a otro usuario sí se le puede restablecer el MFA", async () => {
    m.usuarios.push(usuario("eva"));
    expect((await (await acciones()).resetearMfa("eva", {}, new FormData())).ok).toBe(true);
  });

  it("cambiar la contraseña no reinicia el límite para quitar el MFA", async () => {
    const { cambiarContrasena, desactivarMfa } = await import("@/app/panel/perfil/acciones");
    Object.assign(fila(), { mfa_enabled: 1, mfa_secret: SECRETO });
    const { renovarSesion } = await import("@/lib/auth/usuario");
    await renovarSesion("ana");
    const claves = [CLAVE, "Nueva12345"];
    for (let i = 0; i < 5; i++) {
      expect((await desactivarMfa({}, formulario({ codigo: "abcdef" }))).error).toMatch(/Código incorrecto/);
      expect((await cambiarContrasena({}, formulario({ anterior: claves[i % 2], nueva: claves[(i + 1) % 2], repetida: claves[(i + 1) % 2] }))).ok).toBe(true);
    }
    expect((await desactivarMfa({}, formulario({ codigo: codigoValido() }))).error).toMatch(LIMITE);
  });
});

describe("sesiones abiertas", () => {
  beforeEach(async () => { expect(await entrar("ana", CLAVE)).toBe("REDIRECT:/panel"); });

  it("dejan de servir cuando cambia la contraseña por cualquier camino", async () => {
    expect((await usuarioActual())?.usuario).toBe("ana");
    fila().password = "otro hash";
    expect(await usuarioActual()).toBeNull();
  });

  it("dejan de servir al restablecer el MFA", async () => {
    Object.assign(fila(), { mfa_enabled: 1, mfa_secret: "JBSWY3DPEHPK3PXP" });
    expect(await usuarioActual()).toBeNull();
  });

  it("al cambiar la propia contraseña se cierra la copiada y sigue la actual", async () => {
    const { cambiarContrasena } = await import("@/app/panel/perfil/acciones");
    const copiada = m.tarro.get("aya_sesion")!;
    expect((await cambiarContrasena({}, formulario({ anterior: CLAVE, nueva: "Nueva12345", repetida: "Nueva12345" }))).ok).toBe(true);
    expect((await usuarioActual())?.usuario).toBe("ana");
    m.tarro.set("aya_sesion", copiada);
    expect(await usuarioActual()).toBeNull();
  });
});

describe("sistema bloqueado", () => {
  it("una sesión abierta pierde todos los permisos y las acciones la rechazan", async () => {
    await entrar("ana", CLAVE);
    expect((await exigirUsuario("credito_ver")).usuario).toBe("ana");
    m.bloqueado = true;
    const u = await usuarioActual();
    expect([u?.suspendido, u?.esAdmin, u?.puede("credito_ver")]).toEqual([true, false, false]);
    await expect(exigirUsuario("credito_ver")).rejects.toThrow("REDIRECT:/suspendido");
    await expect(exigirUsuario()).rejects.toThrow("REDIRECT:/suspendido");
  });

  it("el superadmin sigue entrando", async () => {
    await entrar("superadmin", CLAVE);
    m.bloqueado = true;
    expect((await exigirUsuario("superadmin")).suspendido).toBe(false);
  });
});
