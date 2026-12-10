import { usuarioActual } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { obtenerEmpresa } from "@/lib/empresa";
import { responderPdf } from "@/lib/pdf/base";
import { PazYSalvo } from "@/lib/documentos/pdfs";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await usuarioActual();
  if (!u || !u.puede("credito_ver")) return new Response("Sin permisos.", { status: 403 });
  const id = Number((await params).id);
  const c = ok(await db().from("v_creditos").select("*").eq("consecutivo", id).maybeSingle());
  // Terminado (5) o Saldado (7): en ambos el crédito se da por pagado.
  if (!c || (c.estado !== 5 && c.estado !== 7)) return new Response("No se encontró el crédito o no está terminado ni saldado.", { status: 404 });
  const pagos = ok(await db().from("pagos").select("fecha, amortizacion_cuota, intereses, capital, seguro, extraordinario").eq("credito", id).gt("periodo", 0).order("periodo")) as { fecha: string; amortizacion_cuota: number; intereses: number; capital: number; seguro: number; extraordinario: boolean }[];
  const s = (k: "amortizacion_cuota" | "intereses" | "capital" | "seguro") => pagos.reduce((a, p) => a + Number(p[k]), 0);
  const empresa = await obtenerEmpresa();
  return responderPdf(
    <PazYSalvo empresa={empresa} usuario={u.nombre || u.usuario} d={{
      consecutivo: id, cliente: c.cliente, tipo_cliente: c.tipo_cliente, id_cliente: c.id_cliente, linea: c.linea, pagaduria: c.pagaduria,
      fecha_desembolso: c.fecha_desembolso, fecha_ultimo_pago: pagos.at(-1)?.fecha ?? null, numero_cuotas: pagos.filter((p) => !p.extraordinario).length,
      monto_solicitado: Number(c.monto_solicitado), total_capital: s("capital"), total_intereses: s("intereses"), total_seguro: s("seguro"), total_pagado: s("amortizacion_cuota"),
    }} />,
    `PazYSalvo_${id}.pdf`,
  );
}
