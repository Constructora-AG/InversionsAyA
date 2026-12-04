import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { num } from "@/lib/formato";
import { rutaClave } from "@/lib/maestros/consultas";
import { Aviso, Encabezado, Sello, Vacio } from "@/components/ui";
import Form from "next/form";
import { BotonFiltrar } from "@/components/BotonFiltrar";

export const metadata: Metadata = { title: "Pagadurías" };

interface Pagaduria {
  tipo: string; id: string; nombre: string; ciudad: string; telefono: string; email: string; activo: number;
  clientes: number; morosos: number; con_credito: number; lineas: number;
}

export default async function Pagadurias({ searchParams }: { searchParams: Promise<{ q?: string; ok?: string }> }) {
  const u = await exigirUsuario("pagaduria_ver");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();

  let consulta = db().from("v_pagadurias").select("tipo,id,nombre,ciudad,telefono,email,activo,clientes,morosos,con_credito,lineas");
  if (q) {
    const l = q.replace(/[,()*]/g, " ");
    consulta = consulta.or(`nombre.ilike.*${l}*,id.ilike.*${l}*,ciudad.ilike.*${l}*`);
  }
  const filas = ok(await consulta.order("nombre")) as Pagaduria[];

  return (
    <>
      <Encabezado
        rotulo="Maestros"
        titulo="Pagadurías"
        acciones={
          <>
            <a href="/panel/pagadurias/exportar?formato=xlsx" download className="boton-sec">Excel</a>
            <a href="/panel/pagadurias/exportar?formato=pdf" target="_blank" rel="noopener" className="boton-sec">PDF</a>
            {u.puede("pagaduria_nuevo") && <Link href="/panel/pagadurias/nueva" className="boton">Nueva pagaduría</Link>}
          </>
        }
      >
        Entidades empleadoras con convenio de libranza y las líneas de crédito que pueden usar sus empleados.
      </Encabezado>

      {sp.ok && <div className="mb-6"><Aviso tono="verde">{sp.ok}</Aviso></div>}

      <Form action="/panel/pagadurias" className="mb-6 flex flex-wrap items-end gap-3" role="search">
        <label className="min-w-64 flex-1">
          <span className="rotulo">Buscar</span>
          <input name="q" defaultValue={q} placeholder="Nombre, NIT o ciudad" className="campo mt-1" />
        </label>
        <BotonFiltrar>Buscar</BotonFiltrar>
      </Form>

      {filas.length === 0 ? (
        <Vacio>No hay pagadurías con esos criterios.</Vacio>
      ) : (
        <div className="overflow-x-auto">
          <table className="tabla">
            <thead>
              <tr>
                <th>Pagaduría</th>
                <th>Contacto</th>
                <th className="num">Clientes</th>
                <th className="num">Con crédito</th>
                <th className="num">Morosos</th>
                <th className="num">Líneas</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((p) => (
                <tr key={`${p.tipo}-${p.id}`}>
                  <td>
                    <Link href={rutaClave("/panel/pagadurias", p.tipo, p.id)} className="hover:underline">{p.nombre}</Link>
                    <span className="block text-xs text-tinta-3">{p.tipo} {p.id}</span>
                  </td>
                  <td className="text-xs text-tinta-2">
                    {[p.ciudad, p.telefono].filter(Boolean).join(" · ") || "—"}
                    {p.email && <span className="block">{p.email}</span>}
                  </td>
                  <td className="num">
                    <Link className="enlace" href={`/panel/clientes?pagaduria=${encodeURIComponent(`${p.tipo}|${p.id}`)}`}>{num(p.clientes)}</Link>
                  </td>
                  <td className="num">{num(p.con_credito)}</td>
                  <td className={`num ${Number(p.morosos) > 0 ? "text-terracota" : ""}`}>{num(p.morosos)}</td>
                  <td className="num">{num(p.lineas)}</td>
                  <td>{Number(p.activo) === 1 ? <Sello tono="verde">Activa</Sello> : <Sello tono="gris">Inactiva</Sello>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-tinta-3">Los conteos de clientes excluyen a los retirados.</p>
        </div>
      )}
    </>
  );
}
