"use client";

import { useEffect } from "react";
import { PantallaAviso } from "@/components/PantallaAviso";

/**
 * Error inesperado fuera de una página del panel: sitio público, login o el propio
 * layout del panel (p. ej. no se pudo verificar la sesión o el estado del sistema).
 */
export default function ErrorGeneral({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const referencia = error instanceof Error && "digest" in error ? String(error.digest) : undefined;

  return (
    <PantallaAviso
      pantallaCompleta
      rotulo="Error"
      titulo="Algo salió mal"
      referencia={referencia}
      acciones={
        <>
          <button type="button" className="boton" onClick={() => retry()}>Reintentar</button>
          {/* Recarga completa a propósito: si falló el layout, una navegación del cliente podría no bastar. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className="boton-sec">Ir al inicio</a>
        </>
      }
    >
      <p>No pudimos cargar la página. Suele ser temporal: intente de nuevo en unos segundos.</p>
      <p className="text-sm">Si el problema continúa, avise a soporte con el código de referencia de abajo.</p>
    </PantallaAviso>
  );
}
