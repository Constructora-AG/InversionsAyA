import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { activa, CLAVES_PERMISOS } from "@/lib/admin/permisos-ui";
import { Aviso, Encabezado, Sello, Vacio } from "@/components/ui";

export const metadata: Metadata = { title: "Roles" };

export default async function Roles({ searchParams }: { searchParams: Promise<{ eliminado?: string }> }) {
  await exigirUsuario("admin");
  const { eliminado } = await searchParams;
  const [rolesR, usoR] = await Promise.all([db().from("roles").select("*").order("nombre"), db().from("usuarios_roles").select("rol")]);
  const roles = ok(rolesR) as Record<string, unknown>[];
  const uso = new Map<number, number>();
  for (const r of ok(usoR) as { rol: number }[]) uso.set(r.rol, (uso.get(r.rol) ?? 0) + 1);

  return (
    <>
      <Encabezado
        rotulo="Administración"
        titulo="Roles"
        acciones={
          <>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/panel/roles/exportar" className="boton-sec">Exportar Excel</a>
            <Link href="/panel/roles/nuevo" className="boton">Nuevo rol</Link>
          </>
        }
      >
        Cada rol agrupa permisos por módulo; un usuario puede tener varios roles.
      </Encabezado>
      {eliminado && <div className="mb-6"><Aviso tono="verde">Rol eliminado correctamente.</Aviso></div>}
      {roles.length === 0 ? (
        <Vacio>No hay roles.</Vacio>
      ) : (
        <div className="overflow-x-auto">
          <table className="tabla">
            <thead>
              <tr>
                <th>Rol</th>
                <th className="num">Permisos</th>
                <th className="num">Usuarios</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {roles.map((r) => {
                const id = Number(r.id);
                const n = CLAVES_PERMISOS.filter((c) => c !== "administrador" && activa(r[c])).length;
                return (
                  <tr key={id}>
                    <td><Link className="enlace font-semibold" href={`/panel/roles/${id}`}>{String(r.nombre)}</Link></td>
                    <td className="num">{n} de {CLAVES_PERMISOS.length - 1}</td>
                    <td className="num">{uso.get(id) ?? 0}</td>
                    <td>{activa(r.administrador) && <Sello tono="verde">Administrador</Sello>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
