import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db } from "@/lib/db";
import { cop, ESTADOS_CREDITO, fecha, PERIODICIDAD } from "@/lib/formato";
import { Encabezado, Paginacion, Sello, Vacio } from "@/components/ui";
import { BotonAccion } from "@/components/BotonAccion";
import { hoyBogota } from "@/lib/formato";
import { Exportaciones, FormularioExportar } from "./_compartido/FormularioExportar";
import { actualizarMorosos } from "./[id]/acciones";

export const metadata: Metadata = { title: "Créditos" };

const POR_PAGINA = 50;
const FILTROS = [
  { id: "activos", nombre: "Activos" },
  { id: "mora", nombre: "En mora" },
  { id: "por-desembolsar", nombre: "Por desembolsar" },
  { id: "terminados", nombre: "Terminados" },
  { id: "todos", nombre: "Todos" },
] as const;

interface Fila {
  consecutivo: number; estado: number; cliente: string; tipo_cliente: string; id_cliente: string;
  pagaduria: string; linea: string; monto_solicitado: number; valor_cuota: number; saldo: number | null;
  fecha_desembolso: string | null; fecha_ultimo_pago: string | null; dias_sin_pago: number | null;
  en_mora: boolean; periodicidad: number; tiempo_meses: number; periodo_ultimo_pago: number | null;
}

export default async function Creditos({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; estado?: string; pagina?: string }>;
}) {
  const u = await exigirUsuario("credito_ver");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const estado = FILTROS.some((f) => f.id === sp.estado) ? sp.estado! : "activos";
  const pagina = Math.max(1, Number(sp.pagina) || 1);

  let consulta = db()
    .from("v_creditos")
    .select(
      "consecutivo,estado,cliente,tipo_cliente,id_cliente,pagaduria,linea,monto_solicitado,valor_cuota,saldo,fecha_desembolso,fecha_ultimo_pago,dias_sin_pago,en_mora,periodicidad,tiempo_meses,periodo_ultimo_pago",
      { count: "exact" },
    );

  if (estado === "activos") consulta = consulta.in("estado", [2, 3, 4]).gt("saldo", 0);
  if (estado === "mora") consulta = consulta.eq("en_mora", true);
  if (estado === "por-desembolsar") consulta = consulta.in("estado", [0, 1]);
  if (estado === "terminados") consulta = consulta.eq("estado", 5);

  if (q) {
    const limpio = q.replace(/[,()*]/g, " ");
    const filtros = [`cliente.ilike.*${limpio}*`, `id_cliente.ilike.*${limpio}*`, `pagaduria.ilike.*${limpio}*`];
    if (/^\d+$/.test(limpio)) filtros.push(`consecutivo.eq.${limpio}`);
    consulta = consulta.or(filtros.join(","));
  }

  const orden = estado === "mora" ? "dias_sin_pago" : "consecutivo";
  const { data, count, error } = await consulta
    .order(orden, { ascending: false })
    .range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1);
  if (error) throw new Error(error.message);
  const filas = (data ?? []) as Fila[];

  const base = new URLSearchParams({ ...(q && { q }), estado });

  return (
    <>
      <Encabezado rotulo="Cartera" titulo="Créditos">
        Créditos originados desde solicitudes aprobadas, con su saldo al último pago.
      </Encabezado>

      <Exportaciones>
        <FormularioExportar accion="/panel/creditos/exportar" titulo="Créditos por pagaduría y fecha del crédito" fijos={{ tipo: "todos" }}
          botones={[{ etiqueta: "PDF", nombre: "formato", valor: "pdf" }, { etiqueta: "Excel", nombre: "formato", valor: "xlsx" }]} />
        <FormularioExportar accion="/panel/creditos/exportar" titulo="Salidas (desembolsos con terceros, banco e IVA del corretaje)" fijos={{ tipo: "salidas" }}
          conPagaduria={false} botones={[{ etiqueta: "Excel" }]} />
        <FormularioExportar accion="/panel/creditos/exportar" titulo="Cartera por edades a una fecha de corte" fijos={{ tipo: "cartera" }} conPagaduria={false}
          extra={<label><span className="rotulo">Fecha de corte</span><input type="date" name="fecha_cartera" defaultValue={hoyBogota()} className="campo mt-1" /></label>}
          botones={[{ etiqueta: "Excel" }]} />
        {u.esAdmin && (
          <div className="flex flex-wrap items-center gap-3 border-t border-filete pt-3">
            <p className="flex-1 text-sm"><strong>Actualizar morosos.</strong> Recalcula la marca de mora de todos los clientes con créditos activos.</p>
            <div className="w-56"><BotonAccion accion={actualizarMorosos} etiqueta="Actualizar morosos" variante="secundario" /></div>
          </div>
        )}
      </Exportaciones>

      <form className="mb-6 flex flex-wrap items-end gap-3" role="search">
        <input type="hidden" name="estado" value={estado} />
        <label className="min-w-64 flex-1">
          <span className="rotulo">Buscar</span>
          <input name="q" defaultValue={q} placeholder="Cliente, cédula, pagaduría o número" className="campo mt-1" />
        </label>
        <button className="boton-sec">Buscar</button>
      </form>

      <nav aria-label="Filtrar por estado" className="mb-4 flex flex-wrap gap-1 border-b border-filete">
        {FILTROS.map((f) => {
          const activo = f.id === estado;
          const href = `?${new URLSearchParams({ ...(q && { q }), estado: f.id })}`;
          return (
            <Link
              key={f.id}
              href={href}
              aria-current={activo ? "page" : undefined}
              className={`-mb-px border-b-2 px-3 py-2 text-sm ${activo ? "border-verde font-semibold text-tinta" : "border-transparent text-tinta-3 hover:text-tinta"}`}
            >
              {f.nombre}
            </Link>
          );
        })}
      </nav>

      {filas.length === 0 ? (
        <Vacio>No hay créditos con esos criterios.</Vacio>
      ) : (
        <div className="overflow-x-auto">
          <table className="tabla">
            <thead>
              <tr>
                <th>N.º</th>
                <th>Cliente</th>
                <th>Línea</th>
                <th>Estado</th>
                <th className="num">Cuota</th>
                <th className="num">Avance</th>
                <th>Último pago</th>
                <th className="num">Saldo</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((c) => {
                const est = ESTADOS_CREDITO[c.estado];
                return (
                  <tr key={c.consecutivo}>
                    <td>
                      <Link className="enlace font-mono text-xs" href={`/panel/creditos/${c.consecutivo}`}>
                        #{c.consecutivo}
                      </Link>
                    </td>
                    <td>
                      <Link href={`/panel/creditos/${c.consecutivo}`} className="hover:underline">
                        {c.cliente}
                      </Link>
                      <span className="block text-xs text-tinta-3">
                        {c.tipo_cliente} {c.id_cliente} · {c.pagaduria}
                      </span>
                    </td>
                    <td className="text-xs">
                      {c.linea}
                      <span className="block text-tinta-3">{PERIODICIDAD[c.periodicidad]}</span>
                    </td>
                    <td>
                      <Sello tono={c.en_mora ? "terracota" : est?.tono ?? "gris"}>{c.en_mora ? "En mora" : est?.nombre ?? c.estado}</Sello>
                    </td>
                    <td className="num">{cop(c.valor_cuota)}</td>
                    <td className="num text-xs text-tinta-2">
                      {c.periodo_ultimo_pago ?? 0}/{c.tiempo_meses}
                    </td>
                    <td className="whitespace-nowrap text-xs">
                      {fecha(c.fecha_ultimo_pago)}
                      {c.dias_sin_pago !== null && c.estado >= 2 && c.estado <= 4 && (
                        <span className={`block ${c.en_mora ? "text-terracota" : "text-tinta-3"}`}>hace {c.dias_sin_pago} días</span>
                      )}
                    </td>
                    <td className="num font-semibold">{c.saldo !== null ? cop(c.saldo) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Paginacion pagina={pagina} total={count ?? 0} porPagina={POR_PAGINA} base={base} />
    </>
  );
}
