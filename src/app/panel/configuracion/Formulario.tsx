"use client";

import { useActionState } from "react";
import { enviarSinReiniciar, useVaciarContrasenas } from "@/components/enviarSinReiniciar";
import type { EstadoAccion } from "@/components/BotonAccion";
import { guardarConfiguracion } from "./acciones";

export interface DatosConfig {
  nombre: string; nit: string; direccion: string; telefono: string; email: string; pagina_web: string;
  enviar_a: string;
  /** Correo saliente: solo lo recibe y lo cambia el superadmin. */
  smtp: { servidor_email: string; puerto_salida_email: number; ssl_email: number; usuario_email: string; tieneClave: boolean; claveEnVariable: boolean } | null;
}

function Campo({ nombre, rotulo, valor, tipo = "text", nota }: { nombre: string; rotulo: string; valor?: string | number; tipo?: string; nota?: string }) {
  return (
    <label className="block">
      <span className="rotulo">{rotulo}</span>
      <input name={nombre} type={tipo} defaultValue={valor} className="campo mt-1" />
      {nota && <span className="mt-1 block text-xs text-tinta-3">{nota}</span>}
    </label>
  );
}

export function FormularioConfiguracion({ d }: { d: DatosConfig }) {
  const [estado, enviar, enviando] = useActionState<EstadoAccion, FormData>(guardarConfiguracion, {});
  const formulario = useVaciarContrasenas(estado);
  return (
    <form ref={formulario} action={enviar} onSubmit={enviarSinReiniciar(enviar)} className="max-w-3xl space-y-10" noValidate>
      <section>
        <h2 className="cifra mb-4 text-xl">Empresa</h2>
        <p className="mb-4 text-xs text-tinta-3">Aparece en el encabezado de los PDF.</p>
        <div className="grid gap-5 sm:grid-cols-2">
          <Campo nombre="nombre" rotulo="Razón social" valor={d.nombre} />
          <Campo nombre="nit" rotulo="NIT" valor={d.nit} />
          <Campo nombre="direccion" rotulo="Dirección" valor={d.direccion} />
          <Campo nombre="telefono" rotulo="Teléfono" valor={d.telefono} />
          <Campo nombre="email" rotulo="Correo" valor={d.email} tipo="email" />
          <Campo nombre="pagina_web" rotulo="Página web" valor={d.pagina_web} />
          <Campo nombre="enviar_a" rotulo="Buzón que recibe las solicitudes del portal" valor={d.enviar_a} tipo="email" />
        </div>
      </section>
      {d.smtp ? (
        <section>
          <h2 className="cifra mb-4 text-xl">Correo saliente (SMTP)</h2>
          <p className="mb-4 text-xs text-tinta-3">Para cambiar el servidor, el puerto, la seguridad o el usuario hay que escribir también la contraseña.</p>
          <div className="grid gap-5 sm:grid-cols-2">
            <Campo nombre="servidor_email" rotulo="Servidor" valor={d.smtp.servidor_email} />
            <Campo nombre="puerto_salida_email" rotulo="Puerto" valor={d.smtp.puerto_salida_email} tipo="number" />
            <label className="block">
              <span className="rotulo">Seguridad</span>
              <select name="ssl_email" defaultValue={String(d.smtp.ssl_email)} className="campo mt-1">
                <option value="1">SSL/TLS</option>
                <option value="0">Sin SSL (STARTTLS)</option>
              </select>
            </label>
            <Campo nombre="usuario_email" rotulo="Usuario SMTP" valor={d.smtp.usuario_email} tipo="email" />
            <Campo
              nombre="password_email"
              rotulo="Contraseña SMTP"
              tipo="password"
              nota={d.smtp.claveEnVariable
                ? "Se usa la de la variable SMTP_PASSWORD del servidor. Escríbala solo para cambiar los demás datos."
                : d.smtp.tieneClave ? "Hay una contraseña guardada. Déjelo vacío para conservarla." : "No hay contraseña guardada."}
            />
          </div>
        </section>
      ) : (
        <p className="text-xs text-tinta-3">El servidor de correo saliente solo lo puede cambiar el superadmin.</p>
      )}
      {estado.error && <p role="alert" className="text-sm text-terracota">{estado.error}</p>}
      {estado.ok && <p role="status" className="text-sm text-verde">{estado.mensaje}</p>}
      <div className="border-t-[1.5px] border-tinta pt-5">
        <button className="boton" disabled={enviando}>{enviando ? "Guardando…" : "Guardar configuración"}</button>
      </div>
    </form>
  );
}
