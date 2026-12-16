"use client";

import { useActionState, useState, useTransition } from "react";
import type { EstadoAccion } from "@/components/BotonAccion";
import { activarMfa, cambiarContrasena, desactivarMfa, generarConfigMfa, type ConfigMfa } from "./acciones";

function Mensajes({ e }: { e: EstadoAccion }) {
  return (
    <>
      {e.error && <p role="alert" className="text-sm text-terracota">{e.error}</p>}
      {e.ok && <p role="status" className="text-sm text-verde">{e.mensaje}</p>}
    </>
  );
}

export function FormularioContrasena() {
  const [estado, enviar, enviando] = useActionState<EstadoAccion, FormData>(cambiarContrasena, {});
  return (
    <form action={enviar} className="max-w-md space-y-4" noValidate>
      <label className="block"><span className="rotulo">Contraseña actual</span><input name="anterior" type="password" autoComplete="current-password" className="campo mt-1" /></label>
      <label className="block"><span className="rotulo">Nueva contraseña</span><input name="nueva" type="password" autoComplete="new-password" className="campo mt-1" /></label>
      <label className="block"><span className="rotulo">Repita la nueva contraseña</span><input name="repetida" type="password" autoComplete="new-password" className="campo mt-1" /></label>
      <p className="text-xs text-tinta-3">Mínimo 8 caracteres, con letras y números.</p>
      <Mensajes e={estado} />
      <button className="boton" disabled={enviando}>{enviando ? "Guardando…" : "Cambiar contraseña"}</button>
    </form>
  );
}

function Activar({ config }: { config: ConfigMfa }) {
  const [estado, enviar, enviando] = useActionState<EstadoAccion, FormData>(activarMfa.bind(null, config.secreto!), {});
  if (estado.ok) return <Mensajes e={estado} />;
  return (
    <form action={enviar} className="space-y-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-tinta-2">
        <li>Escanee el código con su aplicación autenticadora (Google Authenticator, Microsoft Authenticator…).</li>
        <li>Escriba su contraseña y el código de 6 dígitos que muestra la aplicación.</li>
      </ol>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={config.qr} alt="Código QR para la aplicación autenticadora" width={220} height={220} className="border border-filete bg-white p-2" />
      <p className="text-xs text-tinta-3">¿No puede escanear? Clave: <code className="font-mono break-all">{config.secreto}</code></p>
      <label className="block max-w-xs">
        <span className="rotulo">Contraseña actual</span>
        <input name="contrasena" type="password" autoComplete="current-password" className="campo mt-1" />
      </label>
      <label className="block max-w-xs">
        <span className="rotulo">Código</span>
        <input name="codigo" inputMode="numeric" maxLength={6} autoComplete="one-time-code" className="campo mt-1 text-center font-mono text-xl tracking-[0.4em]" />
      </label>
      <Mensajes e={estado} />
      <button className="boton" disabled={enviando}>{enviando ? "Verificando…" : "Activar verificación en dos pasos"}</button>
    </form>
  );
}

export function SeccionMfa({ activo }: { activo: boolean }) {
  const [config, setConfig] = useState<ConfigMfa | null>(null);
  const [cargando, iniciar] = useTransition();
  const [estadoD, desactivar, desactivando] = useActionState<EstadoAccion, FormData>(desactivarMfa, {});

  if (activo && !estadoD.ok) {
    return (
      <form action={desactivar} className="max-w-xs space-y-4">
        <p className="text-sm">La verificación en dos pasos está <strong>activa</strong>. Para desactivarla escriba un código vigente.</p>
        <label className="block"><span className="rotulo">Código</span><input name="codigo" inputMode="numeric" maxLength={6} className="campo mt-1 text-center font-mono text-xl tracking-[0.4em]" /></label>
        <Mensajes e={estadoD} />
        <button className="boton-sec !border-terracota !text-terracota" disabled={desactivando}>Desactivar</button>
      </form>
    );
  }
  if (estadoD.ok) return <Mensajes e={estadoD} />;
  if (config?.secreto) return <Activar config={config} />;
  return (
    <div className="space-y-3">
      <p className="text-sm text-tinta-2">Agregue un código de su teléfono al iniciar sesión para proteger su cuenta.</p>
      {config?.error && <p className="text-sm text-terracota">{config.error}</p>}
      <button type="button" className="boton" disabled={cargando} onClick={() => iniciar(async () => setConfig(await generarConfigMfa()))}>
        {cargando ? "Generando…" : "Configurar verificación en dos pasos"}
      </button>
    </div>
  );
}
