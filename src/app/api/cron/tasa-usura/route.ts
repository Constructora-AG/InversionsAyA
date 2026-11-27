import { guardarUsura, obtenerInfoUsura, obtenerUsuraDeWeb } from "@/lib/usura";

/** Cron diario: si la tasa de usura no existe o tiene 30+ días, la actualiza desde la web (TasaUsuraModelo::obtener). */
export async function GET(req: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || req.headers.get("authorization") !== `Bearer ${secreto}`) {
    return Response.json({ error: "No autorizado" }, { status: 401 });
  }
  const info = await obtenerInfoUsura();
  if (info.tasa > 0 && info.diasDesde < 30) return Response.json({ ok: true, accion: "sin cambios", tasa: info.tasa });
  const tasa = await obtenerUsuraDeWeb();
  if (tasa <= 0) return Response.json({ ok: false, accion: "no se pudo consultar la web", tasa: info.tasa });
  await guardarUsura(tasa, "web");
  return Response.json({ ok: true, accion: "actualizada", tasa });
}
