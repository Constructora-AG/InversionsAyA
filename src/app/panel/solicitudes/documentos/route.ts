import { usuarioActual } from "@/lib/auth/usuario";
import { cargarBorrador } from "@/lib/documentos/borrador";
import {
  camposWord, datosDelCliente, DOCUMENTOS_FIRMABLES, llenarLibranza, llenarWord, TIPOS_MIME, type DocumentoFirmable,
} from "@/lib/documentos/firmables";
import { hoyBogota } from "@/lib/formato";

/**
 * Documentos para firmar de una solicitud NUEVA, sin guardar, llenos con los datos del cliente.
 * GET ?doc=pagare|contrato|libranza&linea=ID&monto=N&plazo=N&tipo=CC&id=CEDULA
 */
export async function GET(req: Request) {
  const u = await usuarioActual();
  if (!u || !u.puede("solicitud_nuevo")) return new Response("No tiene permisos para crear solicitudes.", { status: 403 });
  const q = new URL(req.url).searchParams;
  const texto = (m: string, status = 400) => new Response(m, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

  const doc = q.get("doc") ?? "";
  if (!Object.hasOwn(DOCUMENTOS_FIRMABLES, doc)) return texto("Documento no válido.");
  const info = DOCUMENTOS_FIRMABLES[doc as DocumentoFirmable];

  const r = await cargarBorrador(q);
  if (!r.ok) return texto(r.mensaje);
  const datos = datosDelCliente(r.b, hoyBogota());
  if (!datos) return texto("Seleccione el cliente para generar los documentos.");

  const contenido =
    doc === "libranza"
      ? await llenarLibranza(r.b, datos)
      : await llenarWord(doc === "pagare" ? "pagare.docx" : "contrato-libranza.docx", camposWord(datos));

  const nombre = `${info.archivo}_${datos.documento}.${info.extension}`.replace(/[^\w.-]/g, "_");
  return new Response(new Uint8Array(contenido), {
    headers: {
      "Content-Type": TIPOS_MIME[info.extension],
      "Content-Disposition": `attachment; filename="${nombre}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
