"use client";

import { useActionState, useEffect, useRef, useState } from "react";

export interface EstadoAccion {
  ok?: boolean;
  error?: string;
  mensaje?: string;
}

/**
 * Botón que ejecuta una acción del servidor. Si lleva `confirmar`, el primer clic
 * abre un panel de confirmación dentro de la propia aplicación (sin ventanas del
 * navegador). `children` puede incluir campos (p. ej. una fecha) que viajan en el formulario.
 */
export function BotonAccion({
  accion,
  etiqueta,
  confirmar,
  variante = "principal",
  children,
}: {
  accion: (prev: EstadoAccion, form: FormData) => Promise<EstadoAccion>;
  etiqueta: string;
  confirmar?: string;
  variante?: "principal" | "secundario" | "peligro";
  children?: React.ReactNode;
}) {
  const [estado, enviar, enviando] = useActionState(accion, {});
  const [confirmando, setConfirmando] = useState(false);
  const botonConfirmar = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirmando) botonConfirmar.current?.focus();
  }, [confirmando]);

  const clase =
    variante === "principal" ? "boton" : variante === "peligro" ? "boton-sec !border-terracota !text-terracota" : "boton-sec";
  const claseConfirmar = variante === "peligro" ? "boton !bg-terracota hover:!bg-terracota/90" : "boton";

  return (
    <form
      action={(fd) => {
        setConfirmando(false);
        enviar(fd);
      }}
      className="space-y-2"
    >
      {children}

      {confirmar && confirmando ? (
        <div
          role="alertdialog"
          aria-labelledby={`conf-${etiqueta}`}
          onKeyDown={(e) => e.key === "Escape" && setConfirmando(false)}
          className={`border-l-[3px] p-3 ${variante === "peligro" ? "border-terracota bg-terracota-claro/60" : "border-verde bg-verde-claro/60"}`}
        >
          <p id={`conf-${etiqueta}`} className="text-sm">{confirmar}</p>
          <div className="mt-3 flex gap-2">
            <button ref={botonConfirmar} className={`${claseConfirmar} flex-1 justify-center`} disabled={enviando}>
              Sí, confirmar
            </button>
            <button type="button" onClick={() => setConfirmando(false)} className="boton-sec flex-1 justify-center">
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <button
          type={confirmar ? "button" : "submit"}
          onClick={confirmar ? () => setConfirmando(true) : undefined}
          className={`${clase} w-full justify-center`}
          disabled={enviando}
        >
          {enviando ? "Procesando…" : etiqueta}
        </button>
      )}

      {estado.error && <p role="alert" className="text-xs text-terracota">{estado.error}</p>}
      {estado.ok && estado.mensaje && <p role="status" className="text-xs text-verde">{estado.mensaje}</p>}
    </form>
  );
}
