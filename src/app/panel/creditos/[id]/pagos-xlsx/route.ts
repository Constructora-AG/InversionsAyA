import { usuarioActual } from "@/lib/auth/usuario";
import { responderExcel } from "@/lib/excel";
import { cargarCreditoDoc, cargarPagos, noAutorizado, noEncontrado } from "@/lib/documentos/datos";
import type { PagoDoc } from "@/lib/documentos/pdfs";

/** creditos.php · exportar_excel_pagos (vistas/creditos.php → exportarExcelPagos) */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await usuarioActual();
  if (!u || !u.puede("credito_ver")) return noAutorizado();
  const id = Number((await params).id);
  const d = await cargarCreditoDoc(id);
  if (!d) return noEncontrado("Crédito no encontrado.");
  const pagos = (await cargarPagos(id)).filter((p) => p.periodo > 0 && p.amortizacion_cuota > 0);

  type Fila = { k: string; v: string | number };
  const resumen: Fila[] = [
    { k: "CRÉDITO", v: d.consecutivo }, { k: "FECHA DESEMBOLSO", v: d.fecha_desembolso ?? "" }, { k: "PAGADURÍA", v: d.pagaduria },
    { k: "CLIENTE", v: `${d.tipo_cliente} ${d.id_cliente} - ${d.cliente}` }, { k: "LÍNEA DE CRÉDITO", v: d.linea },
    { k: "INTERÉS (EA %)", v: d.interes }, { k: "FIANZA (%)", v: d.fianza }, { k: "CORRETAJE (%)", v: d.corretaje },
    { k: d.cobro_seguro === 2 ? "SEGURO (FIJO)" : "SEGURO POR MILLÓN", v: d.seguro }, { k: "VALOR CORRETAJE", v: d.valor_corretaje },
    { k: "VALOR FIANZA", v: d.valor_fianza }, { k: "MONTO", v: d.monto_solicitado }, { k: "VALOR PAGARÉ", v: d.valor_pagare },
  ];
  return responderExcel(`Pagos_Credito_${id}.xlsx`, [
    {
      nombre: "Pagos",
      columnas: [
        { titulo: "Fecha", valor: (r: PagoDoc) => r.fecha, formato: "fecha" },
        { titulo: "Cuota", valor: (r) => (r.extraordinario ? "Extraordinaria" : r.numero_cuota ?? r.periodo) },
        { titulo: "Intereses", valor: (r) => r.intereses, formato: "moneda", ancho: 14 },
        { titulo: "Seguro", valor: (r) => r.seguro, formato: "moneda", ancho: 12 },
        { titulo: "Capital", valor: (r) => r.capital, formato: "moneda", ancho: 14 },
        { titulo: "Cuota", valor: (r) => r.amortizacion_cuota, formato: "moneda", ancho: 14 },
        { titulo: "Saldo", valor: (r) => r.saldo, formato: "moneda", ancho: 16 },
      ],
      filas: pagos,
      totales: ["Intereses", "Seguro", "Capital", "Cuota"],
    },
    {
      nombre: "Crédito",
      columnas: [
        { titulo: "Dato", valor: (r: Fila) => r.k, ancho: 24 },
        { titulo: "Valor", valor: (r) => r.v, ancho: 40 },
      ],
      filas: resumen,
    },
  ]);
}
