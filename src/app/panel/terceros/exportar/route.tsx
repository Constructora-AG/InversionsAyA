import { Document } from "@react-pdf/renderer";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { obtenerEmpresa } from "@/lib/empresa";
import { responderExcel } from "@/lib/excel";
import { hoyBogota } from "@/lib/formato";
import { esRolTercero, ROLES_TERCERO, type RolTercero } from "@/lib/maestros/terceros";
import { Hoja, responderPdf, TablaPdf } from "@/lib/pdf/base";

interface Fila { tipo: string; id: string; activo: number; nombre: string; direccion: string; telefono: string; email: string }

/** /panel/terceros/exportar?rol=corretaje|fianza|seguro&formato=pdf|xlsx */
export async function GET(req: Request) {
  await exigirUsuario("tercero_ver");
  const url = new URL(req.url);
  const r = url.searchParams.get("rol");
  const rol: RolTercero = esRolTercero(r) ? r : "corretaje";
  const formato = url.searchParams.get("formato") === "xlsx" ? "xlsx" : "pdf";

  const crudos = ok(await db().from(`terceros_${rol}`).select("tipo, id, activo, terceros(nombre, direccion, telefono, email)")) as {
    tipo: string; id: string; activo: number; terceros: { nombre: string; direccion: string; telefono: string; email: string } | null;
  }[];
  const filas: Fila[] = crudos
    .map((t) => ({
      tipo: t.tipo, id: t.id, activo: Number(t.activo), nombre: t.terceros?.nombre ?? "",
      direccion: t.terceros?.direccion ?? "", telefono: t.terceros?.telefono === "0" ? "" : t.terceros?.telefono ?? "", email: t.terceros?.email ?? "",
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  const titulo = `Terceros de ${ROLES_TERCERO[rol].nombre.toLowerCase()}`;
  const nombre = `terceros_${rol}_${hoyBogota().replace(/-/g, "")}`;
  const estado = (f: Fila) => (f.activo === 1 ? "Activo" : "Inactivo");

  if (formato === "xlsx") {
    return responderExcel(`${nombre}.xlsx`, [
      {
        nombre: ROLES_TERCERO[rol].plural,
        columnas: [
          { titulo: "Tipo", valor: (f: Fila) => f.tipo, ancho: 6 },
          { titulo: "Identificación", valor: (f: Fila) => f.id, ancho: 16 },
          { titulo: "Nombre", valor: (f: Fila) => f.nombre, ancho: 40 },
          { titulo: "Dirección", valor: (f: Fila) => f.direccion, ancho: 30 },
          { titulo: "Teléfono", valor: (f: Fila) => f.telefono, ancho: 14 },
          { titulo: "Correo", valor: (f: Fila) => f.email, ancho: 28 },
          { titulo: "Estado", valor: estado, ancho: 10 },
        ],
        filas,
      },
    ]);
  }

  const empresa = await obtenerEmpresa();
  return responderPdf(
    <Document title={titulo}>
      <Hoja empresa={empresa} titulo={titulo} subtitulo={`${filas.length} tercero(s)`}>
        <TablaPdf<Fila>
          columnas={[
            { titulo: "Identificación", ancho: 1.3, valor: (f) => `${f.tipo} ${f.id}` },
            { titulo: "Nombre", ancho: 2.8, valor: (f) => f.nombre },
            { titulo: "Teléfono", ancho: 1.1, valor: (f) => f.telefono },
            { titulo: "Correo", ancho: 2, valor: (f) => f.email },
            { titulo: "Estado", ancho: 0.8, valor: estado },
          ]}
          filas={filas}
        />
      </Hoja>
    </Document>,
    `${nombre}.pdf`,
  );
}
