"use client";

import { useEffect } from "react";
import Link from "next/link";
import { PantallaAviso } from "@/components/PantallaAviso";

/**
 * Error inesperado en una página del panel (p. ej. la base de datos no respondió).
 * Se muestra dentro del panel, con el menú visible. retry() vuelve a pedir los datos.
 * Los errores del propio layout del panel los atrapa app/error.tsx.
 */
export default function ErrorPanel({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const referencia = error instanceof Error && "digest" in error ? String(error.digest) : undefined;

  return (
    <PantallaAviso
      rotulo="Error"
      titulo="No se pudo cargar esta página"
      referencia={referencia}
      acciones={
        <>
          <button type="button" className="boton" onClick={() => retry()}>Reintentar</button>
          <Link href="/panel" className="boton-sec">Ir al resumen</Link>
        </>
      }
    >
      <p>Ocurrió un problema al consultar la información. Suele ser temporal: intente de nuevo en unos segundos.</p>
      <p className="text-sm">Si el problema continúa, avise a soporte con el código de referencia de abajo.</p>
    </PantallaAviso>
  );
}
