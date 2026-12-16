import type { Metadata } from "next";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { Dato, Encabezado } from "@/components/ui";
import { FormularioContrasena, SeccionMfa } from "./Formularios";

export const metadata: Metadata = { title: "Mi perfil" };

export default async function Perfil() {
  const u = await exigirUsuario();
  const fila = ok(await db().from("usuarios").select("mfa_enabled").eq("usuario", u.usuario).maybeSingle()) as { mfa_enabled: boolean } | null;
  return (
    <>
      <Encabezado rotulo="Cuenta" titulo="Mi perfil">{u.nombre}</Encabezado>
      <dl className="mb-12 grid max-w-2xl grid-cols-2 gap-6 sm:grid-cols-3">
        <Dato rotulo="Usuario">{u.usuario}</Dato>
        <Dato rotulo="Correo">{u.email}</Dato>
        <Dato rotulo="Tipo">{u.esSuperadmin ? "Superadmin" : u.esAdmin ? "Administrador" : "Usuario"}</Dato>
      </dl>
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-2">
        <section aria-labelledby="t-clave">
          <h2 id="t-clave" className="cifra mb-4 text-xl">Cambiar contraseña</h2>
          <FormularioContrasena />
        </section>
        <section aria-labelledby="t-mfa">
          <h2 id="t-mfa" className="cifra mb-4 text-xl">Verificación en dos pasos</h2>
          <SeccionMfa activo={!!fila?.mfa_enabled} />
        </section>
      </div>
    </>
  );
}
