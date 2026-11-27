import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { Encabezado } from "@/components/ui";
import { FormularioUsuario } from "../FormularioUsuario";

export const metadata: Metadata = { title: "Nuevo usuario" };

export default async function NuevoUsuario() {
  await exigirUsuario("admin");
  const roles = ok(await db().from("roles").select("id, nombre, administrador").order("nombre")) as { id: number; nombre: string; administrador: number }[];
  return (
    <>
      <p className="mb-3 text-sm"><Link href="/panel/usuarios" className="enlace">← Usuarios</Link></p>
      <Encabezado rotulo="Administración" titulo="Nuevo usuario">
        El usuario entra con la contraseña que defina aquí y puede cambiarla desde su perfil.
      </Encabezado>
      <FormularioUsuario original={null} roles={roles} rolesUsuario={[]} />
    </>
  );
}
