import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { num } from "@/lib/formato";
import { rutaClave } from "@/lib/maestros/consultas";
import { usuraVigente } from "@/lib/maestros/usura";
import { Aviso, Encabezado } from "@/components/ui";
import { BotonAccion } from "@/components/BotonAccion";
import { eliminarLinea, modificarLinea } from "../acciones";
import { FormularioLinea, type ValoresLinea } from "../FormularioLinea";

export const metadata: Metadata = { title: "Línea de crédito" };

export default async function EditarLinea({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const u = await exigirUsuario("linea_credito_ver");
  const id = Number((await params).id);
  const { ok: creada } = await searchParams;
  if (!Number.isInteger(id)) notFound();

  const l = ok(await db().from("lineas_creditos").select("*").eq("id", id).maybeSingle()) as (ValoresLinea & { id: number }) | null;
  if (!l) notFound();

  const [relR, solR, usura] = await Promise.all([
    db().from("pagadurias_lineas_credito").select("tipo_pagaduria, id_pagaduria").eq("linea_credito", id),
    db().from("solicitudes").select("consecutivo", { count: "exact", head: true }).eq("linea_credito", id),
    usuraVigente(),
  ]);
  const rel = ok(relR) as { tipo_pagaduria: string; id_pagaduria: string }[];
  const pags = rel.length
    ? (ok(await db().from("pagadurias").select("tipo, id, nombre").in("id", rel.map((r) => r.id_pagaduria))) as { tipo: string; id: string; nombre: string }[])
        .filter((p) => rel.some((r) => r.tipo_pagaduria === p.tipo && r.id_pagaduria === p.id))
    : [];
  const solicitudes = solR.count ?? 0;

  return (
    <>
      <p className="mb-3 text-sm"><Link href="/panel/lineas" className="enlace">← Líneas de crédito</Link></p>
      <Encabezado rotulo={`Línea #${l.id}`} titulo={l.nombre}>
        Usada en {num(solicitudes)} solicitud(es) · habilitada en {pags.length} pagaduría(s)
      </Encabezado>

      {creada && <div className="mb-8"><Aviso tono="verde">La línea de crédito ha sido insertada exitosamente. Habilítela en las pagadurías que corresponda.</Aviso></div>}

      <div className="grid gap-12 xl:grid-cols-[1fr_20rem]">
        <FormularioLinea
          accion={modificarLinea.bind(null, l.id)}
          usura={usura}
          nuevo={false}
          soloLectura={!u.puede("linea_credito_edicion")}
          valores={{
            nombre: l.nombre, interes: Number(l.interes), fianza: Number(l.fianza), corretaje: Number(l.corretaje),
            corretaje_anual: Number(l.corretaje_anual), seguro: Number(l.seguro), cobro_seguro: Number(l.cobro_seguro),
            minimo_prestamo: Number(l.minimo_prestamo), maximo_prestamo: Number(l.maximo_prestamo),
            plazo_minimo: Number(l.plazo_minimo), plazo_maximo: Number(l.plazo_maximo),
            periodicidad: Number(l.periodicidad), directo: Number(l.directo),
          }}
        />
        <aside className="space-y-6">
          <section>
            <h2 className="cifra mb-3 text-xl">Pagadurías</h2>
            {pags.length === 0 ? (
              <p className="text-sm text-tinta-3">No está habilitada en ninguna pagaduría.</p>
            ) : (
              <ul className="divide-y divide-filete border-y border-filete text-sm">
                {pags.map((p) => (
                  <li key={`${p.tipo}-${p.id}`} className="py-2">
                    <Link className="enlace" href={rutaClave("/panel/pagadurias", p.tipo, p.id)}>{p.nombre}</Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {u.puede("linea_credito_eliminacion") && l.id !== 1 && (
            <div className="border border-filete p-5">
              <p className="mb-3 text-xs text-tinta-3">
                Solo se puede eliminar una línea que no se haya usado en solicitudes. Se quitará de las pagadurías que la tengan habilitada.
              </p>
              <BotonAccion
                accion={eliminarLinea.bind(null, l.id)}
                etiqueta="Eliminar línea"
                variante="peligro"
                confirmar={`¿Eliminar la línea «${l.nombre}»?`}
              />
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
