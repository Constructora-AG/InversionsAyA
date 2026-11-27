import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db } from "@/lib/db";
import { cop, fecha } from "@/lib/formato";
import { Encabezado, Paginacion, Sello, Vacio } from "@/components/ui";

export const metadata: Metadata = { title: "Clientes" };
const POR_PAGINA = 50;
const FILTROS = [
  { id: "todos", nombre: "Todos" },
  { id: "con-credito", nombre: "Con crédito" },
  { id: "morosos", nombre: "Morosos" },
  { id: "retirados", nombre: "Retirados" },
] as const;

interface Cliente {
  tipo: string; id: string; nombre: string; telefono: string; email: string; pagaduria: string; cargo: string;
  ingreso_promedio: number; fecha_ingreso: string | null; retirado: number; moroso: number; con_credito: number;
}

export default async function Clientes({ searchParams }: { searchParams: Promise<{ q?: string; filtro?: string; pagina?: string }> }) {
  await exigirUsuario("cliente_ver");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const filtro = FILTROS.some((f) => f.id === sp.filtro) ? sp.filtro! : "todos";
  const pagina = Math.max(1, Number(sp.pagina) || 1);

  let consulta = db()
    .from("v_clientes")
    .select("tipo,id,nombre,telefono,email,pagaduria,cargo,ingreso_promedio,fecha_ingreso,retirado,moroso,con_credito", { count: "exact" });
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

  return (
    <>
      <Encabezado rotulo="Maestros" titulo="Clientes">
        Empleados de las pagadurías con convenio.
      </Encabezado>

      <form className="mb-6 flex flex-wrap items-end gap-3" role="search">
        <input type="hidden" name="filtro" value={filtro} />
        <label className="min-w-64 flex-1">
          <span className="rotulo">Buscar</span>
          <input name="q" defaultValue={q} placeholder="Nombre, cédula, pagaduría o cargo" className="campo mt-1" />
        </label>
        <button className="boton-sec">Buscar</button>
      </form>

      <nav aria-label="Filtrar" className="mb-4 flex flex-wrap gap-1 border-b border-filete">
        {FILTROS.map((f) => (
          <Link
            key={f.id}
            href={`?${new URLSearchParams({ ...(q && { q }), filtro: f.id })}`}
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
                    <Link href={`/panel/creditos?q=${encodeURIComponent(c.id)}&estado=todos`} className="hover:underline">{c.nombre}</Link>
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
      <Paginacion pagina={pagina} total={count ?? 0} porPagina={POR_PAGINA} base={new URLSearchParams({ ...(q && { q }), filtro })} />
    </>
  );
}
