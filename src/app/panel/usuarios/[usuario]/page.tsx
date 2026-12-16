import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { estaBloqueado, fechaHoraBogota } from "@/lib/admin/comun";
import { Aviso, Encabezado, Sello } from "@/components/ui";
import { BotonAccion } from "@/components/BotonAccion";
import { FormularioUsuario } from "../FormularioUsuario";
import { desbloquear, eliminarUsuario, resetearMfa } from "../acciones";

export const metadata: Metadata = { title: "Usuario" };

export default async function EditarUsuario({
  params,
  searchParams,
}: {
  params: Promise<{ usuario: string }>;
  searchParams: Promise<{ creado?: string }>;
}) {
  const actor = await exigirUsuario("admin");
  const usuario = decodeURIComponent((await params).usuario);
  const { creado } = await searchParams;
  if (usuario === "admin") notFound();

  const [uR, rolesR, urR] = await Promise.all([
    db().from("usuarios").select("usuario, nombre, email, activo, mfa_enabled, bloqueado_hasta").eq("usuario", usuario).maybeSingle(),
    db().from("roles").select("id, nombre, administrador").order("nombre"),
    db().from("usuarios_roles").select("rol").eq("usuario", usuario),
  ]);
  const u = ok(uR) as { usuario: string; nombre: string; email: string; activo: number; mfa_enabled: boolean; bloqueado_hasta: string | null } | null;
  if (!u) notFound();
  const roles = ok(rolesR) as { id: number; nombre: string; administrador: number }[];
  const rolesUsuario = (ok(urR) as { rol: number }[]).map((r) => r.rol);

  const bloqueado = estaBloqueado(u.bloqueado_hasta);
  const protegido = u.usuario === "superadmin" && actor.usuario !== "superadmin";
  const propio = u.usuario === actor.usuario;

  return (
    <>
      <p className="mb-3 text-sm"><Link href="/panel/usuarios" className="enlace">← Usuarios</Link></p>
      <Encabezado
        rotulo="Administración · Usuario"
        titulo={u.usuario}
        acciones={
          <>
            {bloqueado && <Sello tono="terracota">Bloqueado</Sello>}
            {u.mfa_enabled && <Sello tono="tinta">MFA activo</Sello>}
            <Sello tono={u.activo === 1 ? "verde" : "gris"}>{u.activo === 1 ? "Activo" : "Inactivo"}</Sello>
          </>
        }
      >
        {u.nombre}
      </Encabezado>

      {creado && <div className="mb-8"><Aviso tono="verde">El usuario {u.usuario} ha sido insertado exitosamente.</Aviso></div>}

      <div className="grid grid-cols-1 gap-10 xl:grid-cols-[1fr_20rem]">
        {protegido ? (
          <Aviso>Solo el superadmin puede modificar esta cuenta.</Aviso>
        ) : (
          <FormularioUsuario
            original={u.usuario}
            datos={{ usuario: u.usuario, nombre: u.nombre, email: u.email, activo: u.activo }}
            roles={roles}
            rolesUsuario={rolesUsuario}
            esSuperadmin={u.usuario === "superadmin"}
            propio={propio}
          />
        )}

        {!protegido && (
          <aside className="space-y-5 xl:sticky xl:top-8 xl:self-start">
            <div className="space-y-3 border border-filete bg-hoja p-5">
              <h2 className="cifra text-lg">Acceso</h2>
              <p className="text-xs text-tinta-3">
                {bloqueado
                  ? `Bloqueado por intentos fallidos hasta ${fechaHoraBogota(u.bloqueado_hasta)}.`
                  : "Si el usuario ve «Demasiados intentos», quite aquí la espera. Si le pasa a toda la oficina, hay que esperar 15 minutos."}
              </p>
              <BotonAccion accion={desbloquear.bind(null, u.usuario)} etiqueta="Desbloquear cuenta" variante="secundario" />
              {u.mfa_enabled && propio ? (
                <p className="text-xs text-tinta-3">MFA activo. Puede quitarlo desde «Mi perfil».</p>
              ) : u.mfa_enabled ? (
                <BotonAccion
                  accion={resetearMfa.bind(null, u.usuario)}
                  etiqueta="Restablecer MFA"
                  variante="secundario"
                  confirmar={`¿Quitar el MFA de ${u.usuario}? Deberá configurarlo de nuevo desde su perfil.`}
                />
              ) : (
                <p className="text-xs text-tinta-3">Sin MFA. El usuario puede activarlo desde su perfil.</p>
              )}
            </div>
            {!propio && u.usuario !== "superadmin" && (
              <div className="border border-filete p-5">
                <p className="mb-3 text-xs text-tinta-3">Solo se pueden eliminar usuarios sin registros en la bitácora; los demás se desactivan.</p>
                <BotonAccion
                  accion={eliminarUsuario.bind(null, u.usuario)}
                  etiqueta="Eliminar usuario"
                  variante="peligro"
                  confirmar={`¿Eliminar el usuario ${u.usuario}? No se puede deshacer.`}
                />
              </div>
            )}
          </aside>
        )}
      </div>
    </>
  );
}
