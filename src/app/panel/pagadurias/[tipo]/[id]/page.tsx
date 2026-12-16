import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { num } from "@/lib/formato";
import { Aviso, Encabezado, Sello } from "@/components/ui";
import { BotonAccion } from "@/components/BotonAccion";
import { eliminarPagaduria, modificarPagaduria } from "../../acciones";
import { FormularioPagaduria } from "../../FormularioPagaduria";

export const metadata: Metadata = { title: "Pagaduría" };

interface Pagaduria {
  tipo: string; id: string; nombre: string; direccion: string; telefono: string; email: string; ciudad: string;
  activo: number; clientes: number; morosos: number; con_credito: number; dias_gracia_mora: number | null;
}

export default async function EditarPagaduria({
  params,
  searchParams,
}: {
  params: Promise<{ tipo: string; id: string }>;
  searchParams: Promise<{ ok?: string }>;
}) {
  const u = await exigirUsuario("pagaduria_ver");
  const p = await params;
  const { ok: creada } = await searchParams;
  const tipo = decodeURIComponent(p.tipo);
  const id = decodeURIComponent(p.id);

  const pag = ok(await db().from("v_pagadurias").select("*").eq("tipo", tipo).eq("id", id).maybeSingle()) as Pagaduria | null;
  if (!pag) notFound();

  const [lineasR, relR] = await Promise.all([
    db().from("lineas_creditos").select("id, nombre, periodicidad, interes").order("nombre"),
    db().from("pagadurias_lineas_credito").select("linea_credito").eq("tipo_pagaduria", tipo).eq("id_pagaduria", id),
  ]);
  const lineas = ok(lineasR) as { id: number; nombre: string; periodicidad: number; interes: number }[];
  const habilitadas = (ok(relR) as { linea_credito: number }[]).map((r) => r.linea_credito);
  const puedeEditar = u.puede("pagaduria_edicion");

  return (
    <>
      <p className="mb-3 text-sm"><Link href="/panel/pagadurias" className="enlace">← Pagadurías</Link></p>
      <Encabezado
        rotulo={`${pag.tipo} ${pag.id}`}
        titulo={pag.nombre}
        acciones={Number(pag.activo) === 1 ? <Sello tono="verde">Activa</Sello> : <Sello tono="gris">Inactiva</Sello>}
      >
        <Link className="enlace" href={`/panel/clientes?pagaduria=${encodeURIComponent(`${pag.tipo}|${pag.id}`)}`}>
          {num(pag.clientes)} clientes activos
        </Link>{" "}
        · {num(pag.con_credito)} con crédito · {num(pag.morosos)} morosos
      </Encabezado>

      {creada && <div className="mb-8"><Aviso tono="verde">La pagaduría ha sido insertada exitosamente.</Aviso></div>}

      <div className="grid grid-cols-1 gap-12 xl:grid-cols-[1fr_20rem]">
        <FormularioPagaduria
          accion={modificarPagaduria}
          lineas={lineas}
          nuevo={false}
          soloLectura={!puedeEditar}
          valores={{
            tipo: pag.tipo, id: pag.id, nombre: pag.nombre, direccion: pag.direccion, telefono: pag.telefono,
            email: pag.email, ciudad: pag.ciudad, activo: Number(pag.activo), diasGraciaMora: pag.dias_gracia_mora, lineas: habilitadas,
          }}
        />
        {u.puede("pagaduria_eliminacion") && (
          <aside>
            <div className="border border-filete p-5">
              <p className="mb-3 text-xs text-tinta-3">
                Solo se puede eliminar una pagaduría sin clientes ni solicitudes. Para dejar de usarla, márquela como inactiva.
              </p>
              <BotonAccion
                accion={eliminarPagaduria.bind(null, pag.tipo, pag.id)}
                etiqueta="Eliminar pagaduría"
                variante="peligro"
                confirmar={`¿Eliminar la pagaduría ${pag.nombre}?`}
              />
            </div>
          </aside>
        )}
      </div>
    </>
  );
}
