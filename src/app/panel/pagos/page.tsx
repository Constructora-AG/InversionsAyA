import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db } from "@/lib/db";
import { cop, fecha, hoyBogota } from "@/lib/formato";
import { Encabezado, Paginacion, Vacio } from "@/components/ui";
import { SelectAutoEnvio } from "@/components/SelectAutoEnvio";
import { empresasConCreditos } from "@/lib/empresas-con-creditos";
import { Exportaciones, FormularioExportar } from "../creditos/_compartido/FormularioExportar";
import Form from "next/form";
import { BotonFiltrar } from "@/components/BotonFiltrar";
import { idsResiduales, sinIds } from "@/lib/creditos/saldar";

export const metadata: Metadata = { title: "Pagos" };
const POR_PAGINA = 100;

interface Pago {
  id: number; credito: number; periodo: number; fecha: string; amortizacion_cuota: number; intereses: number;
  capital: number; seguro: number; saldo: number; cliente: string; tipo_cliente: string; id_cliente: string; pagaduria: string;
  /** Número de cuota real (sin contar abonos); null en un abono extraordinario. */
  numero_cuota: number | null; extraordinario: boolean;
}

export default async function Pagos({ searchParams }: { searchParams: Promise<{ desde?: string; hasta?: string; q?: string; pagina?: string; empresa?: string; orden?: string }> }) {
  const u = await exigirUsuario("pago_ver");
  const sp = await searchParams;
  const hoy = hoyBogota();
  const inicioMes = hoy.slice(0, 8) + "01";
  const esFecha = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const desde = esFecha(sp.desde) ? sp.desde! : inicioMes;
  const hasta = esFecha(sp.hasta) ? sp.hasta! : hoy;
  const q = (sp.q ?? "").trim();
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const empresas = await empresasConCreditos();
  const empresa = empresas.some((e) => e.clave === sp.empresa) ? sp.empresa! : "";
  const [tipoEmpresa, idEmpresa] = empresa.split("|");
  // Por defecto del primer crédito al último; "desc" invierte la lista.
  const descendente = sp.orden === "desc";

  // Solo créditos vigentes: activos (estados 2-4) con saldo, igual que el filtro "Activos" de
  // Créditos. Los saldados, en 0 o con residuo (saldo bajo con todas las cuotas pagadas) se ocultan
  // con sus pagos; los residuos se revisan en Créditos → «Saldos residuales».
  const excluir = sinIds(await idsResiduales());
  let vigentesQ = db().from("v_creditos").select("consecutivo").in("estado", [2, 3, 4]).gt("saldo", 0);
  if (excluir) vigentesQ = vigentesQ.not("consecutivo", "in", excluir);
  if (empresa) vigentesQ = vigentesQ.eq("tipo_pagaduria", tipoEmpresa).eq("id_pagaduria", idEmpresa);
  const { data: vigData, error: vigError } = await vigentesQ.limit(10000);
  if (vigError) throw new Error(vigError.message);
  const vigentes = (vigData ?? []).map((c) => Number(c.consecutivo));

  let consulta = db()
    .from("v_pagos")
    .select("id,credito,periodo,fecha,amortizacion_cuota,intereses,capital,seguro,saldo,cliente,tipo_cliente,id_cliente,pagaduria,numero_cuota,extraordinario", { count: "exact" })
    .gt("periodo", 0)
    .gt("amortizacion_cuota", 0)
    .in("credito", vigentes)
    .gte("fecha", desde)
    .lte("fecha", hasta);
  if (empresa) consulta = consulta.eq("tipo_pagaduria", tipoEmpresa).eq("id_pagaduria", idEmpresa);
  if (q) {
    const l = q.replace(/[,()*]/g, " ");
    const f = [`cliente.ilike.*${l}*`, `id_cliente.ilike.*${l}*`, `pagaduria.ilike.*${l}*`];
    if (/^\d+$/.test(l)) f.push(`credito.eq.${l}`);
    consulta = consulta.or(f.join(","));
  }
  const { data, count, error } = vigentes.length === 0
    ? { data: [], count: 0, error: null }
    : await consulta
        // En orden de creación: del primer crédito desembolsado al último, y cada uno por cuota
        // (o al revés si se invirtió la lista).
        .order("credito", { ascending: !descendente })
        .order("periodo", { ascending: !descendente })
        .range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1);
  if (error) throw new Error(error.message);
  const filas = (data ?? []) as Pago[];

  const base = new URLSearchParams({ desde, hasta, ...(empresa && { empresa }), ...(q && { q }), ...(descendente && { orden: "desc" }) });
  const urlInvertida = (() => {
    const p = new URLSearchParams(base);
    if (descendente) p.delete("orden");
    else p.set("orden", "desc");
    return `?${p.toString()}`;
  })();

  // Totales del período completo (no solo de la página)
  let totales = db()
    .from("v_pagos")
    .select("amortizacion_cuota,intereses,capital,seguro")
    .gt("periodo", 0)
    .gt("amortizacion_cuota", 0)
    .in("credito", vigentes)
    .gte("fecha", desde)
    .lte("fecha", hasta);
  if (empresa) totales = totales.eq("tipo_pagaduria", tipoEmpresa).eq("id_pagaduria", idEmpresa);
  const { data: tot } = vigentes.length === 0 ? { data: [] } : await totales.limit(10000);
  const suma = (k: "amortizacion_cuota" | "intereses" | "capital" | "seguro") => (tot ?? []).reduce((a, r) => a + Number(r[k]), 0);

  return (
    <>
      <Encabezado rotulo="Cartera" titulo="Pagos" acciones={u.puede("pago_nuevo") && <Link href="/panel/pagos/importar" className="boton">Importar pagos</Link>}>
        Recaudo de los créditos vigentes (con saldo) en el rango de fechas, del primer crédito desembolsado al último.
        No se muestran los créditos con saldo en cero, saldados o con un residuo de $40.000 o menos con todas las cuotas pagadas (están en Créditos → «Saldos residuales»). Por defecto, el mes en curso.
      </Encabezado>

      <Exportaciones>
        <FormularioExportar accion="/panel/pagos/exportar" titulo="Pagos por pagaduría y rango de fechas" fijos={{ tipo: "fechas" }} botones={[{ etiqueta: "Excel" }]} />
        <FormularioExportar accion="/panel/pagos/exportar" titulo="Liquidación de la próxima cuota por pagaduría (para el descuento de nómina)" fijos={{ tipo: "liquidacion" }}
          pagaduriaObligatoria conFechas={false} botones={[{ etiqueta: "Excel" }]} />
      </Exportaciones>

      <Form action="/panel/pagos" className="mb-8 flex flex-wrap items-end gap-3" role="search">
        <label>
          <span className="rotulo">Desde</span>
          <input type="date" name="desde" defaultValue={desde} className="campo mt-1" />
        </label>
        <label>
          <span className="rotulo">Hasta</span>
          <input type="date" name="hasta" defaultValue={hasta} className="campo mt-1" />
        </label>
        <label className="min-w-56 flex-1">
          <span className="rotulo">Empresa</span>
          <SelectAutoEnvio name="empresa" defaultValue={empresa} className="campo mt-1">
            <option value="">Todas las empresas</option>
            {empresas.map((e) => (
              <option key={e.clave} value={e.clave}>{e.nombre}</option>
            ))}
          </SelectAutoEnvio>
        </label>
        <label className="min-w-56 flex-1">
          <span className="rotulo">Cliente, cédula o crédito</span>
          <input name="q" defaultValue={q} className="campo mt-1" />
        </label>
        {descendente && <input type="hidden" name="orden" value="desc" />}
        <BotonFiltrar>Filtrar</BotonFiltrar>
        <Link href={urlInvertida} className="boton-sec" title="Invertir el orden de la lista">
          {descendente ? "↑ Del primero al último" : "↓ Del último al primero"}
        </Link>
      </Form>

      {!q && (
        <dl className="mb-8 grid grid-cols-2 gap-6 border-y-[1.5px] border-tinta py-4 sm:grid-cols-4">
          <div><dt className="rotulo">Recaudado</dt><dd className="cifra mt-1 text-2xl text-verde">{cop(suma("amortizacion_cuota"))}</dd></div>
          <div><dt className="rotulo">Intereses</dt><dd className="cifra mt-1 text-2xl">{cop(suma("intereses"))}</dd></div>
          <div><dt className="rotulo">Capital</dt><dd className="cifra mt-1 text-2xl">{cop(suma("capital"))}</dd></div>
          <div><dt className="rotulo">Seguro</dt><dd className="cifra mt-1 text-2xl">{cop(suma("seguro"))}</dd></div>
        </dl>
      )}

      {filas.length === 0 ? (
        <Vacio>No hay pagos de créditos vigentes en ese rango.</Vacio>
      ) : (
        <div className="overflow-x-auto">
          <table className="tabla">
            <thead>
              <tr>
                <th>Crédito</th>
                <th>Fecha</th>
                <th>Cliente</th>
                <th className="num">Cuota</th>
                <th className="num">Valor</th>
                <th className="num">Intereses</th>
                <th className="num">Capital</th>
                <th className="num">Saldo</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((p) => (
                <tr key={p.id}>
                  <td><Link className="enlace font-mono text-xs" href={`/panel/creditos/${p.credito}`}>#{p.credito}</Link></td>
                  <td className="whitespace-nowrap">{fecha(p.fecha)}</td>
                  <td>
                    {p.cliente}
                    <span className="block text-xs text-tinta-3">{p.tipo_cliente} {p.id_cliente} · {p.pagaduria}</span>
                  </td>
                  <td className="num text-xs">{p.extraordinario ? <span className="font-semibold uppercase tracking-wide text-ocre">Extra.</span> : p.numero_cuota}</td>
                  <td className="num font-semibold">{cop(p.amortizacion_cuota)}</td>
                  <td className="num">{cop(p.intereses)}</td>
                  <td className="num">{cop(p.capital)}</td>
                  <td className="num">{cop(p.saldo)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Paginacion pagina={pagina} total={count ?? 0} porPagina={POR_PAGINA} base={base} />
    </>
  );
}
