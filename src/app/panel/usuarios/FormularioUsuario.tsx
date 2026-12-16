"use client";

import { useActionState } from "react";
import { enviarSinReiniciar, useVaciarContrasenas } from "@/components/enviarSinReiniciar";
import type { EstadoAccion } from "@/components/BotonAccion";
import { guardarUsuario } from "./acciones";

interface Props {
  original: string | null;
  datos?: { usuario: string; nombre: string; email: string; activo: number };
  roles: { id: number; nombre: string; administrador: number }[];
  rolesUsuario: number[];
  esSuperadmin?: boolean;
  /** Es la cuenta de quien la edita: la contraseña se cambia en su perfil. */
  propio?: boolean;
}

export function FormularioUsuario({ original, datos, roles, rolesUsuario, esSuperadmin, propio }: Props) {
  const [estado, enviar, enviando] = useActionState<EstadoAccion, FormData>(guardarUsuario.bind(null, original), {});
  const formulario = useVaciarContrasenas(estado);

  return (
    <form ref={formulario} action={enviar} onSubmit={enviarSinReiniciar(enviar)} className="max-w-3xl space-y-8" noValidate>
      <section className="grid gap-5 sm:grid-cols-2">
        <label>
          <span className="rotulo">Usuario</span>
          {original ? (
            <input value={original} disabled className="campo mt-1 opacity-70" />
          ) : (
            <input name="usuario" required autoComplete="off" pattern="[A-Za-z0-9._-]{3,50}" className="campo mt-1" />
          )}
          {!original && <span className="mt-1 block text-xs text-tinta-3">Letras, números, punto, guion o guion bajo. No se puede cambiar después.</span>}
        </label>
        <label>
          <span className="rotulo">Nombre completo</span>
          <input name="nombre" defaultValue={datos?.nombre} required className="campo mt-1" />
        </label>
        <label>
          <span className="rotulo">Correo electrónico</span>
          <input name="email" type="email" defaultValue={datos?.email} required className="campo mt-1" />
        </label>
        <label>
          <span className="rotulo">Estado</span>
          <select name="activo" defaultValue={String(datos?.activo ?? 1)} className="campo mt-1">
            <option value="1">Activo</option>
            <option value="0">Inactivo</option>
          </select>
        </label>
      </section>

      {propio ? (
        <label className="block max-w-md">
          <span className="rotulo">Su contraseña actual</span>
          <input name="contrasena_actual" type="password" autoComplete="current-password" className="campo mt-1" />
          <span className="mt-1 block text-xs text-tinta-3">Solo si cambia su correo. La contraseña se cambia en «Mi perfil».</span>
        </label>
      ) : (
        <section className="grid gap-5 sm:grid-cols-2">
          <label>
            <span className="rotulo">{original ? "Nueva contraseña (opcional)" : "Contraseña"}</span>
            <input name="contrasena" type="password" autoComplete="new-password" required={!original} className="campo mt-1" />
            <span className="mt-1 block text-xs text-tinta-3">Mínimo 8 caracteres, con letras y números.{original ? " Déjela vacía para no cambiarla." : ""}</span>
          </label>
          <label>
            <span className="rotulo">Confirmar contraseña</span>
            <input name="confirmacion" type="password" autoComplete="new-password" className="campo mt-1" />
          </label>
        </section>
      )}

      {esSuperadmin ? (
        <p className="text-sm text-tinta-3">El superadmin tiene todos los permisos; sus roles no se modifican.</p>
      ) : (
        <fieldset>
          <legend className="rotulo mb-2">Roles</legend>
          {roles.length === 0 ? (
            <p className="text-sm text-tinta-3">No hay roles creados.</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {roles.map((r) => (
                <label key={r.id} className="flex items-center gap-2 border border-filete bg-hoja px-3 py-2 text-sm">
                  <input type="checkbox" name="roles" value={r.id} defaultChecked={rolesUsuario.includes(r.id)} className="accent-verde" />
                  {r.nombre}
                  {r.administrador === 1 && <span className="ml-auto text-[0.625rem] font-semibold uppercase tracking-wider text-verde">admin</span>}
                </label>
              ))}
            </div>
          )}
        </fieldset>
      )}

      {estado.error && <p role="alert" className="text-sm text-terracota">{estado.error}</p>}
      {estado.ok && <p role="status" className="text-sm text-verde">{estado.mensaje}</p>}
      <div className="border-t-[1.5px] border-tinta pt-5">
        <button className="boton" disabled={enviando}>{enviando ? "Guardando…" : original ? "Guardar cambios" : "Crear usuario"}</button>
      </div>
    </form>
  );
}
