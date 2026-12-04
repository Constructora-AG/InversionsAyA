import type { Metadata } from "next";
import Link from "next/link";
import { PantallaAviso } from "@/components/PantallaAviso";

export const metadata: Metadata = { title: "Página no encontrada" };

/** URL que no existe en ningún lugar de la aplicación (sitio público o panel). */
export default function NoEncontrado() {
  return (
    <PantallaAviso
      pantallaCompleta
      rotulo="Error 404"
      titulo="Esta página no existe"
      acciones={
        <>
          <Link href="/" className="boton">Ir al inicio</Link>
          <Link href="/panel" className="boton-sec">Ir al panel</Link>
        </>
      }
    >
      <p>Puede que el enlace esté mal escrito o que la página se haya movido.</p>
    </PantallaAviso>
  );
}
