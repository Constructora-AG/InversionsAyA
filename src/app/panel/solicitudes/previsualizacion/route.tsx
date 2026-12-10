import { usuarioActual } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { obtenerEmpresa } from "@/lib/empresa";
import { responderPdf } from "@/lib/pdf/base";
import { SolicitudPdf } from "@/lib/documentos/pdfs";
import { cargarBorrador } from "@/lib/documentos/borrador";
import { hoyBogota } from "@/lib/formato";

/**
 * Previsualización en PDF de una solicitud NUEVA, sin guardar (solicitudes.php · previsualizacion_pdf).
 * GET ?linea=ID&monto=N&plazo=N[&tipo=CC&id=CEDULA][&banco=&cuenta=&tipo_cuenta=]
 * Las condiciones salen de la línea en la base de datos; el plan se calcula en cargarBorrador().
 */
export async function GET(req: Request) {
  const u = await usuarioActual();
  if (!u || !u.puede("solicitud_nuevo")) return new Response("No tiene permisos para crear solicitudes.", { status: 403 });
  const q = new URL(req.url).searchParams;
  const texto = (m: string, status = 400) => new Response(m, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

  const r = await cargarBorrador(q);
  if (!r.ok) return texto(r.mensaje);
  const { linea: l, monto, plan, cliente: c } = r.b;
  const tipo = q.get("tipo") ?? "";
  const id = q.get("id") ?? "";
  const banco = Number(q.get("banco") ?? 0);
  const nombreBanco = banco ? ((ok(await db().from("bancos").select("nombre").eq("id", banco).maybeSingle()) as { nombre: string } | null)?.nombre ?? null) : null;

  return responderPdf(
    <SolicitudPdf
      empresa={await obtenerEmpresa()}
      usuario={u.nombre || u.usuario}
      previsualizacion
      s={{
        consecutivo: null, fecha_solicitud: hoyBogota(),
        cliente: c ? String(c.nombre) : "Cliente no seleccionado", tipo_cliente: c ? tipo : "", id_cliente: c ? id : "",
        cargo: c ? String(c.cargo ?? "") : "", ingreso_promedio: c ? Number(c.ingreso_promedio) : 0,
        banco: nombreBanco, cuenta: String(q.get("cuenta") ?? "").replace(/[^\d-]/g, ""), tipo_cuenta: Number(q.get("tipo_cuenta") ?? 0),
        tipo_pagaduria: c ? String(c.tipo_pagaduria) : "", id_pagaduria: c ? String(c.id_pagaduria) : "", pagaduria: c ? String(c.pagaduria) : "",
        linea: String(l.nombre), periodicidad: Number(l.periodicidad), directo: Number(l.directo),
        interes: Number(l.interes), fianza: Number(l.fianza), corretaje: Number(l.corretaje), seguro: Number(l.seguro), cobro_seguro: Number(l.cobro_seguro),
        monto_solicitado: monto, valor_pagare: r.b.simulacion?.valorPagare ?? plan.valorPagare, valor_cuota: r.b.simulacion?.valorCuota ?? plan.valorCuota,
      }}
      plan={
        r.b.simulacion
          ? r.b.simulacion.filas.map((f) => ({ periodo: f.periodo, interes: f.interes, intereses: f.intereses, seguro: f.seguro, capital: f.capital, amortizacion_cuota: f.cuota, saldo: f.saldo, tipo: f.tipo, fecha: f.fecha }))
          : plan.tabla.map((f) => ({ periodo: f.periodo, interes: f.interes, intereses: f.intereses, seguro: f.seguro, capital: f.capital, amortizacion_cuota: f.cuota, saldo: f.saldo }))
      }
    />,
    "Previsualizacion_Solicitud.pdf",
  );
}
