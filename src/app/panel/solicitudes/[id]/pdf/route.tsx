import { usuarioActual } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { obtenerEmpresa } from "@/lib/empresa";
import { responderPdf } from "@/lib/pdf/base";
import { SolicitudPdf } from "@/lib/documentos/pdfs";
import { cargarPactadas, simularPactadas } from "@/lib/solicitudes/extraordinarias";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await usuarioActual();
  if (!u || !(u.puede("solicitud_ver") || u.puede("credito_ver"))) return new Response("Sin permisos.", { status: 403 });
  const id = Number((await params).id);
  const s = ok(await db().from("solicitudes").select("*, lineas_creditos(nombre, corretaje_anual), pagadurias(nombre), clientes(cargo, terceros(nombre))").eq("consecutivo", id).maybeSingle());
  if (!s) return new Response("Solicitud no encontrada.", { status: 404 });
  const [plan, cred, banco, pactadas] = await Promise.all([
    db().from("tablas_amortizacion").select("periodo, interes, intereses, seguro, capital, amortizacion_cuota, saldo").eq("solicitud", id).order("periodo"),
    db().from("creditos").select("consecutivo, estado").eq("solicitud", id).maybeSingle(),
    db().from("bancos").select("nombre").eq("id", s.banco).maybeSingle(),
    cargarPactadas(id),
  ]);
  // Con extraordinarias pactadas y antes del desembolso, el plan del PDF las incluye (filas «Extra.»).
  const credito = ok(cred) as { consecutivo: number; estado: number } | null;
  const sim = pactadas.length && (!credito || credito.estado < 2)
    ? simularPactadas(s, Number(s.lineas_creditos?.corretaje_anual) === 1, pactadas)
    : null;
  const filasPlan = sim?.ok
    ? sim.plan.filas.map((f) => ({ periodo: f.periodo, interes: f.interes, intereses: f.intereses, seguro: f.seguro, capital: f.capital, amortizacion_cuota: f.cuota, saldo: f.saldo, tipo: f.tipo, fecha: f.fecha }))
    : ok(plan);
  const empresa = await obtenerEmpresa();
  return responderPdf(
    <SolicitudPdf empresa={empresa} usuario={u.nombre || u.usuario} credito={credito?.consecutivo ?? null} plan={filasPlan}
      s={{ ...s, cliente: s.clientes?.terceros?.nombre ?? "", cargo: s.clientes?.cargo ?? "", pagaduria: s.pagadurias?.nombre ?? "", linea: s.lineas_creditos?.nombre ?? "", banco: ok(banco)?.nombre ?? null, interes: Number(s.interes), fianza: Number(s.fianza), corretaje: Number(s.corretaje), seguro: Number(s.seguro), ingreso_promedio: Number(s.ingreso_promedio) }} />,
    `Solicitud_${id}.pdf`,
  );
}
