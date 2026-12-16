import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db } from "@/lib/db";
import { cop, fecha, hoyBogota } from "@/lib/formato";
import { Encabezado, Paginacion, Sello, Vacio } from "@/components/ui";
import { SelectAutoEnvio } from "@/components/SelectAutoEnvio";
import { empresasConCreditos } from "@/lib/empresas-con-creditos";
import { Exportaciones, FormularioExportar } from "../creditos/_compartido/FormularioExportar";
import Form from "next/form";
import { BotonFiltrar } from "@/components/BotonFiltrar";
import { idsResiduales, sinIds } from "@/lib/creditos/saldar";
import { sinAbonos } from "@/lib/creditos/abonos";

export const metadata: Metadata = { title: "Pagos" };
const POR_PAGINA = 50;

/** Crédito vigente: una fila por crédito, del primero al último. */
interface Credito {
  consecutivo: number; cliente: string; tipo_cliente: string; id_cliente: string; pagaduria: string; linea: string;
  saldo: number; fecha_ultimo_pago: string | null; dias_sin_pago: number | null; en_mora: boolean; dias_mora: number | null;
  periodo_ultimo_pago: number | null; tiempo_meses: number; abonos_extraordinarios: number;
}

/** Pago del rango de fechas, que se ve al abrir el crédito. */
interface Pago {
  id: number; credito: number; periodo: number; fecha: string; amortizacion_cuota: number; intereses: number;
  capital: number; seguro: number; saldo: number;
  /** Número de cuota real (sin contar abonos); null en un abono extraordinario. */
  numero_cuota: number | null; extraordinario: boolean;
}

/** Columnas del resumen de cada crédito (encabezado y filas comparten la grilla). */
const GRILLA = "grid grid-cols-[5rem_minmax(12rem,1fr)_10rem_6rem_9rem_11rem] items-center gap-x-4";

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
  // Por defecto del primer crédito al último (orden de creación); "desc" invierte la lista.
  const descendente = sp.orden === "desc";

  // Solo créditos vigentes: activos (estados 2-4) con saldo, igual que el filtro "Activos" de
  // Créditos. Los saldados, en 0 o con residuo (saldo bajo con todas las cuotas pagadas) se ocultan;
  // los residuos se revisan en Créditos → «Saldos residuales».
  const excluir = sinIds(await idsResiduales());
  const vigentesBase = () => {
    let c = db().from("v_creditos").select("consecutivo").in("estado", [2, 3, 4]).gt("saldo", 0);
    if (excluir) c = c.not("consecutivo", "in", excluir);
    if (empresa) c = c.eq("tipo_pagaduria", tipoEmpresa).eq("id_pagaduria", idEmpresa);
    return c;
  };

  // Lista: todos los créditos vigentes, tengan o no pagos en el rango.
  let lista = db()
    .from("v_creditos")
    .select(
      "consecutivo,cliente,tipo_cliente,id_cliente,pagaduria,linea,saldo,fecha_ultimo_pago,dias_sin_pago,en_mora,dias_mora,periodo_ultimo_pago,tiempo_meses,abonos_extraordinarios",
      { count: "exact" },
    )
    .in("estado", [2, 3, 4])
    .gt("saldo", 0);
  if (excluir) lista = lista.not("consecutivo", "in", excluir);
  if (empresa) lista = lista.eq("tipo_pagaduria", tipoEmpresa).eq("id_pagaduria", idEmpresa);
  if (q) {
    const l = q.replace(/[,()*]/g, " ");
    const f = [`cliente.ilike.*${l}*`, `id_cliente.ilike.*${l}*`, `pagaduria.ilike.*${l}*`];
    if (/^\d+$/.test(l)) f.push(`consecutivo.eq.${l}`);
    lista = lista.or(f.join(","));
  }
  const { data, count, error } = await lista
    .order("consecutivo", { ascending: !descendente })
    .range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1);
  if (error) throw new Error(error.message);
  const creditos = (data ?? []) as Credito[];

  // Pagos del rango de los créditos de esta página, agrupados por crédito y en orden de cuota.
  const ids = creditos.map((c) => c.consecutivo);
  const porCredito = new Map<number, Pago[]>();
  if (ids.length) {
    const { data: pagos, error: errPagos } = await db()
      .from("v_pagos")
      .select("id,credito,periodo,fecha,amortizacion_cuota,intereses,capital,seguro,saldo,numero_cuota,extraordinario")
      .in("credito", ids)
      .gt("periodo", 0)
      .gt("amortizacion_cuota", 0)
      .gte("fecha", desde)
      .lte("fecha", hasta)
      .order("credito")
      .order("periodo")
      .limit(10000);
    if (errPagos) throw new Error(errPagos.message);
    for (const p of (pagos ?? []) as Pago[]) {
      if (!porCredito.has(p.credito)) porCredito.set(p.credito, []);
      porCredito.get(p.credito)!.push(p);
    }
  }

  const base = new URLSearchParams({ desde, hasta, ...(empresa && { empresa }), ...(q && { q }), ...(descendente && { orden: "desc" }) });
  const urlInvertida = (() => {
    const p = new URLSearchParams(base);
    if (descendente) p.delete("orden");
    else p.set("orden", "desc");
    return `?${p.toString()}`;
  })();

  // Totales del rango para todos los créditos vigentes (no solo los de la página).
  const { data: vigData, error: vigError } = await vigentesBase().limit(10000);
  if (vigError) throw new Error(vigError.message);
  const vigentes = (vigData ?? []).map((c) => Number(c.consecutivo));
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
        Créditos vigentes (con saldo) del primero al último, en orden de creación, con su último pago, cuotas pagadas y saldo.
        Abra un crédito para ver sus pagos en el rango de fechas (por defecto, el mes en curso). No se muestran los créditos con saldo en cero,
        saldados o con un residuo de $40.000 o menos con todas las cuotas pagadas (están en Créditos → «Saldos residuales»).
      </Encabezado>

      <Exportaciones>
        <FormularioExportar accion="/panel/pagos/exportar" titulo="Pagos por pagaduría y rango de fechas" fijos={{ tipo: "fechas" }} botones={[{ etiqueta: "Excel" }]} />
        <FormularioExportar accion="/panel/pagos/exportar" titulo="Liquidación de la próxima cuota por pagaduría (para el descuento de nómina)" fijos={{ tipo: "liquidacion" }}
          pagaduriaObligatoria conFechas={false} botones={[{ etiqueta: "Excel" }]} />
      </Exportaciones>

      <Form action="/panel/pagos" className="mb-8 flex flex-wrap items-end gap-3" role="search">
        <label>
          <span className="rotulo">Pagos desde</span>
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
          <div><dt className="rotulo">Recaudado en el rango</dt><dd className="cifra mt-1 text-2xl text-verde">{cop(suma("amortizacion_cuota"))}</dd></div>
          <div><dt className="rotulo">Intereses</dt><dd className="cifra mt-1 text-2xl">{cop(suma("intereses"))}</dd></div>
          <div><dt className="rotulo">Capital</dt><dd className="cifra mt-1 text-2xl">{cop(suma("capital"))}</dd></div>
          <div><dt className="rotulo">Seguro</dt><dd className="cifra mt-1 text-2xl">{cop(suma("seguro"))}</dd></div>
        </dl>
      )}

      {creditos.length === 0 ? (
        <Vacio>No hay créditos vigentes con esos filtros.</Vacio>
      ) : (
        <div className="overflow-x-auto">
          <div className="lista-ancha min-w-[52rem] text-sm">
            <div className={`${GRILLA} border-b-[1.5px] border-tinta px-3 pb-2`}>
              <span className="rotulo">Crédito</span>
              <span className="rotulo">Cliente</span>
              <span className="rotulo">Último pago</span>
              <span className="rotulo text-right">Cuotas</span>
              <span className="rotulo text-right">Saldo</span>
              <span className="rotulo text-right">Pagos en el rango</span>
            </div>
            {creditos.map((c) => {
              const pagos = porCredito.get(c.consecutivo) ?? [];
              const totalRango = pagos.reduce((a, p) => a + Number(p.amortizacion_cuota), 0);
              const resumen = (
                <>
                  <Link className="enlace font-mono text-xs" href={`/panel/creditos/${c.consecutivo}`}>#{c.consecutivo}</Link>
                  <span>
                    {c.cliente}
                    <span className="block text-xs text-tinta-3">{c.tipo_cliente} {c.id_cliente} · {c.pagaduria}</span>
                  </span>
                  <span className="whitespace-nowrap">
                    {c.fecha_ultimo_pago ? fecha(c.fecha_ultimo_pago) : "—"}
                    {c.en_mora ? (
                      <span className="block"><Sello tono="terracota">En mora · {c.dias_mora} días</Sello></span>
                    ) : c.dias_sin_pago !== null ? (
                      <span className="block text-xs text-tinta-3">hace {c.dias_sin_pago} días</span>
                    ) : null}
                  </span>
                  <span className="num text-right text-xs">
                    {sinAbonos(c.periodo_ultimo_pago, c.abonos_extraordinarios)}/{sinAbonos(c.tiempo_meses, c.abonos_extraordinarios)}
                  </span>
                  <span className="num text-right font-semibold">{cop(c.saldo)}</span>
                  <span className="text-right text-xs">
                    {pagos.length ? (
                      <>
                        <span className="font-semibold text-verde">{cop(totalRango)}</span>
                        <span className="block text-tinta-3">
                          {pagos.length} {pagos.length === 1 ? "pago" : "pagos"} <span className="group-open:hidden">· ver ▾</span><span className="hidden group-open:inline">· ocultar ▴</span>
                        </span>
                      </>
                    ) : (
                      <span className="text-tinta-3">Sin pagos</span>
                    )}
                  </span>
                </>
              );
              return pagos.length ? (
                <details key={c.consecutivo} className="group border-b border-filete open:bg-hoja">
                  <summary className={`${GRILLA} cursor-pointer list-none px-3 py-2 hover:bg-hoja [&::-webkit-details-marker]:hidden`}>{resumen}</summary>
                  <div className="px-3 pb-4 pl-24">
                    <table className="tabla">
                      <thead>
                        <tr>
                          <th className="num">Cuota</th>
                          <th>Fecha</th>
                          <th className="num">Valor</th>
                          <th className="num">Intereses</th>
                          <th className="num">Seguro</th>
                          <th className="num">Capital</th>
                          <th className="num">Saldo</th>
                          <th><span className="sr-only">Comprobante</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {pagos.map((p) => (
                          <tr key={p.id}>
                            <td className="num text-xs">{p.extraordinario ? <span className="font-semibold uppercase tracking-wide text-ocre">Extra.</span> : p.numero_cuota}</td>
                            <td className="whitespace-nowrap">{fecha(p.fecha)}</td>
                            <td className="num font-semibold">{cop(p.amortizacion_cuota)}</td>
                            <td className="num">{cop(p.intereses)}</td>
                            <td className="num">{cop(p.seguro)}</td>
                            <td className="num">{cop(p.capital)}</td>
                            <td className="num">{cop(p.saldo)}</td>
                            <td className="text-xs"><a className="enlace" href={`/panel/pagos/${p.id}/comprobante`} target="_blank" rel="noopener">Comprobante</a></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              ) : (
                <div key={c.consecutivo} className={`${GRILLA} border-b border-filete px-3 py-2`}>{resumen}</div>
              );
            })}
          </div>
        </div>
      )}
      <Paginacion pagina={pagina} total={count ?? 0} porPagina={POR_PAGINA} base={base} />
    </>
  );
}
