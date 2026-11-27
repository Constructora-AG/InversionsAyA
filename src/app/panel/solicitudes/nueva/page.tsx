import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { Encabezado } from "@/components/ui";
import { FormularioSolicitud } from "./FormularioSolicitud";

export const metadata: Metadata = { title: "Nueva solicitud" };

export default async function NuevaSolicitud() {
  await exigirUsuario("solicitud_nuevo");
  const bancos = ok(await db().from("bancos").select("id, nombre").order("nombre")) as { id: number; nombre: string }[];

  return (
    <>
      <p className="mb-3 text-sm"><Link href="/panel/solicitudes" className="enlace">← Solicitudes</Link></p>
      <Encabezado rotulo="Originación" titulo="Nueva solicitud">
        Las tasas y condiciones se toman de la línea de crédito; el plan se recalcula en el servidor al guardar.
      </Encabezado>
      <FormularioSolicitud bancos={bancos} />
    </>
  );
}
