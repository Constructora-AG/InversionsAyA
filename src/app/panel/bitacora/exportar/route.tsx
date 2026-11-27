import { Document } from "@react-pdf/renderer";
import { usuarioActual } from "@/lib/auth/usuario";
import { obtenerEmpresa } from "@/lib/empresa";
import { responderExcel } from "@/lib/excel";
import { Hoja, responderPdf, TablaPdf } from "@/lib/pdf/base";
import { hoyBogota } from "@/lib/formato";
import { fechaHoraBogota } from "@/lib/admin/comun";
import { consultaBitacora, leerFiltros, type FilaLog } from "../consulta";

export async function GET(req: Request) {
  const u = await usuarioActual();
  if (!u?.esAdmin) return new Response("No autorizado", { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const f = leerFiltros(sp);
  const { data, error } = await consultaBitacora(f).limit(5000);
  if (error) return new Response(error.message, { status: 500 });
  const filas = (data ?? []) as FilaLog[];

  if (sp.formato === "xlsx") {
    return responderExcel(`bitacora_${hoyBogota()}.xlsx`, [
      {
        nombre: "Bitácora",
        filas,
        columnas: [
          { titulo: "Fecha (Colombia)", valor: (l: FilaLog) => fechaHoraBogota(l.fecha), ancho: 22 },
          { titulo: "Usuario", valor: (l: FilaLog) => l.usuario, ancho: 16 },
          { titulo: "Módulo", valor: (l: FilaLog) => l.modulo, ancho: 18 },
          { titulo: "Acción", valor: (l: FilaLog) => l.accion, ancho: 50 },
          { titulo: "Detalle", valor: (l: FilaLog) => l.extra, ancho: 30 },
        ],
      },
    ]);
  }

  const empresa = await obtenerEmpresa();
  const filtro = [f.usuario && `usuario ${f.usuario}`, f.modulo && `módulo ${f.modulo}`, f.desde && `desde ${f.desde}`, f.hasta && `hasta ${f.hasta}`].filter(Boolean).join(" · ");
  return responderPdf(
    <Document>
      <Hoja empresa={empresa} titulo="Bitácora del sistema" subtitulo={`${filas.length} registro(s)${filtro ? ` · ${filtro}` : ""}`} horizontal>
        <TablaPdf
          filas={filas}
          columnas={[
            { titulo: "Fecha", ancho: 2, valor: (l) => fechaHoraBogota(l.fecha) },
            { titulo: "Usuario", ancho: 1.3, valor: (l) => l.usuario },
            { titulo: "Módulo", ancho: 1.5, valor: (l) => l.modulo },
            { titulo: "Acción", ancho: 5, valor: (l) => l.accion },
            { titulo: "Detalle", ancho: 2.5, valor: (l) => l.extra },
          ]}
        />
      </Hoja>
    </Document>,
    `bitacora_${hoyBogota()}.pdf`,
  );
}
