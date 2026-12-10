import "server-only";
import { db, ok } from "@/lib/db";
import { generarPlan, type CobroSeguro, type PlanCredito } from "@/lib/finanzas/motor";
import { planConExtraordinariasPactadas, type CuotaExtraordinaria, type PlanConExtras } from "@/lib/finanzas/extraordinarias";

/**
 * Solicitud NUEVA aún sin guardar, armada desde los parámetros de la URL:
 * ?linea=ID&monto=N&plazo=N[&tipo=CC&id=CEDULA]
 * Las condiciones salen de la línea en la base de datos y el plan se calcula aquí,
 * igual que al guardar. Lo usan la previsualización en PDF y los documentos para firmar.
 */
export interface Borrador {
  linea: Record<string, number | string>;
  monto: number;
  plazo: number;
  plan: PlanCredito;
  /** Fila de v_clientes, o null si no se indicó cliente. */
  cliente: Record<string, string | number> | null;
  /** Plan con extraordinarias pactadas (?primera=&extra=fecha,valor), si se pidió: cuota reducida, mismo plazo. */
  simulacion: PlanConExtras | null;
}

/** Lee ?extra=AAAA-MM-DD,valor (repetible). */
function leerExtraordinarias(q: URLSearchParams): CuotaExtraordinaria[] {
  return q.getAll("extra").map((t) => {
    const [fecha = "", valor = ""] = t.split(",");
    return { fecha, valor: Number(valor) };
  });
}

export async function cargarBorrador(q: URLSearchParams): Promise<{ ok: true; b: Borrador } | { ok: false; mensaje: string }> {
  const linea = ok(
    await db().from("lineas_creditos").select("*").eq("id", Number(q.get("linea"))).maybeSingle(),
  ) as Record<string, number | string> | null;
  if (!linea) return { ok: false, mensaje: "Seleccione una línea de crédito válida." };
  const monto = Number(String(q.get("monto") ?? "").replace(/\D/g, ""));
  const plazo = Number(q.get("plazo"));
  if (!monto || monto < Number(linea.minimo_prestamo) || monto > Number(linea.maximo_prestamo)) {
    return { ok: false, mensaje: "El monto está fuera del rango de la línea de crédito." };
  }
  if (!Number.isInteger(plazo) || plazo < Number(linea.plazo_minimo) || plazo > Number(linea.plazo_maximo)) {
    return { ok: false, mensaje: "El plazo está fuera del rango de la línea de crédito." };
  }

  const parametros = {
    monto, plazo, interesEA: Number(linea.interes), corretaje: Number(linea.corretaje), fianza: Number(linea.fianza), seguro: Number(linea.seguro),
    cobroSeguro: Number(linea.cobro_seguro) as CobroSeguro, mensual: Number(linea.periodicidad) !== 0, corretajeAnual: Number(linea.corretaje_anual) === 1,
  };
  const plan = generarPlan(parametros);

  const extras = leerExtraordinarias(q);
  let simulacion: PlanConExtras | null = null;
  if (extras.length) {
    const s = planConExtraordinariasPactadas(parametros, q.get("primera") ?? "", extras);
    if (!s.ok) return { ok: false, mensaje: s.mensaje };
    simulacion = s.plan;
  }

  const tipo = q.get("tipo") ?? "";
  const id = q.get("id") ?? "";
  const cliente = tipo && id
    ? (ok(await db().from("v_clientes").select("*").eq("tipo", tipo).eq("id", id).maybeSingle()) as Record<string, string | number> | null)
    : null;

  // La línea debe estar habilitada para la pagaduría del cliente, igual que al guardar la solicitud.
  if (cliente) {
    const habilitada = ok(
      await db()
        .from("pagadurias_lineas_credito")
        .select("linea_credito")
        .eq("tipo_pagaduria", cliente.tipo_pagaduria)
        .eq("id_pagaduria", cliente.id_pagaduria)
        .eq("linea_credito", Number(linea.id))
        .limit(1)
        .maybeSingle(),
    );
    if (!habilitada) return { ok: false, mensaje: "La línea de crédito no está habilitada para la pagaduría del cliente." };
  }

  return { ok: true, b: { linea, monto, plazo, plan, cliente, simulacion } };
}
