import { usuarioActual } from "@/lib/auth/usuario";
import { responderExcel } from "@/lib/excel";
import { proyectarCuotas } from "@/lib/finanzas/proyeccion";
import type { CobroSeguro } from "@/lib/finanzas/motor";
import { cargarCreditoDoc, cargarPagos, noAutorizado, noEncontrado, ultimaCuotaPagada } from "@/lib/documentos/datos";
import { etiquetaCuota } from "@/lib/documentos/pdfs";

/** creditos.php · exportar_proyeccion_excel */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await usuarioActual();
  if (!u || !(u.puede("pago_ver") || u.puede("credito_ver"))) return noAutorizado();
  const id = Number((await params).id);
  const d = await cargarCreditoDoc(id);
  if (!d) return noEncontrado("Crédito no encontrado.");
  const pagos = await cargarPagos(id);
  const ultimo = pagos.at(-1);
  if (!ultimo) return noEncontrado("No hay pagos registrados para proyectar.");
  const proy = proyectarCuotas({
    saldo: ultimo.saldo, fechaUltimoPago: ultimo.fecha, interesEA: d.interes, seguro: d.seguro,
    cobroSeguro: d.cobro_seguro as CobroSeguro, valorCuota: d.valor_cuota, mensual: d.periodicidad !== 0, ultimoPeriodo: ultimaCuotaPagada(pagos),
  });
  type F = { periodo: number | string; fecha: string; interes: number; intereses: number; seguro: number; capital: number; cuota: number; saldo: number; estado: string };
  const filas: F[] = [
    ...pagos.filter((p) => p.periodo > 0).map((p) => ({ periodo: p.extraordinario ? "Extraordinaria" : Number(etiquetaCuota(p)), fecha: p.fecha, interes: p.interes, intereses: p.intereses, seguro: p.seguro, capital: p.capital, cuota: p.amortizacion_cuota, saldo: p.saldo, estado: "Realizado" })),
    ...proy.map((p) => ({ ...p, estado: "Proyectado" })),
  ];
  return responderExcel(`Proyeccion_${id}.xlsx`, [
    {
      nombre: `Crédito ${id}`,
      columnas: [
        { titulo: "Cuota", valor: (r: F) => r.periodo },
        { titulo: "Fecha", valor: (r) => r.fecha, formato: "fecha" },
        { titulo: "Tasa (%)", valor: (r) => Math.round(r.interes * 100 * 10000) / 10000, formato: "numero" },
        { titulo: "Intereses", valor: (r) => r.intereses, formato: "moneda", ancho: 14 },
        { titulo: "Seguro", valor: (r) => r.seguro, formato: "moneda" },
        { titulo: "Capital", valor: (r) => r.capital, formato: "moneda", ancho: 14 },
        { titulo: "Cuota", valor: (r) => r.cuota, formato: "moneda", ancho: 14 },
        { titulo: "Saldo", valor: (r) => r.saldo, formato: "moneda", ancho: 16 },
        { titulo: "Estado", valor: (r) => r.estado },
      ],
      filas,
    },
  ]);
}
