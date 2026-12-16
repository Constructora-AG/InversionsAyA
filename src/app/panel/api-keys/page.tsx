import type { Metadata } from "next";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { fechaHoraBogota } from "@/lib/admin/comun";
import { RECURSOS_API } from "@/lib/admin/recursos-api";
import { Encabezado, Sello, Vacio } from "@/components/ui";
import { BotonAccion } from "@/components/BotonAccion";
import { EditorScopes, FormularioNuevaKey } from "./Formularios";
import { cambiarEstadoKey, eliminarKey } from "./acciones";

export const metadata: Metadata = { title: "API keys" };

interface Key {
  id: number; nombre: string; descripcion: string | null; api_key_prefix: string | null; scopes: string | null;
  activo: boolean; creado_por: string | null; creado_en: string; ultimo_uso: string | null;
}

const etiquetas = new Map<string, string>(RECURSOS_API.map((r) => [r.id, r.etiqueta]));

export default async function ApiKeys() {
  await exigirUsuario("admin");
  const keys = ok(
    await db().from("api_keys").select("id, nombre, descripcion, api_key_prefix, scopes, activo, creado_por, creado_en, ultimo_uso").order("creado_en", { ascending: false }),
  ) as Key[];

  return (
    <>
      <Encabezado rotulo="Administración" titulo="API keys">
        Llaves de acceso de solo lectura a la API v2 (integraciones y asistentes de IA).
      </Encabezado>

      <div className="mb-12"><FormularioNuevaKey /></div>

      {keys.length === 0 ? (
        <Vacio>No hay API keys.</Vacio>
      ) : (
        <ul className="space-y-4">
          {keys.map((k) => {
            const scopes = (k.scopes ?? "").trim();
            return (
              <li key={k.id} className="border border-filete p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="font-semibold">{k.nombre}</p>
                    {k.descripcion && <p className="text-sm text-tinta-2">{k.descripcion}</p>}
                    <p className="mt-1 font-mono text-xs text-tinta-3">{k.api_key_prefix ?? "????"}…</p>
                    <p className="mt-1 text-xs text-tinta-3">
                      Creada por {k.creado_por ?? "—"} el {fechaHoraBogota(k.creado_en)} · último uso {k.ultimo_uso ? fechaHoraBogota(k.ultimo_uso) : "nunca"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Sello tono={k.activo ? "verde" : "gris"}>{k.activo ? "Activa" : "Inactiva"}</Sello>
                  </div>
                </div>
                <p className="mt-3 text-sm">
                  <span className="rotulo mr-2">Acceso</span>
                  {scopes === "*" ? "Todos los recursos" : !scopes ? "Ninguno" : scopes.split(",").map((s) => etiquetas.get(s) ?? s).join(", ")}
                </p>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm text-verde underline underline-offset-4">Cambiar acceso</summary>
                  <EditorScopes id={k.id} scopes={scopes} />
                </details>
                <div className="mt-4 grid max-w-md grid-cols-2 gap-3">
                  <BotonAccion accion={cambiarEstadoKey.bind(null, k.id, !k.activo)} etiqueta={k.activo ? "Desactivar" : "Activar"} variante="secundario" />
                  <BotonAccion accion={eliminarKey.bind(null, k.id)} etiqueta="Eliminar" variante="peligro" confirmar={`¿Eliminar la API key «${k.nombre}»? Las integraciones que la usen dejarán de funcionar.`} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
