import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { usuraVigente } from "@/lib/maestros/usura";
import { Encabezado } from "@/components/ui";
import { crearLinea } from "../acciones";
import { FormularioLinea } from "../FormularioLinea";

export const metadata: Metadata = { title: "Nueva línea de crédito" };

export default async function NuevaLinea() {
  await exigirUsuario("linea_credito_nuevo");
  return (
    <>
      <p className="mb-3 text-sm"><Link href="/panel/lineas" className="enlace">← Líneas de crédito</Link></p>
      <Encabezado rotulo="Maestros" titulo="Nueva línea de crédito">
        Después de crearla, habilítela en las pagadurías que la pueden usar.
      </Encabezado>
      <FormularioLinea accion={crearLinea} usura={await usuraVigente()} nuevo />
    </>
  );
}
