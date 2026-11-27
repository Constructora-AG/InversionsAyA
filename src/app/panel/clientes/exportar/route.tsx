import { Document } from "@react-pdf/renderer";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { obtenerEmpresa } from "@/lib/empresa";
import { responderExcel } from "@/lib/excel";
import { cop, fecha, hoyBogota } from "@/lib/formato";
import { partirClave } from "@/lib/maestros/consultas";
import { Hoja, responderPdf, TablaPdf } from "@/lib/pdf/base";

interface Fila {
  tipo: string; id: string; nombre: string; telefono: string; email: string; direccion: string; pagaduria: string;
  cargo: string; ingreso_promedio: number; fecha_ingreso: string | null; retirado: number; moroso: number; con_credito: number;
}

const sino = (v: number) => (Number(v) === 1 ? "Sí" : "No");

/** /panel/clientes/exportar?formato=pdf|xlsx&pagaduria=tipo|id */
export async function GET(req: Request) {
  await exigirUsuario("cliente_ver");
  const url = new URL(req.url);
  const formato = url.searchParams.get("formato") === "xlsx" ? "xlsx" : "pdf";
  const pag = partirClave(url.searchParams.get("pagaduria"));

  let q = db().from("v_clientes").select("tipo,id,nombre,telefono,email,direccion,pagaduria,cargo,ingreso_promedio,fecha_ingreso,retirado,moroso,con_credito");
  if (pag) q = q.eq("tipo_pagaduria", pag.tipo).eq("id_pagaduria", pag.id);
  const filas = ok(await q.order("nombre").limit(10000)) as Fila[];
  if (filas.length === 0) return new Response("No hay clientes para exportar", { status: 404 });

  const titulo = pag ? `Clientes · ${filas[0].pagaduria}` : "Clientes";
  const nombre = `clientes_${hoyBogota().replace(/-/g, "")}`;

  if (formato === "xlsx") {
    return responderExcel(`${nombre}.xlsx`, [
      {
        nombre: "Clientes",
        columnas: [
          { titulo: "Tipo", valor: (f: Fila) => f.tipo, ancho: 6 },
          { titulo: "Cédula", valor: (f: Fila) => f.id, ancho: 15 },
          { titulo: "Nombre", valor: (f: Fila) => f.nombre, ancho: 36 },
          { titulo: "Pagaduría", valor: (f: Fila) => f.pagaduria, ancho: 34 },
          { titulo: "Cargo", valor: (f: Fila) => f.cargo, ancho: 22 },
          { titulo: "Ingreso promedio", valor: (f: Fila) => f.ingreso_promedio, formato: "moneda", ancho: 16 },
          { titulo: "Fecha ingreso", valor: (f: Fila) => f.fecha_ingreso, formato: "fecha", ancho: 13 },
          { titulo: "Teléfono", valor: (f: Fila) => (f.telefono === "0" ? "" : f.telefono), ancho: 14 },
          { titulo: "Correo", valor: (f: Fila) => f.email, ancho: 26 },
          { titulo: "Dirección", valor: (f: Fila) => f.direccion, ancho: 26 },
          { titulo: "Retirado", valor: (f: Fila) => sino(f.retirado), ancho: 9 },
          { titulo: "Moroso", valor: (f: Fila) => sino(f.moroso), ancho: 9 },
          { titulo: "Con crédito", valor: (f: Fila) => sino(f.con_credito), ancho: 11 },
        ],
        filas,
      },
    ]);
  }

  const empresa = await obtenerEmpresa();
  return responderPdf(
    <Document title={titulo}>
      <Hoja empresa={empresa} titulo={titulo} subtitulo={`${filas.length} cliente(s)`} horizontal>
        <TablaPdf<Fila>
          columnas={[
            { titulo: "Cédula", ancho: 1.1, valor: (f) => f.id },
            { titulo: "Nombre", ancho: 2.6, valor: (f) => f.nombre },
            ...(pag ? [] : [{ titulo: "Pagaduría", ancho: 2.2, valor: (f: Fila) => f.pagaduria }]),
            { titulo: "Cargo", ancho: 1.6, valor: (f) => f.cargo },
            { titulo: "Ingreso", ancho: 1.1, derecha: true, valor: (f) => cop(f.ingreso_promedio) },
            { titulo: "Ingresó", ancho: 1, valor: (f) => fecha(f.fecha_ingreso) },
            { titulo: "Retirado", ancho: 0.7, valor: (f) => sino(f.retirado) },
            { titulo: "Moroso", ancho: 0.7, valor: (f) => sino(f.moroso) },
            { titulo: "Crédito", ancho: 0.7, valor: (f) => sino(f.con_credito) },
          ]}
          filas={filas}
        />
      </Hoja>
    </Document>,
    `${nombre}.pdf`,
  );
}
