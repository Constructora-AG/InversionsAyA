import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { pagaduriasOpciones } from "@/lib/maestros/consultas";
import { Encabezado } from "@/components/ui";
import { FormularioImportar } from "./FormularioImportar";

export const metadata: Metadata = { title: "Importar clientes" };

export default async function ImportarClientes({ searchParams }: { searchParams: Promise<{ pagaduria?: string }> }) {
  await exigirUsuario("cliente_nuevo");
  const { pagaduria } = await searchParams;
  const pagadurias = (await pagaduriasOpciones()).filter((p) => Number(p.activo) === 1);

  return (
    <>
      <p className="mb-3 text-sm"><Link href="/panel/clientes" className="enlace">← Clientes</Link></p>
      <Encabezado
        rotulo="Maestros"
        titulo="Importar clientes"
        acciones={<a href="/panel/clientes/plantilla" download className="boton-sec">Descargar plantilla</a>}
      >
        Crea o actualiza los clientes de una pagaduría desde Excel. Si la cédula ya existe, se actualizan nombre,
        cargo, ingreso, fecha de ingreso, estado y pagaduría.
      </Encabezado>

      <div className="mb-8 max-w-3xl text-sm text-tinta-2">
        <p className="rotulo mb-2">Columnas de la plantilla</p>
        <p>
          <code className="font-mono text-xs">Cedula · Nombre · Cargo · Ingreso Promedio · Fecha Ingreso · Retirado (Si/No)</code>. La fecha puede ir
          como fecha de Excel o como texto dd/mm/aaaa. Las filas con datos faltantes se reportan y no detienen las demás.
        </p>
      </div>

      <FormularioImportar pagadurias={pagadurias} inicial={pagaduria} />
    </>
  );
}
