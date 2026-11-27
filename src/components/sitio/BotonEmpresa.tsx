"use client";

import { EVENTO_EMPRESA } from "./Simulador";

/** En la lista de empresas con convenio: configura el simulador con esa empresa y sube a él. */
export function BotonEmpresa({ clave, nombre }: { clave: string; nombre: string }) {
  return (
    <button
      type="button"
      className="s-empresa"
      onClick={() => {
        window.dispatchEvent(new CustomEvent(EVENTO_EMPRESA, { detail: clave }));
        const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        document.getElementById("simulador")?.scrollIntoView({ behavior: reducido ? "auto" : "smooth", block: "start" });
      }}
    >
      <span>{nombre}</span>
      <span aria-hidden>Simular →</span>
    </button>
  );
}
