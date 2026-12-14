"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ChatAsistente } from "./ChatAsistente";

/**
 * Botón flotante: abre el Asistente IA en un panel lateral desde cualquier pantalla del panel.
 * Se oculta en la página del asistente y se cierra al navegar (por ejemplo, al seguir un enlace
 * de una respuesta). El panel se mantiene montado mientras está abierto para no perder la respuesta.
 */
export function Burbuja() {
  const ruta = usePathname() ?? "";
  // Se guarda la página donde se abrió: al navegar a otra, el panel queda cerrado.
  const [abiertaEn, setAbiertaEn] = useState<string | null>(null);
  const abierta = abiertaEn === ruta;
  const setAbierta = (v: boolean) => setAbiertaEn(v ? ruta : null);

  useEffect(() => {
    if (!abierta) return;
    const cerrar = (e: KeyboardEvent) => e.key === "Escape" && setAbiertaEn(null);
    window.addEventListener("keydown", cerrar);
    return () => window.removeEventListener("keydown", cerrar);
  }, [abierta]);

  if (ruta.startsWith("/panel/asistente")) return null;

  return (
    <>
      {abierta && (
        <div
          role="dialog"
          aria-label="Asistente IA"
          className="fixed right-4 bottom-20 z-50 flex h-[min(42rem,calc(100dvh-7rem))] w-[min(30rem,calc(100vw-2rem))] flex-col border-[1.5px] border-tinta bg-papel p-4 shadow-2xl"
        >
          <div className="mb-3 flex items-center justify-between border-b border-filete pb-2">
            <span className="cifra text-lg">Asistente IA</span>
            <span className="flex items-center gap-3 text-xs">
              <Link href="/panel/asistente" className="enlace">Pantalla completa</Link>
              <button type="button" onClick={() => setAbierta(false)} aria-label="Cerrar el asistente" className="text-base text-tinta-3 hover:text-tinta">✕</button>
            </span>
          </div>
          <div className="min-h-0 flex-1">
            <ChatAsistente compacto />
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={() => setAbierta(!abierta)}
        aria-label={abierta ? "Cerrar el asistente" : "Abrir el asistente IA"}
        aria-expanded={abierta}
        title="Asistente IA"
        className="fixed right-4 bottom-4 z-50 grid size-12 place-items-center rounded-full bg-tinta text-papel shadow-lg hover:bg-verde focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {abierta ? (
          <span aria-hidden className="text-lg">✕</span>
        ) : (
          <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />
            <path d="M8.5 11h.01M12 11h.01M15.5 11h.01" />
          </svg>
        )}
      </button>
    </>
  );
}
