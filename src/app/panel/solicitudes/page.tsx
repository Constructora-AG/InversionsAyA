import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db } from "@/lib/db";
import { cop, ESTADOS_SOLICITUD, fecha, PERIODICIDAD } from "@/lib/formato";
import { Encabezado, Paginacion, Sello, Vacio } from "@/components/ui";
import { Exportaciones, FormularioExportar } from "../creditos/_compartido/FormularioExportar";
import Form from "next/form";
import { BotonFiltrar } from "@/components/BotonFiltrar";

export const metadata: Metadata = { title: "Solicitudes" };
const POR_PAGINA = 50;
const FILTROS = [
  { id: "pendientes", nombre: "Por revisar", estados: [0, 3] },
  { id: "aprobadas", nombre: "Aprobadas", estados: [1] },
  { id: "rechazadas", nombre: "Rechazadas", estados: [2] },
  { id: "anuladas", nombre: "Anuladas", estados: [4] },
  { id: "todas", nombre: "Todas", estados: [] as number[] },
];

interface Solicitud {
  consecutivo: number; estado: number; fecha_solicitud: string; cliente: string; tipo_cliente: string; id_cliente: string;
  pagaduria: string; linea: string; monto_solicitado: number; valor_cuota: number; tiempo_meses: number; periodicidad: number; credito: number | null;
}

export default async function Solicitudes({ searchParams }: { searchParams: Promise<{ q?: string; estado?: string; pagina?: string }> }) {
  const u = await exigirUsuario("solicitud_ver");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const filtro = FILTROS.find((f) => f.id === sp.estado) ?? FILTROS[4];
  const pagina = Math.max(1, Number(sp.pagina) || 1);

  let consulta = db()
    .from("v_solicitudes")
    .select("consecutivo,estado,fecha_solicitud,cliente,tipo_cliente,id_cliente,pagaduria,linea,monto_solicitado,valor_cuota,tiempo_meses,periodicidad,credito", { count: "exact" });
  if (filtro.estados.length) consulta = consulta.in("estado", filtro.estados);
  if (q) {
    const l = q.replace(/[,()*]/g, " ");
    const f = [`cliente.ilike.*${l}*`, `id_cliente.ilike.*${l}*`, `pagaduria.ilike.*${l}*`];
    if (/^\d+$/.test(l)) f.push(`consecutivo.eq.${l}`);
    consulta = consulta.or(f.join(","));
  }
  const { data, count, error } = await consulta.order("consecutivo", { ascending: false }).range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1);
  if (error) throw new Error(error.message);
  const filas = (data ?? []) as Solicitud[];

  return (
    <>
      <Encabezado
        rotulo="Originación"
        titulo="Solicitudes"
        acciones={u.puede("solicitud_nuevo") && <Link href="/panel/solicitudes/nueva" className="boton">Nueva solicitud</Link>}
      >
        Solicitudes de crédito registradas por los analistas.
      </Encabezado>

      <Exportaciones>
        <FormularioExportar accion="/panel/solicitudes/exportar" titulo="Solicitudes por pagaduría y fecha de solicitud"
          botones={[{ etiqueta: "PDF", nombre: "formato", valor: "pdf" }, { etiqueta: "Excel", nombre: "formato", valor: "xlsx" }]} />
      </Exportaciones>

      <Form action="/panel/solicitudes" className="mb-6 flex flex-wrap items-end gap-3" role="search">
        <input type="hidden" name="estado" value={filtro.id} />
        <label className="min-w-64 flex-1">
          <span className="rotulo">Buscar</span>
          <input name="q" defaultValue={q} placeholder="Cliente, cédula, pagaduría o número" className="campo mt-1" />
        </label>
        <BotonFiltrar>Buscar</BotonFiltrar>
      </Form>

      <nav aria-label="Filtrar por estado" className="mb-4 flex flex-wrap gap-1 border-b border-filete">
        {FILTROS.map((f) => (
          <Link
            key={f.id}
            href={`?${new URLSearchParams({ ...(q && { q }), estado: f.id })}`}
            aria-current={f.id === filtro.id ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${f.id === filtro.id ? "border-verde font-semibold" : "border-transparent text-tinta-3 hover:text-tinta"}`}
          >
            {f.nombre}
          </Link>
        ))}
      </nav>

      {filas.length === 0 ? (
        <Vacio>No hay solicitudes con esos criterios.</Vacio>
      ) : (
        <div className="overflow-x-auto">
          <table className="tabla">
            <thead>
              <tr>
                <th>N.º</th>
                <th>Fecha</th>
                <th>Cliente</th>
                <th>Línea</th>
                <th className="num">Monto</th>
                <th className="num">Cuota</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((s) => {
                const est = ESTADOS_SOLICITUD[s.estado];
                return (
                  <tr key={s.consecutivo}>
                    <td><Link className="enlace font-mono text-xs" href={`/panel/solicitudes/${s.consecutivo}`}>#{s.consecutivo}</Link></td>
                    <td className="whitespace-nowrap">{fecha(s.fecha_solicitud)}</td>
                    <td>
                      {s.cliente}
                      <span className="block text-xs text-tinta-3">{s.tipo_cliente} {s.id_cliente} · {s.pagaduria}</span>
                    </td>
                    <td className="text-xs">
                      {s.linea}
                      <span className="block text-tinta-3">{s.tiempo_meses} cuotas · {PERIODICIDAD[s.periodicidad]}</span>
                    </td>
                    <td className="num">{cop(s.monto_solicitado)}</td>
                    <td className="num">{cop(s.valor_cuota)}</td>
                    <td className="whitespace-nowrap">
                      <Sello tono={est?.tono ?? "gris"}>{est?.nombre ?? s.estado}</Sello>
                      {s.credito && (
                        <Link href={`/panel/creditos/${s.credito}`} className="enlace ml-2 text-xs">crédito #{s.credito}</Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Paginacion pagina={pagina} total={count ?? 0} porPagina={POR_PAGINA} base={new URLSearchParams({ ...(q && { q }), estado: filtro.id })} />
    </>
  );
}
