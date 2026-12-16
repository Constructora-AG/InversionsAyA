"use client";

import { useActionState } from "react";
import { enviarSinReiniciar } from "@/components/enviarSinReiniciar";
import type { EstadoAccion } from "@/components/BotonAccion";
import { GRUPOS_PERMISOS } from "@/lib/admin/permisos-ui";
import { guardarRol } from "./acciones";

export function FormularioRol({ id, nombre, marcados }: { id: number | null; nombre?: string; marcados: string[] }) {
  const [estado, enviar, enviando] = useActionState<EstadoAccion, FormData>(guardarRol.bind(null, id), {});

  return (
    <form action={enviar} onSubmit={enviarSinReiniciar(enviar)} className="max-w-4xl space-y-8" noValidate>
      <label className="block max-w-md">
        <span className="rotulo">Nombre del rol</span>
        <input name="nombre" defaultValue={nombre} required className="campo mt-1" />
      </label>

      <fieldset>
        <legend className="rotulo mb-3">Permisos</legend>
        <div className="grid gap-x-8 gap-y-5 md:grid-cols-2 xl:grid-cols-3">
          {GRUPOS_PERMISOS.map((g) => (
            <div key={g.modulo} className="border-t-[1.5px] border-tinta pt-2">
              <p className="mb-2 text-sm font-semibold">{g.modulo}</p>
              <div className="space-y-1.5">
                {g.permisos.map((p) => (
                  <label key={p.clave} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="permisos" value={p.clave} defaultChecked={marcados.includes(p.clave)} className="accent-verde" />
                    {p.nombre}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-tinta-3">
          «Administrador del sistema» da acceso a Usuarios, Roles, Tasa de usura, Configuración, Bitácora y API keys.
        </p>
      </fieldset>

      {estado.error && <p role="alert" className="text-sm text-terracota">{estado.error}</p>}
      {estado.ok && <p role="status" className="text-sm text-verde">{estado.mensaje}</p>}
      <div className="border-t-[1.5px] border-tinta pt-5">
        <button className="boton" disabled={enviando}>{enviando ? "Guardando…" : id ? "Guardar cambios" : "Crear rol"}</button>
      </div>
    </form>
  );
}
