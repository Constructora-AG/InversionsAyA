import { usuarioActual } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { obtenerEmpresa } from "@/lib/empresa";
import { responderPdf } from "@/lib/pdf/base";
import { ProyeccionPdf } from "@/lib/documentos/pdfs";
import { proyectarCuotas } from "@/lib/finanzas/proyeccion";
import type { CobroSeguro } from "@/lib/finanzas/motor";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await usuarioActual();
  if (!u || !(u.puede("pago_ver") || u.puede("credito_ver"))) return new Response("Sin permisos.", { status: 403 });
  const id = Number((await params).id);
  const c = ok(await db().from("v_creditos").select("*").eq("consecutivo", id).maybeSingle());
  if (!c) return new Response("Crédito no encontrado.", { status: 404 });
  const pagos = ok(await db().from("pagos").select("periodo, fecha, interes, intereses, seguro, capital, amortizacion_cuota, saldo").eq("credito", id).order("periodo")) as { periodo: number; fecha: string; interes: number; intereses: number; seguro: number; capital: number; amortizacion_cuota: number; saldo: number }[];
  const ultimo = pagos.at(-1);
  if (!ultimo) return new Response("No hay pagos registrados para proyectar.", { status: 404 });
  const proyeccion = proyectarCuotas({
    saldo: Number(ultimo.saldo), fechaUltimoPago: ultimo.fecha, interesEA: Number(c.interes), seguro: Number(c.seguro),
    cobroSeguro: Number(c.cobro_seguro) as CobroSeguro, valorCuota: Number(c.valor_cuota), mensual: Number(c.periodicidad) !== 0, ultimoPeriodo: ultimo.periodo,
  });
  const empresa = await obtenerEmpresa();
  return responderPdf(<ProyeccionPdf empresa={empresa} usuario={u.nombre || u.usuario} d={c} realizados={pagos.filter((p) => p.periodo > 0)} proyeccion={proyeccion} />, `Proyeccion_${id}.pdf`);
}
