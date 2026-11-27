import { usuarioActual } from "@/lib/auth/usuario";
import { db } from "@/lib/db";
import { guardarLog } from "@/lib/empresa";

const NOMBRE_RE = /^respaldo_\d{4}-\d{2}-\d{2}_\d{6}_(auto|manual)\.dump$/;

/** Descarga un respaldo: URL firmada de 60 segundos del bucket privado. Solo superadmin. */
export async function GET(req: Request) {
  const u = await usuarioActual();
  if (!u?.esSuperadmin) return new Response("No autorizado", { status: 403 });
  const nombre = new URL(req.url).searchParams.get("archivo") ?? "";
  if (!NOMBRE_RE.test(nombre)) return new Response("Archivo no válido", { status: 400 });

  const { data, error } = await db().storage.from("respaldos").createSignedUrl(nombre, 60, { download: nombre });
  if (error || !data?.signedUrl) return new Response("No se encontró el respaldo", { status: 404 });
  await guardarLog(u.usuario, "Respaldos", "Descarga de respaldo", nombre);
  return Response.redirect(data.signedUrl, 302);
}
