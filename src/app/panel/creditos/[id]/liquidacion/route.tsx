import { usuarioActual } from "@/lib/auth/usuario";
import { obtenerEmpresa } from "@/lib/empresa";
import { responderPdf } from "@/lib/pdf/base";
import { LiquidacionPdf } from "@/lib/documentos/pdfs";
import { valorParaCancelar } from "@/lib/finanzas/proyeccion";
import type { CobroSeguro } from "@/lib/finanzas/motor";
import { hoyBogota } from "@/lib/formato";
import { cargarCreditoDoc, cargarPagos, noAutorizado, noEncontrado } from "@/lib/documentos/datos";

/** creditos.php · exportacion_pagos_2 (liquidación para terminación a una fecha). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await usuarioActual();
  if (!u || !(u.puede("credito_ver") || u.puede("pago_ver"))) return noAutorizado();
  const id = Number((await params).id);
  const f = new URL(req.url).searchParams.get("fecha") ?? "";
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(f) ? f : hoyBogota();
  const d = await cargarCreditoDoc(id);
  if (!d) return noEncontrado("Crédito no encontrado.");
  const pagos = await cargarPagos(id);
  const ultimo = pagos.at(-1);
  if (!ultimo) return noEncontrado("El crédito no tiene desembolso registrado.");
  if (fecha < ultimo.fecha) return noEncontrado("La fecha de la liquidación no puede ser anterior al último pago.");
  const valor = valorParaCancelar({
    saldo: ultimo.saldo, fechaUltimoPago: ultimo.fecha, fecha, interesEA: d.interes, cobroSeguro: d.cobro_seguro as CobroSeguro, seguro: d.seguro,
  });
  return responderPdf(
    <LiquidacionPdf empresa={await obtenerEmpresa()} d={d} pagos={pagos} fechaLiquidacion={fecha} valorAPagar={valor} usuario={u.nombre || u.usuario} />,
    `Liquidacion_${id}.pdf`,
  );
}
