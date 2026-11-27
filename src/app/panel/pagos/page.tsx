import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db } from "@/lib/db";
import { cop, fecha, hoyBogota } from "@/lib/formato";
import { Encabezado, Paginacion, Vacio } from "@/components/ui";
import { SelectAutoEnvio } from "@/components/SelectAutoEnvio";
import { empresasConCreditos } from "@/lib/empresas-con-creditos";
import { Exportaciones, FormularioExportar } from "../creditos/_compartido/FormularioExportar";

export const metadata: Metadata = { title: "Pagos" };
const POR_PAGINA = 100;

interface Pago {
  id: number; credito: number; periodo: number; fecha: string; amortizacion_cuota: number; intereses: number;
  capital: number; seguro: number; saldo: number; cliente: string; tipo_cliente: string; id_cliente: string; pagaduria: string;
}

export default async function Pagos({ searchParams }: { searchParams: Promise<{ desde?: string; hasta?: string; q?: string; pagina?: string; empresa?: string }> }) {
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

  let consulta = db()
    .from("v_pagos")
    .select("id,credito,periodo,fecha,amortizacion_cuota,intereses,capital,seguro,saldo,cliente,tipo_cliente,id_cliente,pagaduria", { count: "exact" })
    .gt("periodo", 0)
    .gt("amortizacion_cuota", 0)
    .gte("fecha", desde)
    .lte("fecha", hasta);
  if (empresa) consulta = consulta.eq("tipo_pagaduria", tipoEmpresa).eq("id_pagaduria", idEmpresa);
  if (q) {
    const l = q.replace(/[,()*]/g, " ");
    const f = [`cliente.ilike.*${l}*`, `id_cliente.ilike.*${l}*`, `pagaduria.ilike.*${l}*`];
    if (/^\d+$/.test(l)) f.push(`credito.eq.${l}`);
    consulta = consulta.or(f.join(","));
  }
  const { data, count, error } = await consulta
    // En orden de creación: del primer crédito desembolsado al último, y cada uno por cuota.
    .order("credito", { ascending: true })
    .order("periodo", { ascending: true })
    .range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1);
  if (error) throw new Error(error.message);
  const filas = (data ?? []) as Pago[];

  // Totales del período completo (no solo de la página)
  let totales = db()
    .from("v_pagos")
    .select("amortizacion_cuota,intereses,capital,seguro")
    .gt("periodo", 0)
    .gt("amortizacion_cuota", 0)
    .gte("fecha", desde)
    .lte("fecha", hasta);
  if (empresa) totales = totales.eq("tipo_pagaduria", tipoEmpresa).eq("id_pagaduria", idEmpresa);
  const { data: tot } = await totales.limit(10000);
  const suma = (k: "amortizacion_cuota" | "intereses" | "capital" | "seguro") => (tot ?? []).reduce((a, r) => a + Number(r[k]), 0);

  return (
    <>
      <Encabezado rotulo="Cartera" titulo="Pagos" acciones={u.puede("pago_nuevo") && <Link href="/panel/pagos/importar" className="boton">Importar pagos</Link>}>
        Recaudo registrado en el rango de fechas, del primer crédito desembolsado al último. Por defecto, el mes en curso.
      </Encabezado>

      <Exportaciones>
        <FormularioExportar accion="/panel/pagos/exportar" titulo="Pagos por pagaduría y rango de fechas" fijos={{ tipo: "fechas" }} botones={[{ etiqueta: "Excel" }]} />
        <FormularioExportar accion="/panel/pagos/exportar" titulo="Liquidación de la próxima cuota por pagaduría (para el descuento de nómina)" fijos={{ tipo: "liquidacion" }}
          pagaduriaObligatoria conFechas={false} botones={[{ etiqueta: "Excel" }]} />
      </Exportaciones>

      <form className="mb-8 flex flex-wrap items-end gap-3" role="search">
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
        <button className="boton-sec">Filtrar</button>
      </form>

      {!q && (
        <dl className="mb-8 grid grid-cols-2 gap-6 border-y-[1.5px] border-tinta py-4 sm:grid-cols-4">
          <div><dt className="rotulo">Recaudado</dt><dd className="cifra mt-1 text-2xl text-verde">{cop(suma("amortizacion_cuota"))}</dd></div>
          <div><dt className="rotulo">Intereses</dt><dd className="cifra mt-1 text-2xl">{cop(suma("intereses"))}</dd></div>
          <div><dt className="rotulo">Capital</dt><dd className="cifra mt-1 text-2xl">{cop(suma("capital"))}</dd></div>
          <div><dt className="rotulo">Seguro</dt><dd className="cifra mt-1 text-2xl">{cop(suma("seguro"))}</dd></div>
        </dl>
      )}

      {filas.length === 0 ? (
        <Vacio>No hay pagos en ese rango.</Vacio>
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
                  <td className="num text-xs">{p.periodo}</td>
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
      <Paginacion pagina={pagina} total={count ?? 0} porPagina={POR_PAGINA} base={new URLSearchParams({ desde, hasta, ...(empresa && { empresa }), ...(q && { q }) })} />
    </>
  );
}
