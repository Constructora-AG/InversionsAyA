import { usuarioActual } from "@/lib/auth/usuario";
import { obtenerEmpresa } from "@/lib/empresa";
import { responderPdf } from "@/lib/pdf/base";
import { PagosCreditoPdf } from "@/lib/documentos/pdfs";
import { cargarCreditoDoc, cargarPagos, noAutorizado, noEncontrado } from "@/lib/documentos/datos";

/** creditos.php · exportacion_pagos */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await usuarioActual();
  if (!u || !(u.puede("credito_ver") || u.puede("pago_ver"))) return noAutorizado();
  const id = Number((await params).id);
  const d = await cargarCreditoDoc(id);
  if (!d) return noEncontrado("Crédito no encontrado.");
  const pagos = (await cargarPagos(id)).filter((p) => p.periodo > 0 && p.amortizacion_cuota > 0);
  return responderPdf(<PagosCreditoPdf empresa={await obtenerEmpresa()} d={d} pagos={pagos} usuario={u.nombre || u.usuario} />, `Pagos_Credito_${id}.pdf`);
}
