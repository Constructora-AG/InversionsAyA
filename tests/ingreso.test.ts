/** Ingreso y sesiones con una base en memoria: revocación de sesiones y bloqueo del sistema. */
import { beforeEach, describe, expect, it, vi } from "vitest";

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
    // El ingreso de esta versión usa las funciones de la 0070; aquí no interesa el límite.
    login_reservar_intento: ({ p_usuario }) => ({ permitido: true, existe: m.usuarios.some((x) => x.usuario === p_usuario), intentos: 1, ultimo: false }),
    login_liberar_intento: () => null,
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
