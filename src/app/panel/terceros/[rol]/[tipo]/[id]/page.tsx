import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { esRolTercero, ROLES_TERCERO } from "@/lib/maestros/terceros";
import { Encabezado, Sello } from "@/components/ui";
import { BotonAccion } from "@/components/BotonAccion";
import { eliminarTercero, modificarTercero } from "../../../acciones";
import { FormularioTercero } from "../../../FormularioTercero";

export const metadata: Metadata = { title: "Tercero" };

export default async function EditarTercero({ params }: { params: Promise<{ rol: string; tipo: string; id: string }> }) {
  const u = await exigirUsuario("tercero_ver");
  const p = await params;
  if (!esRolTercero(p.rol)) notFound();
  const rol = p.rol;
  const tipo = decodeURIComponent(p.tipo);
  const id = decodeURIComponent(p.id);

  const t = ok(
    await db().from(`terceros_${rol}`).select("tipo, id, activo, terceros(nombre, direccion, telefono, email)").eq("tipo", tipo).eq("id", id).maybeSingle(),
  ) as { tipo: string; id: string; activo: number; terceros: { nombre: string; direccion: string; telefono: string; email: string } | null } | null;
  if (!t) notFound();

  const usos = await db().from("solicitudes").select("consecutivo", { count: "exact", head: true }).eq(`tipo_${rol}`, tipo).eq(`id_${rol}`, id);

  return (
    <>
      <p className="mb-3 text-sm"><Link href={`/panel/terceros?rol=${rol}`} className="enlace">← Terceros</Link></p>
      <Encabezado
        rotulo={`${ROLES_TERCERO[rol].nombre} · ${t.tipo} ${t.id}`}
        titulo={t.terceros?.nombre ?? t.id}
        acciones={Number(t.activo) === 1 ? <Sello tono="verde">Activo</Sello> : <Sello tono="gris">Inactivo</Sello>}
      >
        Asociado a {usos.count ?? 0} solicitud(es).
      </Encabezado>

      <div className="grid grid-cols-1 gap-12 xl:grid-cols-[1fr_20rem]">
        <FormularioTercero
          accion={modificarTercero.bind(null, rol)}
          nuevo={false}
          rol={rol}
          soloLectura={!u.puede("tercero_edicion")}
          valores={{
            tipo: t.tipo, id: t.id, nombre: t.terceros?.nombre ?? "", direccion: t.terceros?.direccion ?? "",
            telefono: t.terceros?.telefono ?? "", email: t.terceros?.email ?? "", activo: Number(t.activo),
          }}
        />
        {u.puede("tercero_eliminacion") && (
          <aside>
            <div className="border border-filete p-5">
              <p className="mb-3 text-xs text-tinta-3">
                Quita el tercero de {ROLES_TERCERO[rol].plural.toLowerCase()}. Solo es posible si no está asociado a solicitudes; sus datos generales se conservan.
              </p>
              <BotonAccion
                accion={eliminarTercero.bind(null, rol, t.tipo, t.id)}
                etiqueta="Eliminar tercero"
                variante="peligro"
                confirmar={`¿Eliminar a ${t.terceros?.nombre ?? t.id} de ${ROLES_TERCERO[rol].plural.toLowerCase()}?`}
              />
            </div>
          </aside>
        )}
      </div>
    </>
  );
}
