import { db } from "@/lib/db";

/** Cron diario: recalcula la bandera clientes.moroso (actualizarTodosLosMorosos). */
export async function GET(req: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || req.headers.get("authorization") !== `Bearer ${secreto}`) {
    return Response.json({ error: "No autorizado" }, { status: 401 });
  }
  const { data, error } = await db().rpc("actualizar_todos_los_morosos");
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ ok: true, resultado: data });
}
