import { usuarioActual } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { responderExcel } from "@/lib/excel";
import { hoyBogota } from "@/lib/formato";
import { activa, GRUPOS_PERMISOS } from "@/lib/admin/permisos-ui";

type Rol = Record<string, unknown>;

export async function GET() {
  const u = await usuarioActual();
  if (!u?.esAdmin) return new Response("No autorizado", { status: 403 });
  const roles = ok(await db().from("roles").select("*").order("nombre")) as Rol[];
  return responderExcel(`roles_${hoyBogota()}.xlsx`, [
    {
      nombre: "Roles",
      filas: roles,
      columnas: [
        { titulo: "Rol", valor: (r: Rol) => String(r.nombre), ancho: 32 },
        ...GRUPOS_PERMISOS.flatMap((g) =>
          g.permisos.map((p) => ({
            titulo: g.permisos.length === 1 ? p.nombre : `${g.modulo}: ${p.nombre}`,
            valor: (r: Rol) => (activa(r[p.clave]) ? "Sí" : "No"),
            ancho: 14,
          })),
        ),
      ],
    },
  ]);
}
