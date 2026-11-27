import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { Aviso, Encabezado, Sello, Vacio } from "@/components/ui";
import { estaBloqueado } from "@/lib/admin/comun";

export const metadata: Metadata = { title: "Usuarios" };

interface Fila {
  usuario: string; nombre: string; email: string; activo: number; mfa_enabled: boolean;
  bloqueado_hasta: string | null; usuarios_roles: { roles: { nombre: string } | null }[];
}

export default async function Usuarios({ searchParams }: { searchParams: Promise<{ eliminado?: string }> }) {
  await exigirUsuario("admin");
  const { eliminado } = await searchParams;
  const filas = ok(
    await db()
      .from("usuarios")
      .select("usuario, nombre, email, activo, mfa_enabled, bloqueado_hasta, usuarios_roles(roles(nombre))")
      .neq("usuario", "admin")
      .order("usuario"),
  ) as Fila[];

  return (
    <>
      <Encabezado
        rotulo="Administración"
        titulo="Usuarios"
        acciones={
          <>
            {/* Descarga de archivo (route handler), no navegación de página */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/panel/usuarios/exportar" className="boton-sec">Exportar Excel</a>
            <Link href="/panel/usuarios/nuevo" className="boton">Nuevo usuario</Link>
          </>
        }
      >
        Personas con acceso al panel y sus roles.
      </Encabezado>

      {eliminado && <div className="mb-6"><Aviso tono="verde">Usuario eliminado.</Aviso></div>}

      {filas.length === 0 ? (
        <Vacio>No hay usuarios.</Vacio>
      ) : (
        <div className="overflow-x-auto">
          <table className="tabla">
            <thead>
              <tr>
                <th>Usuario</th>
                <th>Correo</th>
                <th>Roles</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((u) => {
                const bloqueado = estaBloqueado(u.bloqueado_hasta);
                const roles = u.usuarios_roles.map((r) => r.roles?.nombre).filter(Boolean).sort();
                return (
                  <tr key={u.usuario}>
                    <td>
                      <Link href={`/panel/usuarios/${encodeURIComponent(u.usuario)}`} className="enlace font-semibold">{u.usuario}</Link>
                      <span className="block text-xs text-tinta-3">{u.nombre}</span>
                    </td>
                    <td className="text-sm">{u.email}</td>
                    <td className="text-sm">{u.usuario === "superadmin" ? "Todos los permisos" : roles.join(", ") || <span className="text-tinta-3">Sin roles</span>}</td>
                    <td className="space-x-1 whitespace-nowrap">
                      <Sello tono={u.activo === 1 ? "verde" : "gris"}>{u.activo === 1 ? "Activo" : "Inactivo"}</Sello>
                      {bloqueado && <Sello tono="terracota">Bloqueado</Sello>}
                      {u.mfa_enabled && <Sello tono="tinta">MFA</Sello>}
                    </td>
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
