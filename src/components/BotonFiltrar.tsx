"use client";

import { useFormStatus } from "react-dom";

/**
 * Botón de los formularios de filtro (next/form). Mientras llegan los resultados
 * muestra "Buscando…" y se desactiva, para que no se envíe dos veces.
 */
export function BotonFiltrar({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button className="boton-sec" disabled={pending} aria-busy={pending}>
      {pending ? "Buscando…" : children}
    </button>
  );
}
