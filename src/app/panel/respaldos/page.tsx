import type { Metadata } from "next";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { fechaHoraBogota } from "@/lib/admin/comun";
import { Aviso, Encabezado, Sello, Vacio } from "@/components/ui";
import { BotonAccion } from "@/components/BotonAccion";
import { eliminarRespaldo, solicitarRespaldo } from "./acciones";

export const metadata: Metadata = { title: "Respaldos" };

interface Solicitud { id: number; solicitado_por: string; solicitado_en: string; estado: string; archivo: string | null; mensaje: string | null; terminado_en: string | null }

const tamano = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const TONO: Record<string, "verde" | "ocre" | "terracota" | "gris"> = { listo: "verde", pendiente: "ocre", en_proceso: "ocre", error: "terracota" };

export default async function Respaldos() {
  await exigirUsuario("superadmin");
  const [lista, colaR] = await Promise.all([
    db().storage.from("respaldos").list("", { limit: 200, sortBy: { column: "created_at", order: "desc" } }),
    db().from("respaldos_solicitudes").select("*").order("id", { ascending: false }).limit(5),
  ]);
  const archivos = (lista.data ?? []).filter((a) => a.name.endsWith(".dump"));
  const cola = ok(colaR) as Solicitud[];
  const enCurso = cola.some((s) => s.estado === "pendiente" || s.estado === "en_proceso");

  return (
    <>
      <Encabezado rotulo="Sistema · Solo superadmin" titulo="Respaldos">
        Copia diaria de la base de datos a las 03:00 (hora de Colombia), guardada 31 días en un almacenamiento privado.
      </Encabezado>

      {lista.error && <div className="mb-6"><Aviso tono="terracota">No se pudo leer el almacenamiento: {lista.error.message}</Aviso></div>}

      <div className="grid grid-cols-1 gap-10 xl:grid-cols-[1fr_20rem]">
        <section className="min-w-0">
          {archivos.length === 0 ? (
            <Vacio>Aún no hay respaldos.</Vacio>
          ) : (
            <div className="overflow-x-auto">
              <table className="tabla">
                <thead><tr><th>Archivo</th><th>Creado</th><th className="num">Tamaño</th><th>Tipo</th><th /></tr></thead>
                <tbody>
                  {archivos.map((a) => (
                    <tr key={a.name}>
                      <td className="font-mono text-xs">{a.name}</td>
                      <td className="whitespace-nowrap text-sm">{fechaHoraBogota(a.created_at)}</td>
                      <td className="num text-sm">{tamano(Number(a.metadata?.size ?? 0))}</td>
                      <td><Sello tono={a.name.includes("_manual") ? "ocre" : "gris"}>{a.name.includes("_manual") ? "Manual" : "Automático"}</Sello></td>
                      <td className="whitespace-nowrap">
                        <div className="flex items-start gap-2">
                          <a href={`/panel/respaldos/descargar?archivo=${encodeURIComponent(a.name)}`} className="boton-sec !py-1">Descargar</a>
                          <div className="w-28">
                            <BotonAccion accion={eliminarRespaldo.bind(null, a.name)} etiqueta="Eliminar" variante="peligro" confirmar={`¿Eliminar ${a.name}?`} />
                          </div>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside className="space-y-5 xl:sticky xl:top-8 xl:self-start">
          <div className="space-y-3 border-[1.5px] border-tinta bg-hoja p-5">
            <h2 className="cifra text-lg">Respaldo manual</h2>
            <p className="text-xs text-tinta-3">Se procesa en el servidor en menos de 5 minutos. Recargue la página para ver el resultado.</p>
            {enCurso ? <Aviso>Hay un respaldo en cola.</Aviso> : <BotonAccion accion={solicitarRespaldo} etiqueta="Crear respaldo ahora" />}
          </div>
          {cola.length > 0 && (
            <div className="border border-filete p-5">
              <h2 className="rotulo mb-3">Solicitudes recientes</h2>
              <ul className="space-y-3 text-sm">
                {cola.map((s) => (
                  <li key={s.id}>
                    <Sello tono={TONO[s.estado] ?? "gris"}>{s.estado.replace("_", " ")}</Sello>
                    <span className="ml-2 text-xs text-tinta-3">{fechaHoraBogota(s.solicitado_en)} · {s.solicitado_por}</span>
                    {s.mensaje && <p className="mt-1 text-xs text-terracota">{s.mensaje}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-xs text-tinta-3">
            Restaurar: <code className="font-mono">pg_restore --clean --if-exists --no-owner</code> sobre la base de Supabase (ver README en el servidor, /data/aya-respaldos).
          </p>
        </aside>
      </div>
    </>
  );
}
