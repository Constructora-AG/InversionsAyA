"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** Mismo corte que `lg` de Tailwind: desde aquí la barra lateral queda fija y el menú sobra. */
const ESCRITORIO = "(min-width: 64rem)";

/**
 * Menú del panel en celulares y tablets verticales: un botón que abre la navegación en un panel
 * lateral. Es un `<dialog>` modal para que el navegador se encargue del foco, de Escape y de
 * bloquear el fondo. `children` es la misma navegación de la barra lateral, ya filtrada por permisos.
 */
export function MenuMovil({ children }: { children: React.ReactNode }) {
  const ruta = usePathname();
  const dialogo = useRef<HTMLDialogElement>(null);
  const botonCerrar = useRef<HTMLButtonElement>(null);
  const [abierto, setAbierto] = useState(false);

  // Al cambiar de página, también con el botón «atrás» del teléfono.
  useEffect(() => dialogo.current?.close(), [ruta]);

  // Al girar una tablet aparece la barra lateral: un modal abierto pero oculto dejaría la página bloqueada.
  useEffect(() => {
    const escritorio = window.matchMedia(ESCRITORIO);
    const cerrar = () => escritorio.matches && dialogo.current?.close();
    escritorio.addEventListener("change", cerrar);
    return () => escritorio.removeEventListener("change", cerrar);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          dialogo.current?.showModal();
          botonCerrar.current?.focus();
          setAbierto(true);
        }}
        aria-haspopup="dialog"
        aria-expanded={abierto}
        className="-mr-2 flex min-h-11 items-center gap-2.5 px-2 text-sm font-semibold focus-visible:!outline-papel"
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
        Menú
      </button>

      <dialog
        ref={dialogo}
        aria-label="Menú"
        onClose={() => setAbierto(false)}
        onClick={(e) => {
          // El clic en el fondo llega al propio <dialog>; el de un enlace cierra aunque sea la página actual.
          const destino = e.target as HTMLElement;
          if (destino === e.currentTarget || destino.closest("a")) e.currentTarget.close();
        }}
        className="menu-movil h-dvh max-h-none w-[min(20rem,85vw)] max-w-none bg-tinta text-papel backdrop:bg-tinta/60 motion-safe:transition-transform motion-safe:duration-200 motion-safe:starting:open:-translate-x-full"
      >
        {/* En un celular acostado se desplaza todo el menú: con el pie fijo solo cabrían tres enlaces. */}
        <div className="flex h-full flex-col [@media(max-height:30rem)]:block [@media(max-height:30rem)]:overflow-y-auto">
          <div className="sticky top-0 z-10 flex items-center justify-between bg-tinta py-2 pr-3 pl-5">
            <p className="rotulo !text-papel/70">Menú</p>
            <button
              ref={botonCerrar}
              type="button"
              onClick={() => dialogo.current?.close()}
              aria-label="Cerrar el menú"
              className="grid size-11 place-items-center text-lg focus-visible:!outline-papel"
            >
              <span aria-hidden>✕</span>
            </button>
          </div>
          {children}
        </div>
      </dialog>
    </>
  );
}
