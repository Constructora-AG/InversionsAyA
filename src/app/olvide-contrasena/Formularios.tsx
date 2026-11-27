"use client";

import Link from "next/link";
import { useActionState } from "react";
import { restablecerContrasena, solicitarRecuperacion, type EstadoRecuperacion } from "./acciones";

export function FormularioSolicitud() {
  const [estado, enviar, enviando] = useActionState<EstadoRecuperacion, FormData>(solicitarRecuperacion, {});
  if (estado.ok) {
    return (
      <div className="space-y-4">
        <p role="status" className="border-l-[3px] border-verde bg-verde-claro/60 px-4 py-3 text-sm">{estado.mensaje}</p>
        <Link href="/login" className="enlace text-sm">Volver al ingreso</Link>
      </div>
    );
  }
  return (
    <form action={enviar} className="space-y-5" noValidate>
      <label className="block">
        <span className="rotulo">Usuario</span>
        <input name="usuario" autoComplete="username" autoFocus required className="campo mt-1.5" />
      </label>
      {estado.error && <p role="alert" className="text-sm text-terracota">{estado.error}</p>}
      <button className="boton w-full justify-center" disabled={enviando}>{enviando ? "Enviando…" : "Enviarme el enlace"}</button>
      <Link href="/login" className="enlace block text-center text-sm">Volver al ingreso</Link>
    </form>
  );
}

export function FormularioRestablecer({ token }: { token: string }) {
  const [estado, enviar, enviando] = useActionState<EstadoRecuperacion, FormData>(restablecerContrasena.bind(null, token), {});
  if (estado.ok) {
    return (
      <div className="space-y-4">
        <p role="status" className="border-l-[3px] border-verde bg-verde-claro/60 px-4 py-3 text-sm">{estado.mensaje}</p>
        <Link href="/login" className="boton w-full justify-center">Ir al ingreso</Link>
      </div>
    );
  }
  return (
    <form action={enviar} className="space-y-5" noValidate>
      <label className="block">
        <span className="rotulo">Nueva contraseña</span>
        <input name="nueva" type="password" autoComplete="new-password" autoFocus required className="campo mt-1.5" />
      </label>
      <label className="block">
        <span className="rotulo">Repita la contraseña</span>
        <input name="repetida" type="password" autoComplete="new-password" required className="campo mt-1.5" />
      </label>
      <p className="text-xs text-tinta-3">Mínimo 8 caracteres, con letras y números.</p>
      {estado.error && <p role="alert" className="text-sm text-terracota">{estado.error}</p>}
      <button className="boton w-full justify-center" disabled={enviando}>{enviando ? "Guardando…" : "Guardar contraseña"}</button>
    </form>
  );
}
