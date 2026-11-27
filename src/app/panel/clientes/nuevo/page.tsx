import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { pagaduriasOpciones } from "@/lib/maestros/consultas";
import { Encabezado } from "@/components/ui";
import { crearCliente } from "../acciones";
import { FormularioCliente } from "../FormularioCliente";

export const metadata: Metadata = { title: "Nuevo cliente" };

export default async function NuevoCliente({ searchParams }: { searchParams: Promise<{ pagaduria?: string }> }) {
  await exigirUsuario("cliente_nuevo");
  const { pagaduria } = await searchParams;
  const pagadurias = await pagaduriasOpciones();

  return (
    <>
      <p className="mb-3 text-sm"><Link href="/panel/clientes" className="enlace">← Clientes</Link></p>
      <Encabezado rotulo="Maestros" titulo="Nuevo cliente">
        Empleado de una pagaduría con convenio. Si la cédula ya existe como tercero, se actualizan sus datos.
      </Encabezado>
      <FormularioCliente
        accion={crearCliente}
        pagadurias={pagadurias.filter((p) => Number(p.activo) === 1)}
        nuevo
        valores={pagaduria ? { id: "", nombre: "", direccion: "", telefono: "", email: "", pagaduria, cargo: "", ingreso_promedio: 0, fecha_ingreso: null, retirado: 0 } : undefined}
      />
    </>
  );
}
