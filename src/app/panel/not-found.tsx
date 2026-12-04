import Link from "next/link";
import { PantallaAviso } from "@/components/PantallaAviso";

/** notFound() dentro del panel: crédito, cliente o solicitud que no existe. Con el menú visible. */
export default function NoEncontradoPanel() {
  return (
    <PantallaAviso
      rotulo="No encontrado"
      titulo="No encontramos lo que busca"
      acciones={
        <>
          <Link href="/panel" className="boton">Ir al resumen</Link>
          <Link href="/panel/creditos" className="boton-sec">Créditos</Link>
          <Link href="/panel/clientes" className="boton-sec">Clientes</Link>
        </>
      }
    >
      <p>El registro no existe, fue eliminado o el enlace está incompleto. Revise el número o búsquelo desde la lista.</p>
    </PantallaAviso>
  );
}
