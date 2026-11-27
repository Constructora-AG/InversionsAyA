import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { hoyBogota } from "@/lib/formato";
import { Encabezado } from "@/components/ui";
import { FormularioImportacion } from "./FormularioImportacion";

export const metadata: Metadata = { title: "Importar pagos" };

export default async function ImportarPagos() {
  await exigirUsuario("pago_nuevo");
  return (
    <>
      <p className="mb-3 text-sm"><Link href="/panel/pagos" className="enlace">← Pagos</Link></p>
      <Encabezado rotulo="Cartera" titulo="Importar pagos" acciones={<a href="/panel/pagos/plantilla" className="boton-sec">Descargar plantilla</a>}>
        Registra en bloque los pagos de nómina. El archivo lleva dos columnas: <strong>Credito</strong> (número del crédito) y <strong>Valor</strong> (lo pagado). Todos los pagos quedan con la fecha que indique; el interés se calcula por los días transcurridos desde el último pago de cada crédito.
      </Encabezado>
      <FormularioImportacion hoy={hoyBogota()} />
    </>
  );
}
