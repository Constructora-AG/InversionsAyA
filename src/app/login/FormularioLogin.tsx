"use client";

import { useActionState } from "react";
import { acceder, type EstadoLogin } from "./actions";

const inicial: EstadoLogin = { paso: "credenciales" };

export function FormularioLogin() {
  const [estado, accion, enviando] = useActionState(acceder, inicial);

  if (estado.paso === "mfa") {
    return (
      <form action={accion} className="space-y-5" noValidate>
        <input type="hidden" name="paso" value="mfa" />
        <div>
          <p className="rotulo mb-2">Paso 2 de 2 · Verificación</p>
          <p className="text-sm text-tinta-2">Escriba el código de 6 dígitos de su aplicación autenticadora.</p>
        </div>
        <label className="block">
          <span className="rotulo">Código</span>
          <input
            key="codigo"
            name="codigo"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            autoFocus
            required
            className="campo mt-1.5 text-center font-mono text-2xl tracking-[0.5em]"
          />
        </label>
        {estado.error && <p role="alert" className="text-sm text-terracota">{estado.error}</p>}
        <button className="boton w-full justify-center" disabled={enviando}>
          {enviando ? "Verificando…" : "Verificar e ingresar"}
        </button>
      </form>
    );
  }

  return (
    <form action={accion} className="space-y-5" noValidate>
      <input type="hidden" name="paso" value="credenciales" />
      <label className="block">
        <span className="rotulo">Usuario</span>
        <input name="usuario" defaultValue={estado.usuario} key={estado.usuario} autoComplete="username" autoFocus={!estado.usuario} required className="campo mt-1.5" />
      </label>
      <label className="block">
        <span className="rotulo">Contraseña</span>
        <input name="contrasena" type="password" autoComplete="current-password" autoFocus={!!estado.usuario} required className="campo mt-1.5" />
      </label>
      {estado.error && <p role="alert" className="text-sm text-terracota">{estado.error}</p>}
      <button className="boton w-full justify-center" disabled={enviando}>
        {enviando ? "Verificando…" : "Ingresar"}
      </button>
      <a href="/olvide-contrasena" className="enlace block text-center text-sm">¿Olvidó su contraseña?</a>
    </form>
  );
}
