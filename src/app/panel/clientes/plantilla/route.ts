import { exigirUsuario } from "@/lib/auth/usuario";
import { responderExcel } from "@/lib/excel";

/** Plantilla clientes.xlsx: mismas columnas que la del sistema original. */
export async function GET() {
  await exigirUsuario("cliente_nuevo");
  const ejemplo = [{ cedula: "1234567890", nombre: "APELLIDOS NOMBRES", cargo: "Conductor", ingreso: 1500000, fecha: "2024-01-15", retirado: "No" }];
  type F = (typeof ejemplo)[number];
  return responderExcel("clientes.xlsx", [
    {
      nombre: "Clientes",
      columnas: [
        { titulo: "Cedula", valor: (f: F) => f.cedula, ancho: 16 },
        { titulo: "Nombre", valor: (f: F) => f.nombre, ancho: 36 },
        { titulo: "Cargo", valor: (f: F) => f.cargo, ancho: 22 },
        { titulo: "Ingreso Promedio", valor: (f: F) => f.ingreso, formato: "moneda", ancho: 18 },
        { titulo: "Fecha Ingreso", valor: (f: F) => f.fecha, formato: "fecha", ancho: 15 },
        { titulo: "Retirado (Si/No)", valor: (f: F) => f.retirado, ancho: 17 },
      ],
      filas: ejemplo,
    },
  ]);
}
