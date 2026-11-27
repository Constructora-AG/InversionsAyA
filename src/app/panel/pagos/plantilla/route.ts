import { usuarioActual } from "@/lib/auth/usuario";
import { responderExcel } from "@/lib/excel";

/** Plantilla de importación de pagos (administrador/pagos.xlsx: columnas Credito, Valor). */
export async function GET() {
  const u = await usuarioActual();
  if (!u || !u.puede("pago_nuevo")) return new Response("Sin permisos.", { status: 403 });
  return responderExcel("pagos.xlsx", [
    {
      nombre: "Hoja1",
      columnas: [
        { titulo: "Credito", valor: (r: { c: number; v: number }) => r.c, formato: "numero", ancho: 12 },
        { titulo: "Valor", valor: (r) => r.v, formato: "moneda", ancho: 16 },
      ],
      filas: [],
    },
  ]);
}
