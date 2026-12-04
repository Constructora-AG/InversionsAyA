"use client";

import { useEffect } from "react";
import { PantallaAviso } from "@/components/PantallaAviso";
import "./globals.css";

/**
 * Último recurso: falló el layout raíz. Reemplaza todo el documento, por eso define
 * <html> y <body> e importa los estilos globales (las fuentes del layout no cargan aquí).
 */
export default function ErrorGlobal({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const referencia = error instanceof Error && "digest" in error ? String(error.digest) : undefined;

  return (
    <html lang="es-CO">
      <body className="min-h-dvh">
        <title>Error · AYA Inversiones</title>
        <PantallaAviso
          pantallaCompleta
          rotulo="Error"
          titulo="La aplicación no pudo cargar"
          referencia={referencia}
          acciones={
            <>
              <button type="button" className="boton" onClick={() => retry()}>Reintentar</button>
              {/* Recarga completa a propósito: el documento entero falló. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/" className="boton-sec">Ir al inicio</a>
            </>
          }
        >
          <p>Ocurrió un error inesperado. Intente de nuevo en unos segundos.</p>
          <p className="text-sm">Si el problema continúa, avise a soporte con el código de referencia de abajo.</p>
        </PantallaAviso>
      </body>
    </html>
  );
}
