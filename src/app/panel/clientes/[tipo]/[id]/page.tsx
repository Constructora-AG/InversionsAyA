import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { pagaduriasOpciones } from "@/lib/maestros/consultas";
import { cop, ESTADOS_CREDITO, ESTADOS_SOLICITUD, fecha } from "@/lib/formato";
import { Encabezado, Sello } from "@/components/ui";
import { BotonAccion } from "@/components/BotonAccion";
import { eliminarCliente, modificarCliente } from "../../acciones";
import { FormularioCliente } from "../../FormularioCliente";

export const metadata: Metadata = { title: "Cliente" };

interface Cliente {
  tipo: string; id: string; nombre: string; direccion: string; telefono: string; email: string;
  tipo_pagaduria: string; id_pagaduria: string; pagaduria: string; cargo: string; ingreso_promedio: number;
  fecha_ingreso: string | null; retirado: number; moroso: number; con_credito: number;
}

export default async function EditarCliente({ params }: { params: Promise<{ tipo: string; id: string }> }) {
  const u = await exigirUsuario("cliente_ver");
  const p = await params;
  const tipo = decodeURIComponent(p.tipo);
  const id = decodeURIComponent(p.id);

  const c = ok(await db().from("v_clientes").select("*").eq("tipo", tipo).eq("id", id).maybeSingle()) as Cliente | null;
  if (!c) notFound();

  const [pagadurias, solicitudesR] = await Promise.all([
    pagaduriasOpciones(),
    db().from("v_solicitudes").select("consecutivo, estado, fecha_solicitud, linea, monto_solicitado, credito").eq("tipo_cliente", tipo).eq("id_cliente", id).order("consecutivo", { ascending: false }),
  ]);
  const solicitudes = ok(solicitudesR) as { consecutivo: number; estado: number; fecha_solicitud: string; linea: string; monto_solicitado: number; credito: number | null }[];
  const creditos = solicitudes.filter((s) => s.credito).map((s) => s.credito!) ;
  const estadosCredito = creditos.length
    ? (ok(await db().from("creditos").select("consecutivo, estado").in("consecutivo", creditos)) as { consecutivo: number; estado: number }[])
    : [];
  const estadoDe = (n: number) => estadosCredito.find((x) => x.consecutivo === n)?.estado;
  const puedeEditar = u.puede("cliente_edicion");

  return (
    <>
      <p className="mb-3 text-sm"><Link href="/panel/clientes" className="enlace">← Clientes</Link></p>
      <Encabezado
        rotulo={`${c.tipo} ${c.id} · ${c.pagaduria}`}
        titulo={c.nombre}
        acciones={
          <>
            {c.retirado === 1 && <Sello tono="gris">Retirado</Sello>}
            {c.moroso === 1 && <Sello tono="terracota">Moroso</Sello>}
            {c.con_credito === 1 && <Sello tono="verde">Con crédito</Sello>}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-12 xl:grid-cols-[1fr_22rem]">
        <div>
          {puedeEditar ? (
            <FormularioCliente
              accion={modificarCliente}
              pagadurias={pagadurias}
              nuevo={false}
              valores={{
                id: c.id, nombre: c.nombre, direccion: c.direccion, telefono: c.telefono, email: c.email,
                pagaduria: `${c.tipo_pagaduria}|${c.id_pagaduria}`, cargo: c.cargo,
                ingreso_promedio: Number(c.ingreso_promedio), fecha_ingreso: c.fecha_ingreso, retirado: c.retirado,
              }}
            />
          ) : (
            <dl className="grid max-w-2xl grid-cols-2 gap-5 text-sm">
              <div><dt className="rotulo">Cargo</dt><dd>{c.cargo}</dd></div>
              <div><dt className="rotulo">Ingreso promedio</dt><dd>{cop(c.ingreso_promedio)}</dd></div>
              <div><dt className="rotulo">Fecha de ingreso</dt><dd>{fecha(c.fecha_ingreso)}</dd></div>
              <div><dt className="rotulo">Teléfono</dt><dd>{c.telefono === "0" ? "—" : c.telefono || "—"}</dd></div>
              <div><dt className="rotulo">Correo</dt><dd>{c.email || "—"}</dd></div>
              <div><dt className="rotulo">Dirección</dt><dd>{c.direccion || "—"}</dd></div>
            </dl>
          )}
        </div>

        <aside className="space-y-8">
          <section aria-labelledby="t-hist">
            <h2 id="t-hist" className="cifra mb-3 text-xl">Solicitudes y créditos</h2>
            {solicitudes.length === 0 ? (
              <p className="text-sm text-tinta-3">Sin solicitudes registradas.</p>
            ) : (
              <ul className="divide-y divide-filete border-y border-filete text-sm">
                {solicitudes.map((s) => {
                  const ec = s.credito ? estadoDe(s.credito) : undefined;
                  return (
                    <li key={s.consecutivo} className="py-2.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <Link href={`/panel/solicitudes/${s.consecutivo}`} className="enlace font-mono text-xs">Solicitud #{s.consecutivo}</Link>
                        <span className="tabular-nums">{cop(s.monto_solicitado)}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-tinta-3">{fecha(s.fecha_solicitud)} · {s.linea}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <Sello tono={ESTADOS_SOLICITUD[s.estado]?.tono ?? "gris"}>{ESTADOS_SOLICITUD[s.estado]?.nombre}</Sello>
                        {s.credito && (
                          <Link href={`/panel/creditos/${s.credito}`} className="enlace text-xs">
                            Crédito #{s.credito}{ec !== undefined ? ` · ${ESTADOS_CREDITO[ec]?.nombre}` : ""}
                          </Link>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {u.puede("cliente_eliminacion") && (
            <section className="border border-filete p-5">
              <p className="mb-3 text-xs text-tinta-3">
                Solo se puede eliminar un cliente que no tenga solicitudes. Sus datos como tercero se conservan.
              </p>
              <BotonAccion
                accion={eliminarCliente.bind(null, c.tipo, c.id)}
                etiqueta="Eliminar cliente"
                variante="peligro"
                confirmar={`¿Eliminar al cliente ${c.nombre} (${c.id})?`}
              />
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
