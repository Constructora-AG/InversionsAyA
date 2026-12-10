import type { Metadata } from "next";
import { sinAbonos } from "@/lib/creditos/abonos";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { cop, ESTADOS_CREDITO, fecha, PERIODICIDAD } from "@/lib/formato";
import { Encabezado, Paginacion, Sello, Vacio } from "@/components/ui";
import { BotonAccion } from "@/components/BotonAccion";
import { hoyBogota } from "@/lib/formato";
import { SelectAutoEnvio } from "@/components/SelectAutoEnvio";
import { empresasConCreditos } from "@/lib/empresas-con-creditos";
import { Exportaciones, FormularioExportar } from "./_compartido/FormularioExportar";
import { actualizarMorosos, saldarResidualesAccion } from "./[id]/acciones";
import { ESTADO_SALDADO, SALDO_RESIDUAL_MAXIMO } from "@/lib/creditos/saldado";
import { residuales, sinIds } from "@/lib/creditos/saldar";
import Form from "next/form";
import { BotonFiltrar } from "@/components/BotonFiltrar";

export const metadata: Metadata = { title: "Créditos" };

const POR_PAGINA = 50;
const FILTROS = [
  { id: "todos", nombre: "Todos" },
  { id: "activos", nombre: "Activos" },
  { id: "mora", nombre: "En mora" },
  { id: "por-desembolsar", nombre: "Por desembolsar" },
  { id: "terminados", nombre: "Terminados" },
  { id: "saldados", nombre: "Saldados" },
  { id: "residuales", nombre: "Saldos residuales" },
] as const;

interface Fila {
  consecutivo: number; fecha: string; estado: number; cliente: string; tipo_cliente: string; id_cliente: string;
  pagaduria: string; linea: string; monto_solicitado: number; valor_cuota: number; saldo: number | null;
  fecha_desembolso: string | null; fecha_ultimo_pago: string | null; dias_sin_pago: number | null;
  en_mora: boolean; periodicidad: number; tiempo_meses: number; periodo_ultimo_pago: number | null; abonos_extraordinarios: number;
}

export default async function Creditos({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; estado?: string; pagina?: string; mes?: string; empresa?: string }>;
}) {
  const u = await exigirUsuario("credito_ver");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const estado = FILTROS.some((f) => f.id === sp.estado) ? sp.estado! : "todos";
  const pagina = Math.max(1, Number(sp.pagina) || 1);

  // Mes de creación del crédito: por defecto el mes en curso; "todos" quita el filtro.
  const hoy = hoyBogota();
  const mesActual = hoy.slice(0, 7);
  const [primero, empresas] = await Promise.all([
    db().from("creditos").select("fecha").order("fecha").limit(1),
    empresasConCreditos(),
  ]);
  const primerMes = String((ok(primero) as { fecha: string }[])[0]?.fecha ?? hoy).slice(0, 7);
  const meses: string[] = [];
  for (let [a, m] = mesActual.split("-").map(Number); ; ) {
    const ym = `${a}-${String(m).padStart(2, "0")}`;
    if (ym < primerMes) break;
    meses.push(ym);
    if (--m === 0) [a, m] = [a - 1, 12];
  }
  const todosLosMeses = estado === "residuales" || estado === "saldados";
  const mes = sp.mes === "todos" || (!sp.mes && todosLosMeses) ? "todos" : meses.includes(sp.mes ?? "") ? sp.mes! : mesActual;
  const nombreMes = (ym: string) => {
    const t = new Date(`${ym}-15T12:00:00Z`).toLocaleDateString("es-CO", { month: "long", year: "numeric", timeZone: "UTC" });
    return t.charAt(0).toUpperCase() + t.slice(1);
  };

  const empresa = empresas.some((e) => e.clave === sp.empresa) ? sp.empresa! : "";

  let consulta = db()
    .from("v_creditos")
    .select(
      "consecutivo,fecha,estado,cliente,tipo_cliente,id_cliente,pagaduria,linea,monto_solicitado,valor_cuota,saldo,fecha_desembolso,fecha_ultimo_pago,dias_sin_pago,en_mora,periodicidad,tiempo_meses,periodo_ultimo_pago,abonos_extraordinarios",
      { count: "exact" },
    );

  // Los residuos (saldo bajo con todas las cuotas pagadas) solo se ven en «Saldos residuales».
  const listaResiduos = await residuales();
  const excluir = sinIds(listaResiduos.map((r) => r.consecutivo));
  if (excluir && (estado === "todos" || estado === "activos" || estado === "mora")) consulta = consulta.not("consecutivo", "in", excluir);
  if (estado === "activos") consulta = consulta.in("estado", [2, 3, 4]).gt("saldo", 0);
  if (estado === "mora") consulta = consulta.eq("en_mora", true);
  if (estado === "residuales") consulta = consulta.in("estado", [2, 3, 4]).gt("saldo", 0).lte("saldo", SALDO_RESIDUAL_MAXIMO);
  if (estado === "saldados") consulta = consulta.eq("estado", ESTADO_SALDADO);
  if (estado === "por-desembolsar") consulta = consulta.in("estado", [0, 1]);
  if (estado === "terminados") consulta = consulta.eq("estado", 5);

  if (mes !== "todos") {
    const [a, m] = mes.split("-").map(Number);
    const siguiente = m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`;
    consulta = consulta.gte("fecha", `${mes}-01`).lt("fecha", siguiente);
  }
  if (empresa) {
    const [tipo, id] = empresa.split("|");
    consulta = consulta.eq("tipo_pagaduria", tipo).eq("id_pagaduria", id);
  }

  let busqueda: string | null = null;
  if (q) {
    const limpio = q.replace(/[,()*]/g, " ");
    const filtros = [`cliente.ilike.*${limpio}*`, `id_cliente.ilike.*${limpio}*`, `pagaduria.ilike.*${limpio}*`];
    if (/^\d+$/.test(limpio)) filtros.push(`consecutivo.eq.${limpio}`);
    busqueda = filtros.join(",");
  }
  if (busqueda) consulta = consulta.or(busqueda);

  // En orden de creación (del primero al último); en mora, los más atrasados primero.
  const { data, count, error } = await (estado === "mora"
    ? consulta.order("dias_sin_pago", { ascending: false })
    : consulta.order("consecutivo", { ascending: true }))
    .range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1);
  if (error) throw new Error(error.message);
  const filas = (data ?? []) as Fila[];

  // Candidatos al saldado automático (solo se consulta en el filtro de residuales).
  const candidatosAlFinal = estado === "residuales" ? listaResiduos.length : 0;

  const filtrosFijos = { ...(q && { q }), mes, ...(empresa && { empresa }) };
  const base = new URLSearchParams({ ...filtrosFijos, estado });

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

      <Form action="/panel/creditos" className="mb-6 flex flex-wrap items-end gap-3" role="search">
        <input type="hidden" name="estado" value={estado} />
        <label className="w-64">
          <span className="rotulo">Mes del crédito</span>
          <SelectAutoEnvio name="mes" defaultValue={mes} className="campo mt-1">
            {meses.map((m) => (
              <option key={m} value={m}>{m === mesActual ? `${nombreMes(m)} (en curso)` : nombreMes(m)}</option>
            ))}
            <option value="todos">Todos los meses</option>
          </SelectAutoEnvio>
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
        <label className="min-w-64 flex-1">
          <span className="rotulo">Buscar</span>
          <input name="q" defaultValue={q} placeholder="Cliente, cédula, pagaduría o número" className="campo mt-1" />
        </label>
        <BotonFiltrar>Buscar</BotonFiltrar>
      </Form>

      <nav aria-label="Filtrar por estado" className="mb-4 flex flex-wrap gap-1 border-b border-filete">
        {FILTROS.map((f) => {
          const activo = f.id === estado;
          // Residuales y saldados suelen ser créditos antiguos: se abren con todos los meses.
          const href = `?${new URLSearchParams({ ...filtrosFijos, ...((f.id === "residuales" || f.id === "saldados") && { mes: "todos" }), estado: f.id })}`;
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

      {estado === "residuales" && (
        <div className="mb-6 space-y-3 border-l-[3px] border-ocre bg-ocre-claro/40 px-4 py-3 text-sm">
          <p>
            Créditos activos con saldo de ${SALDO_RESIDUAL_MAXIMO.toLocaleString("es-CO")} o menos. Los que ya pagaron todas sus cuotas son residuos:
            no aparecen en pagos, informes ni exportaciones y se saldan solos al registrar el último pago. Los demás aún tienen cuotas pendientes
            reales y se siguen cobrando con normalidad.
          </p>
          {candidatosAlFinal > 0 && u.puede("credito_desembolso") && (
            <div className="w-fit">
              <BotonAccion
                accion={saldarResidualesAccion}
                etiqueta={`Saldar ${candidatosAlFinal} ${candidatosAlFinal === 1 ? "crédito" : "créditos"} que ya pagaron todas sus cuotas`}
                variante="secundario"
                confirmar={`Se darán por pagados ${candidatosAlFinal} créditos que ya pagaron todas las cuotas del plan y solo deben un residuo de $${SALDO_RESIDUAL_MAXIMO.toLocaleString("es-CO")} o menos. Dejan de generar intereses y mora, y se puede expedir su paz y salvo. ¿Continuar?`}
              />
            </div>
          )}
        </div>
      )}

      {filas.length === 0 ? (
        <Vacio>
          No hay créditos con esos criterios{mes !== "todos" ? ` en ${nombreMes(mes).toLowerCase()}` : ""}.{" "}
          {mes !== "todos" && <Link className="enlace" href={`?${new URLSearchParams({ ...filtrosFijos, mes: "todos", estado })}`}>Ver todos los meses</Link>}
        </Vacio>
      ) : (
        <div className="overflow-x-auto">
          <table className="tabla">
            <thead>
              <tr>
                <th>N.º</th>
                <th>Fecha</th>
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
                    <td className="whitespace-nowrap text-xs">{fecha(c.fecha)}</td>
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
                      {sinAbonos(c.periodo_ultimo_pago, c.abonos_extraordinarios)}/{sinAbonos(c.tiempo_meses, c.abonos_extraordinarios)}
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
