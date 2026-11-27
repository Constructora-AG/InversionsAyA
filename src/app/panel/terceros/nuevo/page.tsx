import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { esRolTercero, ROLES_TERCERO, type RolTercero } from "@/lib/maestros/terceros";
import { Encabezado } from "@/components/ui";
import { crearTercero } from "../acciones";
import { FormularioTercero } from "../FormularioTercero";

export const metadata: Metadata = { title: "Nuevo tercero" };

export default async function NuevoTercero({ searchParams }: { searchParams: Promise<{ rol?: string }> }) {
  await exigirUsuario("tercero_nuevo");
  const sp = await searchParams;
  const rol: RolTercero = esRolTercero(sp.rol) ? sp.rol : "corretaje";

  return (
    <>
      <p className="mb-3 text-sm"><Link href={`/panel/terceros?rol=${rol}`} className="enlace">← Terceros</Link></p>
      <Encabezado rotulo={`Terceros · ${ROLES_TERCERO[rol].nombre}`} titulo={`Nuevo tercero de ${ROLES_TERCERO[rol].nombre.toLowerCase()}`}>
        Si la identificación ya existe como tercero (por ejemplo, como cliente), se actualizan sus datos de contacto.
      </Encabezado>
      <FormularioTercero accion={crearTercero.bind(null, rol)} nuevo rol={rol} />
    </>
  );
}
