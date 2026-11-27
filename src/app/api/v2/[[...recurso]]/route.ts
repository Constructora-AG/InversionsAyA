import { db } from "@/lib/db";
import { estadoSistema } from "@/lib/bloqueo";
import { procesar, type LlaveAutenticada } from "@/lib/api/nucleo";

// API REST v2 de solo lectura (compatible con mcp-api/servidor.php). Ver src/lib/api/nucleo.ts.
export const dynamic = "force-dynamic";

const hoyBogota = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());

async function atender(req: Request): Promise<Response> {
  const r = await procesar(
    { metodo: req.method, url: req.url, headers: req.headers },
    {
      bloqueo: async () => {
        const e = await estadoSistema();
        return { bloqueado: e.bloqueado, mensaje: e.mensaje_bloqueo };
      },
      autenticar: async (hash) => {
        const { data, error } = await db().rpc("api_v2_autenticar", { p_hash: hash, p_limite: 120 });
        if (error) throw new Error(error.message);
        return (data as LlaveAutenticada | null) ?? null;
      },
      rpc: async (funcion, args) => {
        const { data, error } = await db().rpc(funcion, args);
        if (error) throw new Error(error.message);
        return data;
      },
      hoy: hoyBogota,
    },
  );
  return new Response(r.status === 204 ? null : r.cuerpo, { status: r.status, headers: r.headers });
}

export const GET = atender;
export const OPTIONS = atender;
export const POST = atender;
export const PUT = atender;
export const PATCH = atender;
export const DELETE = atender;
