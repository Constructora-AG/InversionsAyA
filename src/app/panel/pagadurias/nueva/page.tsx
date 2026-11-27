import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { Encabezado } from "@/components/ui";
import { crearPagaduria } from "../acciones";
import { FormularioPagaduria } from "../FormularioPagaduria";

export const metadata: Metadata = { title: "Nueva pagaduría" };

export default async function NuevaPagaduria() {
  await exigirUsuario("pagaduria_nuevo");
  const lineas = ok(await db().from("lineas_creditos").select("id, nombre, periodicidad, interes").order("nombre")) as {
    id: number; nombre: string; periodicidad: number; interes: number;
  }[];

  return (
    <>
      <p className="mb-3 text-sm"><Link href="/panel/pagadurias" className="enlace">← Pagadurías</Link></p>
      <Encabezado rotulo="Maestros" titulo="Nueva pagaduría" />
      <FormularioPagaduria accion={crearPagaduria} lineas={lineas} nuevo />
    </>
  );
}
