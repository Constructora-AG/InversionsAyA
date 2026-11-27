import { Document } from "@react-pdf/renderer";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { obtenerEmpresa } from "@/lib/empresa";
import { responderExcel } from "@/lib/excel";
import { hoyBogota } from "@/lib/formato";
import { e, Hoja, responderPdf, TablaPdf, Text, View } from "@/lib/pdf/base";

interface Pagaduria {
  tipo: string; id: string; nombre: string; direccion: string; telefono: string; email: string; ciudad: string;
  activo: number; clientes: number; morosos: number; con_credito: number;
}

/** /panel/pagadurias/exportar?formato=pdf|xlsx · listado con sus líneas habilitadas (buscarParaReporte). */
export async function GET(req: Request) {
  await exigirUsuario("pagaduria_ver");
  const formato = new URL(req.url).searchParams.get("formato") === "xlsx" ? "xlsx" : "pdf";

  const [pagR, relR, linR] = await Promise.all([
    db().from("v_pagadurias").select("tipo,id,nombre,direccion,telefono,email,ciudad,activo,clientes,morosos,con_credito").order("nombre"),
    db().from("pagadurias_lineas_credito").select("tipo_pagaduria,id_pagaduria,linea_credito"),
    db().from("lineas_creditos").select("id,nombre"),
  ]);
  const pagadurias = ok(pagR) as Pagaduria[];
  const rel = ok(relR) as { tipo_pagaduria: string; id_pagaduria: string; linea_credito: number }[];
  const nombreLinea = new Map((ok(linR) as { id: number; nombre: string }[]).map((l) => [l.id, l.nombre]));
  const lineasDe = (p: Pagaduria) =>
    rel
      .filter((r) => r.tipo_pagaduria === p.tipo && r.id_pagaduria === p.id)
      .map((r) => nombreLinea.get(r.linea_credito))
      .filter((n): n is string => !!n)
      .sort();

  const nombre = `pagadurias_${hoyBogota().replace(/-/g, "")}`;
  const activa = (p: Pagaduria) => (Number(p.activo) === 1 ? "Activa" : "Inactiva");

  if (formato === "xlsx") {
    const detalle = pagadurias.flatMap((p) => lineasDe(p).map((linea) => ({ ...p, linea })));
    return responderExcel(`${nombre}.xlsx`, [
      {
        nombre: "Pagadurías",
        columnas: [
          { titulo: "Tipo", valor: (p: Pagaduria) => p.tipo, ancho: 6 },
          { titulo: "Identificación", valor: (p: Pagaduria) => p.id, ancho: 15 },
          { titulo: "Nombre", valor: (p: Pagaduria) => p.nombre, ancho: 40 },
          { titulo: "Dirección", valor: (p: Pagaduria) => p.direccion, ancho: 28 },
          { titulo: "Ciudad", valor: (p: Pagaduria) => p.ciudad, ancho: 16 },
          { titulo: "Teléfono", valor: (p: Pagaduria) => p.telefono, ancho: 14 },
          { titulo: "Correo", valor: (p: Pagaduria) => p.email, ancho: 26 },
          { titulo: "Estado", valor: activa, ancho: 10 },
          { titulo: "Clientes", valor: (p: Pagaduria) => p.clientes, formato: "numero", ancho: 10 },
          { titulo: "Con crédito", valor: (p: Pagaduria) => p.con_credito, formato: "numero", ancho: 11 },
          { titulo: "Morosos", valor: (p: Pagaduria) => p.morosos, formato: "numero", ancho: 10 },
        ],
        filas: pagadurias,
      },
      {
        nombre: "Líneas por pagaduría",
        columnas: [
          { titulo: "Pagaduría", valor: (f: Pagaduria & { linea: string }) => f.nombre, ancho: 40 },
          { titulo: "Identificación", valor: (f: Pagaduria & { linea: string }) => `${f.tipo} ${f.id}`, ancho: 18 },
          { titulo: "Línea de crédito", valor: (f: Pagaduria & { linea: string }) => f.linea, ancho: 50 },
        ],
        filas: detalle,
      },
    ]);
  }

  const empresa = await obtenerEmpresa();
  return responderPdf(
    <Document title="Pagadurías">
      <Hoja empresa={empresa} titulo="Pagadurías" subtitulo={`${pagadurias.length} pagaduría(s) y sus líneas de crédito habilitadas`}>
        {pagadurias.map((p) => (
          <View key={`${p.tipo}-${p.id}`} wrap={false} style={{ marginBottom: 10 }}>
            <Text style={e.seccion}>
              {p.nombre} · {p.tipo} {p.id} · {activa(p)}
            </Text>
            <Text style={{ fontSize: 8, color: "#4a463e", marginBottom: 4 }}>
              {[p.direccion, p.ciudad, p.telefono, p.email].filter(Boolean).join(" · ") || "Sin datos de contacto"} — {p.clientes} clientes,{" "}
              {p.con_credito} con crédito, {p.morosos} morosos
            </Text>
            <TablaPdf<string> columnas={[{ titulo: "Líneas de crédito habilitadas", ancho: 1, valor: (l) => l }]} filas={lineasDe(p)} />
          </View>
        ))}
      </Hoja>
    </Document>,
    `${nombre}.pdf`,
  );
}
