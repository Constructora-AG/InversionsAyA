import { usuarioActual } from "@/lib/auth/usuario";
import { sinAbonos } from "@/lib/creditos/abonos";
import { db } from "@/lib/db";
import { responderExcel, type ColumnaExcel } from "@/lib/excel";
import { hoyBogota } from "@/lib/formato";
import { valorParaCancelar } from "@/lib/finanzas/proyeccion";
import type { CobroSeguro } from "@/lib/finanzas/motor";
import { leerFiltros } from "@/lib/documentos/filtros";
import { noAutorizado, todas } from "@/lib/documentos/datos";
import { idsResiduales } from "@/lib/creditos/saldar";

/**
 * Exportaciones de pagos (presentadores/pagos.php):
 *  ?tipo=fechas&pagaduria=&desde=&hasta=  → exportar_excel_pagos_fechas (vistas/pagos.php → exportarPagosExcel)
 *  ?tipo=liquidacion&pagaduria=           → exportar_excel_ultimos_pagos (exportarSiguientesPagosExcel):
 *      valor a descontar en la próxima fecha de pago de cada crédito activo de la pagaduría.
 */
export async function GET(req: Request) {
  const u = await usuarioActual();
  if (!u || !u.puede("pago_ver")) return noAutorizado();
  const q = new URL(req.url).searchParams;
  const f = leerFiltros(req.url);
  const hoy = hoyBogota();

  if ((q.get("tipo") ?? "fechas") === "fechas") {
    type P = { id: number; credito: number; tipo_cliente: string; id_cliente: string; cliente: string; pagaduria: string; fecha: string; interes: number; periodo: number; seguro: number; intereses: number; capital: number; amortizacion_cuota: number; saldo: number; numero_cuota: number | null; extraordinario: boolean };
    const filas = await todas<P>((a, b) => {
      let c = db().from("v_reporte_pagos").select("*").gt("periodo", 0).gte("fecha", f.desde).lte("fecha", f.hasta);
      if (f.tipoPagaduria) c = c.eq("tipo_pagaduria", f.tipoPagaduria).eq("id_pagaduria", f.idPagaduria!);
      return c.order("credito").order("id").range(a, b);
    });
    const columnas: ColumnaExcel<P>[] = [
      { titulo: "Crédito", valor: (r) => r.credito, formato: "numero" },
      { titulo: "Cliente", valor: (r) => `${r.tipo_cliente} - ${r.id_cliente}`, ancho: 16 },
      { titulo: "Nombre", valor: (r) => r.cliente, ancho: 36 },
      { titulo: "Pagaduría", valor: (r) => r.pagaduria, ancho: 30 },
      { titulo: "Fecha", valor: (r) => r.fecha, formato: "fecha" },
      { titulo: "Interés (%)", valor: (r) => Number(r.interes) * 100, formato: "numero" },
      { titulo: "Cuota", valor: (r) => (r.extraordinario ? "Extraordinaria" : r.numero_cuota) },
      { titulo: "Seguro", valor: (r) => r.seguro, formato: "moneda" },
      { titulo: "Intereses", valor: (r) => r.intereses, formato: "moneda", ancho: 14 },
      { titulo: "Capital", valor: (r) => r.capital, formato: "moneda", ancho: 14 },
      { titulo: "Valor pagado", valor: (r) => r.amortizacion_cuota, formato: "moneda", ancho: 14 },
      { titulo: "Saldo", valor: (r) => r.saldo, formato: "moneda", ancho: 16 },
    ];
    return responderExcel(`Pagos_${hoy.replace(/-/g, "")}.xlsx`, [{ nombre: "Pagos", columnas, filas, totales: ["Seguro", "Intereses", "Capital", "Valor pagado"] }]);
  }

  if (q.get("tipo") === "liquidacion") {
    if (!f.tipoPagaduria) return new Response("Seleccione una pagaduría.", { status: 400 });
    // Próxima fecha de pago: quincenal → 15 o último día del mes; mensual → último día del mes.
    const [a, m, d] = hoy.split("-").map(Number);
    const finMes = `${a}-${String(m).padStart(2, "0")}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`;
    const quincena = d <= 15 ? `${hoy.slice(0, 8)}15` : finMes;

    type C = { consecutivo: number; tipo_cliente: string; id_cliente: string; cliente: string; pagaduria: string; valor_cuota: number; interes: number; periodicidad: number; cobro_seguro: number; seguro: number; saldo: number | null; fecha_ultimo_pago: string | null; periodo_ultimo_pago: number | null; abonos_extraordinarios: number };
    const creditos = await todas<C>((x, y) =>
      db().from("v_creditos")
        .select("consecutivo, tipo_cliente, id_cliente, cliente, pagaduria, valor_cuota, interes, periodicidad, cobro_seguro, seguro, saldo, fecha_ultimo_pago, periodo_ultimo_pago, abonos_extraordinarios")
        .eq("tipo_pagaduria", f.tipoPagaduria!).eq("id_pagaduria", f.idPagaduria!).gte("estado", 2).lte("estado", 4)
        .order("consecutivo").range(x, y),
    );
    type L = C & { fechaPago: string; periodo: number; cuota: number };
    // Los residuos (todas las cuotas pagadas, $40.000 o menos) no se piden descontar por nómina;
    // una última cuota real de valor bajo sí.
    const residuos = new Set(await idsResiduales());
    const filas: L[] = creditos
      .filter((c) => c.fecha_ultimo_pago && c.saldo !== null && !residuos.has(c.consecutivo))
      .map((c) => {
        const fechaPago = Number(c.periodicidad) === 0 ? quincena : finMes;
        const total = valorParaCancelar({
          saldo: Number(c.saldo), fechaUltimoPago: c.fecha_ultimo_pago!, fecha: fechaPago, interesEA: Number(c.interes),
          cobroSeguro: Number(c.cobro_seguro) as CobroSeguro, seguro: Number(c.seguro),
        });
        return { ...c, fechaPago, periodo: sinAbonos(c.periodo_ultimo_pago, c.abonos_extraordinarios) + 1, cuota: total > Number(c.valor_cuota) ? Number(c.valor_cuota) : total };
      });
    const pagaduria = creditos[0]?.pagaduria ?? "";
    const columnas: ColumnaExcel<L>[] = [
      { titulo: "Crédito", valor: (r) => r.consecutivo, formato: "numero" },
      { titulo: "Cliente", valor: (r) => `${r.tipo_cliente} - ${r.id_cliente}`, ancho: 16 },
      { titulo: "Nombre", valor: (r) => r.cliente, ancho: 36 },
      { titulo: "Periodo", valor: (r) => r.periodo, formato: "numero" },
      { titulo: "Periodicidad", valor: (r) => (Number(r.periodicidad) === 0 ? "Quincenal" : "Mensual") },
      { titulo: "Fecha de Pago", valor: (r) => r.fechaPago, formato: "fecha" },
      { titulo: "Cuota", valor: (r) => r.cuota, formato: "moneda", ancho: 14 },
    ];
    return responderExcel(`Liquidacion_Pagos_${f.idPagaduria}.xlsx`, [
      { nombre: "Liquidación", columnas, filas, totales: ["Cuota"] },
      {
        nombre: "Pagaduría",
        columnas: [{ titulo: "Dato", valor: (r: [string, string]) => r[0], ancho: 14 }, { titulo: "Valor", valor: (r) => r[1], ancho: 40 }],
        filas: [["Pagaduría", `${f.tipoPagaduria} - ${f.idPagaduria}`], ["Nombre", pagaduria], ["Fecha", finMes]] as [string, string][],
      },
    ]);
  }

  return new Response("Tipo de exportación no válido.", { status: 400 });
}
