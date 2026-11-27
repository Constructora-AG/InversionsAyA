import { usuarioActual } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { responderExcel } from "@/lib/excel";
import { hoyBogota } from "@/lib/formato";

interface Fila { usuario: string; nombre: string; email: string; activo: number; mfa_enabled: boolean; usuarios_roles: { roles: { nombre: string } | null }[] }

export async function GET() {
  const u = await usuarioActual();
  if (!u?.esAdmin) return new Response("No autorizado", { status: 403 });
  const filas = ok(
    await db().from("usuarios").select("usuario, nombre, email, activo, mfa_enabled, usuarios_roles(roles(nombre))").neq("usuario", "admin").order("usuario"),
  ) as Fila[];
  return responderExcel(`usuarios_${hoyBogota()}.xlsx`, [
    {
      nombre: "Usuarios",
      filas,
      columnas: [
        { titulo: "Usuario", valor: (f: Fila) => f.usuario, ancho: 18 },
        { titulo: "Nombre", valor: (f: Fila) => f.nombre, ancho: 32 },
        { titulo: "Correo", valor: (f: Fila) => f.email, ancho: 30 },
        { titulo: "Roles", valor: (f: Fila) => f.usuarios_roles.map((r) => r.roles?.nombre).filter(Boolean).join(", "), ancho: 40 },
        { titulo: "Estado", valor: (f: Fila) => (f.activo === 1 ? "Activo" : "Inactivo") },
        { titulo: "MFA", valor: (f: Fila) => (f.mfa_enabled ? "Sí" : "No") },
      ],
    },
  ]);
}
