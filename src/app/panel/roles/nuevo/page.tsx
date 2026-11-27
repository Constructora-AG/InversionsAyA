import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { Encabezado } from "@/components/ui";
import { FormularioRol } from "../FormularioRol";

export const metadata: Metadata = { title: "Nuevo rol" };

export default async function NuevoRol() {
  await exigirUsuario("admin");
  return (
    <>
      <p className="mb-3 text-sm"><Link href="/panel/roles" className="enlace">← Roles</Link></p>
      <Encabezado rotulo="Administración" titulo="Nuevo rol" />
      <FormularioRol id={null} marcados={[]} />
    </>
  );
}
