import { usuarioActual } from "@/lib/auth/usuario";
import { cargarBorrador } from "@/lib/documentos/borrador";
import { aFecha, responderExcel } from "@/lib/excel";
import { hoyBogota, PERIODICIDAD } from "@/lib/formato";

/**
 * Previsualización en Excel del plan de una solicitud NUEVA, sin guardar.
 * Mismos parámetros que la previsualización en PDF, incluidas las cuotas extraordinarias
 * simuladas (?primera=AAAA-MM-DD&extra=fecha,valor).
 */
export async function GET(req: Request) {
  const u = await usuarioActual();
  if (!u || !u.puede("solicitud_nuevo")) return new Response("No tiene permisos para crear solicitudes.", { status: 403 });
  const q = new URL(req.url).searchParams;
  const r = await cargarBorrador(q);
  if (!r.ok) return new Response(r.mensaje, { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const { linea, monto, plazo, plan, cliente, simulacion } = r.b;

  type Fila = { tipo: string; periodo: number | null; fecha: string | null; interes: number; intereses: number; seguro: number; capital: number; cuota: number; saldo: number };
  const filas: Fila[] = simulacion
    ? simulacion.filas.map((f) => ({ ...f, tipo: f.tipo === "extraordinaria" ? "Extraordinaria" : "Cuota" }))
    : plan.tabla.map((f) => ({ ...f, tipo: "Cuota", fecha: null }));

  return responderExcel("Previsualizacion_Solicitud.xlsx", [
    {
      nombre: `Plan ${PERIODICIDAD[Number(linea.periodicidad)] ?? ""}`.trim(),
      columnas: [
        { titulo: "Tipo", valor: (f: Fila) => f.tipo, ancho: 15 },
        { titulo: "Período", valor: (f) => f.periodo ?? "", formato: "numero" },
        ...(simulacion ? [{ titulo: "Fecha", valor: (f: Fila) => aFecha(f.fecha), formato: "fecha" as const, ancho: 12 }] : []),
        { titulo: "Tasa (%)", valor: (f) => (f.tipo === "Extraordinaria" ? "" : Math.round(f.interes * 100 * 10000) / 10000), formato: "numero" },
        { titulo: "Intereses", valor: (f) => f.intereses, formato: "moneda", ancho: 14 },
        { titulo: "Seguro", valor: (f) => f.seguro, formato: "moneda" },
        { titulo: "Capital", valor: (f) => f.capital, formato: "moneda", ancho: 14 },
        { titulo: "Cuota", valor: (f) => f.cuota, formato: "moneda", ancho: 14 },
        { titulo: "Saldo", valor: (f) => f.saldo, formato: "moneda", ancho: 16 },
      ],
      filas,
      totales: ["Intereses", "Seguro", "Capital", "Cuota"],
    },
    {
      nombre: "Solicitud",
      columnas: [
        { titulo: "Dato", valor: (f: [string, string | number]) => f[0], ancho: 28 },
        { titulo: "Valor", valor: (f) => f[1], ancho: 50 },
      ],
      filas: [
        ["Previsualización", "Solicitud sin guardar"],
        ["Fecha", hoyBogota()],
        ["Cliente", cliente ? `${cliente.tipo} ${cliente.id} - ${cliente.nombre}` : "Cliente no seleccionado"],
        ["Pagaduría", cliente ? String(cliente.pagaduria) : ""],
        ["Línea", String(linea.nombre)],
        ["Monto", monto],
        ["Plazo", plazo],
        ["Interés EA (%)", Number(linea.interes)],
        ["Valor pagaré", plan.valorPagare],
        [simulacion ? "Valor cuota sin extraordinarias" : "Valor cuota", plan.valorCuota],
        ...(simulacion
          ? ([
              ["Cuotas extraordinarias pactadas", simulacion.totalExtraordinarias],
              ["Valor cuota con extraordinarias", simulacion.valorCuota],
              ["Plazo (cuotas)", simulacion.cuotas],
              ["Nota", "Con extraordinarias pactadas la cuota se calcula descontándolas: es igual en todo el plazo. Al recibirlas se registran como abono extraordinario."],
            ] as [string, string | number][])
          : []),
      ] as [string, string | number][],
    },
  ]);
}
