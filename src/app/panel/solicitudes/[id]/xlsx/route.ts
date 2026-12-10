import { usuarioActual } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { responderExcel } from "@/lib/excel";
import { PERIODICIDAD } from "@/lib/formato";
import { cargarPactadas } from "@/lib/solicitudes/extraordinarias";

/** solicitudes.php · exportar_excel / creditos.php · exportar_excel (vistas/solicitudes.php → exportarExcel). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await usuarioActual();
  if (!u || !(u.puede("solicitud_ver") || u.puede("credito_ver"))) return new Response("Sin permisos.", { status: 403 });
  const id = Number((await params).id);
  const s = ok(await db().from("v_solicitudes").select("*").eq("consecutivo", id).maybeSingle());
  if (!s) return new Response("Solicitud no encontrada.", { status: 404 });
  const plan = ok(
    await db().from("tablas_amortizacion").select("periodo, interes, intereses, seguro, capital, amortizacion_cuota, saldo").eq("solicitud", id).order("periodo"),
  ) as { periodo: number; interes: number; intereses: number; seguro: number; capital: number; amortizacion_cuota: number; saldo: number }[];
  type R = (typeof plan)[number];
  const pactadas = await cargarPactadas(id);
  return responderExcel(`Solicitud_${id}${s.credito ? `_Credito_${s.credito}` : ""}.xlsx`, [
    {
      nombre: `Plan ${PERIODICIDAD[s.periodicidad] ?? ""}`.trim(),
      columnas: [
        { titulo: "Período", valor: (r: R) => r.periodo, formato: "numero" },
        { titulo: "Tasa (%)", valor: (r) => Math.round(Number(r.interes) * 100 * 10000) / 10000, formato: "numero" },
        { titulo: "Intereses", valor: (r) => r.intereses, formato: "moneda", ancho: 14 },
        { titulo: "Seguro", valor: (r) => r.seguro, formato: "moneda" },
        { titulo: "Capital", valor: (r) => r.capital, formato: "moneda", ancho: 14 },
        { titulo: "Cuota", valor: (r) => r.amortizacion_cuota, formato: "moneda", ancho: 14 },
        { titulo: "Saldo", valor: (r) => r.saldo, formato: "moneda", ancho: 16 },
      ],
      filas: plan,
      totales: ["Intereses", "Seguro", "Capital", "Cuota"],
    },
    {
      nombre: "Solicitud",
      columnas: [
        { titulo: "Dato", valor: (r: [string, string | number]) => r[0], ancho: 22 },
        { titulo: "Valor", valor: (r) => r[1], ancho: 50 },
      ],
      filas: [
        ["Solicitud", s.consecutivo], ["Crédito", s.credito ?? ""], ["Fecha", s.fecha_solicitud], ["Cliente", `${s.tipo_cliente} ${s.id_cliente} - ${s.cliente}`],
        ["Pagaduría", s.pagaduria], ["Línea", s.linea], ["Monto", Number(s.monto_solicitado)], ["Plazo", s.tiempo_meses],
        ["Interés EA (%)", Number(s.interes)], ["Valor pagaré", Number(s.valor_pagare)], ["Valor cuota", Number(s.valor_cuota)],
      ] as [string, string | number][],
    },
    ...(pactadas.length
      ? [{
          nombre: "Extraordinarias pactadas",
          columnas: [
            { titulo: "Fecha", valor: (r: (typeof pactadas)[number]) => r.fecha, formato: "fecha" as const },
            { titulo: "Valor", valor: (r: (typeof pactadas)[number]) => r.valor, formato: "moneda" as const, ancho: 16 },
          ],
          filas: pactadas,
          totales: ["Valor"],
        }]
      : []),
  ]);
}
