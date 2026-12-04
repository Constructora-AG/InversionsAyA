import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db } from "@/lib/db";
import { cop, fecha } from "@/lib/formato";
import { pagaduriasOpciones, partirClave, rutaClave } from "@/lib/maestros/consultas";
import { Aviso, Encabezado, Paginacion, Sello, Vacio } from "@/components/ui";
import { BuscarClienteLista } from "./BuscarClienteLista";
import Form from "next/form";
import { BotonFiltrar } from "@/components/BotonFiltrar";

export const metadata: Metadata = { title: "Clientes" };
const POR_PAGINA = 50;
const FILTROS = [
  { id: "todos", nombre: "Todos" },
  { id: "activos", nombre: "No retirados" },
  { id: "con-credito", nombre: "Con crédito" },
  { id: "morosos", nombre: "Morosos" },
  { id: "retirados", nombre: "Retirados" },
] as const;

interface Cliente {
  tipo: string; id: string; nombre: string; telefono: string; email: string; pagaduria: string; cargo: string;
  ingreso_promedio: number; fecha_ingreso: string | null; retirado: number; moroso: number; con_credito: number;
}

export default async function Clientes({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; filtro?: string; pagina?: string; pagaduria?: string; ok?: string }>;
}) {
  const u = await exigirUsuario("cliente_ver");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const filtro = FILTROS.some((f) => f.id === sp.filtro) ? sp.filtro! : "todos";
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const pag = partirClave(sp.pagaduria);
  const pagadurias = await pagaduriasOpciones();

  let consulta = db()
    .from("v_clientes")
    .select("tipo,id,nombre,telefono,email,pagaduria,cargo,ingreso_promedio,fecha_ingreso,retirado,moroso,con_credito", { count: "exact" });
  if (pag) consulta = consulta.eq("tipo_pagaduria", pag.tipo).eq("id_pagaduria", pag.id);
  if (filtro === "activos") consulta = consulta.eq("retirado", 0);
  if (filtro === "con-credito") consulta = consulta.eq("con_credito", 1);
  if (filtro === "morosos") consulta = consulta.eq("moroso", 1);
  if (filtro === "retirados") consulta = consulta.eq("retirado", 1);
  if (q) {
    const l = q.replace(/[,()*]/g, " ");
    consulta = consulta.or(`nombre.ilike.*${l}*,id.ilike.*${l}*,pagaduria.ilike.*${l}*,cargo.ilike.*${l}*`);
  }
  const { data, count, error } = await consulta.order("nombre").range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1);
  if (error) throw new Error(error.message);
  const filas = (data ?? []) as Cliente[];

  const base = { ...(q && { q }), ...(sp.pagaduria && pag && { pagaduria: sp.pagaduria }) };
  const exportar = (formato: string) => `/panel/clientes/exportar?${new URLSearchParams({ formato, ...(sp.pagaduria && pag && { pagaduria: sp.pagaduria }) })}`;

  return (
    <>
      <Encabezado
        rotulo="Maestros"
        titulo="Clientes"
        acciones={
          <>
            <a href={exportar("xlsx")} download className="boton-sec">Excel</a>
            <a href={exportar("pdf")} target="_blank" rel="noopener" className="boton-sec">PDF</a>
            {u.puede("cliente_nuevo") && (
              <>
                <Link href={`/panel/clientes/importar${pag ? `?pagaduria=${encodeURIComponent(sp.pagaduria!)}` : ""}`} className="boton-sec">Importar</Link>
                <Link href={`/panel/clientes/nuevo${pag ? `?pagaduria=${encodeURIComponent(sp.pagaduria!)}` : ""}`} className="boton">Nuevo cliente</Link>
              </>
            )}
          </>
        }
      >
        Empleados de las pagadurías con convenio.
      </Encabezado>

      {sp.ok && <div className="mb-6"><Aviso tono="verde">{sp.ok}</Aviso></div>}

      <Form action="/panel/clientes" className="mb-6 flex flex-wrap items-end gap-3" role="search">
        <input type="hidden" name="filtro" value={filtro} />
        <label className="min-w-56 flex-1">
          <span className="rotulo">Pagaduría</span>
          <select name="pagaduria" defaultValue={pag ? sp.pagaduria : ""} className="campo mt-1">
            <option value="">Todas</option>
            {pagadurias.map((p) => (
              <option key={`${p.tipo}|${p.id}`} value={`${p.tipo}|${p.id}`}>{p.nombre}</option>
            ))}
          </select>
        </label>
        <div className="min-w-64 flex-1">
          <BuscarClienteLista inicial={q} />
        </div>
        <BotonFiltrar>Buscar</BotonFiltrar>
      </Form>

      <nav aria-label="Filtrar" className="mb-4 flex flex-wrap gap-1 border-b border-filete">
        {FILTROS.map((f) => (
          <Link
            key={f.id}
            href={`?${new URLSearchParams({ ...base, filtro: f.id })}`}
            aria-current={f.id === filtro ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${f.id === filtro ? "border-verde font-semibold" : "border-transparent text-tinta-3 hover:text-tinta"}`}
          >
            {f.nombre}
          </Link>
        ))}
      </nav>

      {filas.length === 0 ? (
        <Vacio>No hay clientes con esos criterios.</Vacio>
      ) : (
        <div className="overflow-x-auto">
          <table className="tabla">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Pagaduría</th>
                <th>Ingreso</th>
                <th className="num">Ingreso promedio</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((c) => (
                <tr key={`${c.tipo}-${c.id}`}>
                  <td>
                    <Link href={rutaClave("/panel/clientes", c.tipo, c.id)} className="hover:underline">{c.nombre}</Link>
                    <span className="block text-xs text-tinta-3">
                      {c.tipo} {c.id}
                      {c.telefono && c.telefono !== "0" ? ` · ${c.telefono}` : ""}
                    </span>
                  </td>
                  <td className="text-sm">
                    {c.pagaduria}
                    <span className="block text-xs text-tinta-3">{c.cargo}</span>
                  </td>
                  <td className="whitespace-nowrap text-xs">{fecha(c.fecha_ingreso)}</td>
                  <td className="num">{cop(c.ingreso_promedio)}</td>
                  <td className="space-x-1 whitespace-nowrap">
                    {c.retirado === 1 && <Sello tono="gris">Retirado</Sello>}
                    {c.moroso === 1 && <Sello tono="terracota">Moroso</Sello>}
                    {c.con_credito === 1 && <Sello tono="verde">Con crédito</Sello>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Paginacion pagina={pagina} total={count ?? 0} porPagina={POR_PAGINA} base={new URLSearchParams({ ...base, filtro })} />
    </>
  );
}
