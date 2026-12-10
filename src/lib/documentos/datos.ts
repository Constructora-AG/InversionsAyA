import "server-only";
import { db, ok } from "@/lib/db";
import type { DatosCreditoDoc, PagoDoc } from "./pdfs";
import { numerarCuotas } from "@/lib/creditos/abonos";

/** Datos de un crédito para documentos (CreditosModelo::obtenerParaPagosReporte). */
export async function cargarCreditoDoc(credito: number): Promise<DatosCreditoDoc | null> {
  const c = ok(await db().from("v_creditos").select("*").eq("consecutivo", credito).maybeSingle());
  if (!c) return null;
  const s = ok(
    await db()
      .from("solicitudes")
      .select("corretaje, fianza, valor_corretaje, valor_fianza, banco, cuenta, tipo_cuenta")
      .eq("consecutivo", c.solicitud)
      .maybeSingle(),
  );
  const banco = s?.banco ? (ok(await db().from("bancos").select("nombre").eq("id", s.banco).maybeSingle())?.nombre ?? null) : null;
  return {
    consecutivo: c.consecutivo, cliente: c.cliente, tipo_cliente: c.tipo_cliente, id_cliente: c.id_cliente,
    tipo_pagaduria: c.tipo_pagaduria, id_pagaduria: c.id_pagaduria, pagaduria: c.pagaduria, linea: c.linea,
    fecha_desembolso: c.fecha_desembolso, periodicidad: Number(c.periodicidad), directo: Number(c.directo),
    interes: Number(c.interes), fianza: Number(s?.fianza ?? 0), corretaje: Number(s?.corretaje ?? 0), seguro: Number(c.seguro),
    cobro_seguro: Number(c.cobro_seguro), monto_solicitado: Number(c.monto_solicitado), valor_pagare: Number(c.valor_pagare),
    valor_cuota: Number(c.valor_cuota), valor_corretaje: Number(s?.valor_corretaje ?? 0), valor_fianza: Number(s?.valor_fianza ?? 0),
    banco, cuenta: s?.cuenta ?? "", tipo_cuenta: Number(s?.tipo_cuenta ?? 0),
  };
}

/** Pagos del crédito con su número de cuota real (los abonos extraordinarios no llevan número). */
export async function cargarPagos(credito: number): Promise<(PagoDoc & { id: number })[]> {
  const pagos = ok(
    await db()
      .from("pagos")
      .select("id, periodo, fecha, interes, intereses, seguro, capital, amortizacion_cuota, saldo, extraordinario")
      .eq("credito", credito)
      .order("periodo"),
  ) as (PagoDoc & { id: number })[];
  const numeros = numerarCuotas(pagos);
  return pagos.map((p) => ({
    ...p,
    interes: Number(p.interes), intereses: Number(p.intereses), seguro: Number(p.seguro), capital: Number(p.capital),
    amortizacion_cuota: Number(p.amortizacion_cuota), saldo: Number(p.saldo),
    extraordinario: Boolean(p.extraordinario), numero_cuota: numeros.get(p.id) ?? null,
  }));
}

/** Última cuota real pagada (sin contar abonos), para seguir numerando la proyección. */
export const ultimaCuotaPagada = (pagos: PagoDoc[]) => pagos.filter((p) => p.periodo > 0 && !p.extraordinario).length;

/** Trae todas las filas de una consulta paginando de 1.000 en 1.000 (límite de PostgREST). */
export async function todas<T>(
  consulta: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += 1000) {
    const lote = ok(await consulta(desde, desde + 999)) as T[];
    filas.push(...lote);
    if (lote.length < 1000) return filas;
  }
}

/** Respuesta de error legible para descargas. */
export const noAutorizado = () => new Response("No tiene permisos para este documento.", { status: 403 });
export const noEncontrado = (m = "No encontrado.") => new Response(m, { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
