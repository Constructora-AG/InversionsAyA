"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { generarPlan, type CobroSeguro } from "@/lib/finanzas/motor";
import { planConExtraordinariasPactadas, tablaParaGuardar } from "@/lib/finanzas/extraordinarias";
import { cargarPactadas } from "@/lib/solicitudes/extraordinarias";
import type { EstadoAccion } from "@/components/BotonAccion";

function refrescar(solicitud: number) {
  revalidatePath(`/panel/solicitudes/${solicitud}`);
  revalidatePath("/panel/solicitudes");
  revalidatePath("/panel/creditos");
  revalidatePath("/panel");
}

export async function decidir(solicitud: number, estado: 1 | 2 | 3, _prev: EstadoAccion, _form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario("solicitud_aprobacion");
  const { data, error } = await db().rpc("decidir_solicitud", { p_solicitud: solicitud, p_estado: estado, p_usuario: u.usuario });
  if (error) return { error: error.message };
  refrescar(solicitud);
  if (estado === 1 && data) redirect(`/panel/creditos/${data}?aprobado=1`);
  return { ok: true, mensaje: estado === 2 ? "Solicitud rechazada." : "Solicitud marcada en proceso." };
}

/** "1.234.567" o "1234567,5" → número. */
function aNumero(t: string): number {
  const s = t.trim().replace(/\s|\$/g, "");
  if (!s) return NaN;
  return Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/\.(?=\d{3}(\D|$))/g, ""));
}

/**
 * Modifica una solicitud pendiente o en proceso y la deja En proceso (3), Aprobada (1) o
 * Rechazada (2). Réplica de modificar_en_proceso / modificar_aprobado / modificar_rechazado:
 * se pueden ajustar monto, plazo, tasa, seguro, cuenta de desembolso y terceros; corretaje,
 * fianza, forma de cobro del seguro y periodicidad se mantienen. El plan se recalcula aquí.
 */
export async function modificarSolicitud(solicitud: number, _prev: EstadoAccion, form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario("solicitud_aprobacion");
  const decision = Number(form.get("decision"));
  if (![1, 2, 3].includes(decision)) return { error: "Decisión no válida." };

  const s = ok(
    await db()
      .from("solicitudes")
      .select("estado, corretaje, fianza, cobro_seguro, periodicidad, primera_cuota, lineas_creditos(minimo_prestamo, maximo_prestamo, plazo_minimo, plazo_maximo, corretaje_anual)")
      .eq("consecutivo", solicitud)
      .maybeSingle(),
  ) as { estado: number; corretaje: number; fianza: number; cobro_seguro: number; periodicidad: number; primera_cuota: string | null; lineas_creditos: { minimo_prestamo: number; maximo_prestamo: number; plazo_minimo: number; plazo_maximo: number; corretaje_anual: number } } | null;
  if (!s) return { error: "La solicitud no existe." };
  if (![0, 3].includes(s.estado)) return { error: "Solo se modifican solicitudes pendientes o en proceso." };

  const monto = aNumero(String(form.get("monto") ?? ""));
  const plazo = Number(form.get("plazo"));
  const interes = aNumero(String(form.get("interes") ?? ""));
  const seguro = aNumero(String(form.get("seguro") ?? ""));
  const banco = Number(form.get("banco") ?? 0);
  const cuenta = String(form.get("cuenta") ?? "").replace(/[^\d-]/g, "").slice(0, 100);
  const tipoCuenta = Number(form.get("tipo_cuenta") ?? 0);
  const l = s.lineas_creditos;

  if (!Number.isFinite(monto) || monto < Number(l.minimo_prestamo) || monto > Number(l.maximo_prestamo)) {
    return { error: `El monto debe estar entre ${Number(l.minimo_prestamo).toLocaleString("es-CO")} y ${Number(l.maximo_prestamo).toLocaleString("es-CO")}.` };
  }
  if (!Number.isInteger(plazo) || plazo < Number(l.plazo_minimo) || plazo > Number(l.plazo_maximo)) {
    return { error: `El plazo debe estar entre ${l.plazo_minimo} y ${l.plazo_maximo} cuotas.` };
  }
  if (!(interes > 0) || interes >= 100) return { error: "La tasa de interés no es válida." };
  if (!Number.isFinite(seguro) || seguro < 0) return { error: "El valor del seguro no es válido." };
  if (![0, 1, 2].includes(tipoCuenta)) return { error: "Tipo de cuenta no válido." };
  if (decision === 1 && (!banco || !cuenta)) return { error: "Para aprobar debe indicar el banco y la cuenta de desembolso." };
  if (banco) {
    const b = ok(await db().from("bancos").select("id").eq("id", banco).maybeSingle());
    if (!b) return { error: "El banco no es válido." };
  }

  // Terceros: "TIPO|ID", deben estar registrados en el rol correspondiente.
  const terceros: Record<string, [string, string]> = {};
  for (const rol of ["corretaje", "fianza", "seguro"] as const) {
    const [tipo, id] = String(form.get(`tercero_${rol}`) ?? "NIT|0").split("|");
    if (!tipo || id === undefined) return { error: `Seleccione el tercero de ${rol}.` };
    const t = ok(await db().from(`terceros_${rol}`).select("id").eq("tipo", tipo).eq("id", id).maybeSingle());
    if (!t) return { error: `El tercero de ${rol} no está registrado.` };
    terceros[rol] = [tipo, id];
  }

  const parametros = {
    monto, plazo, interesEA: interes, corretaje: Number(s.corretaje), fianza: Number(s.fianza), seguro,
    cobroSeguro: Number(s.cobro_seguro) as CobroSeguro, mensual: Number(s.periodicidad) !== 0, corretajeAnual: Number(l.corretaje_anual) === 1,
  };
  const plan = generarPlan(parametros);
  const ultima = plan.tabla.at(-1)!;
  if (!(plan.valorPagare >= monto) || Math.abs(ultima.saldo) > Math.max(1, plan.valorPagare * 0.001)) {
    return { error: "Con estos parámetros la tabla de amortización no salda el crédito." };
  }
  // Con extraordinarias pactadas, la cuota se vuelve a calcular descontándolas (igual en todo el plazo).
  const extras = await cargarPactadas(solicitud);
  let pactado: { valorCuota: number; valorPagare: number; tabla: ReturnType<typeof tablaParaGuardar> } | null = null;
  if (extras.length) {
    const sim = planConExtraordinariasPactadas(parametros, s.primera_cuota ?? "", extras);
    if (!sim.ok) return { error: `Con estas condiciones las extraordinarias pactadas no caben en el plan: ${sim.mensaje}` };
    pactado = { valorCuota: sim.plan.valorCuota, valorPagare: sim.plan.valorPagare, tabla: tablaParaGuardar(sim.plan) };
  }

  const { data, error } = await db().rpc("modificar_solicitud", {
    p_solicitud: solicitud,
    p_estado: decision,
    p_datos: {
      interes, seguro, tiempo_meses: plazo, monto_solicitado: monto, valor_cuota: pactado?.valorCuota ?? plan.valorCuota,
      valor_corretaje: plan.valorCorretaje, valor_fianza: plan.valorFianza, valor_pagare: pactado?.valorPagare ?? plan.valorPagare,
      banco, cuenta, tipo_cuenta: tipoCuenta,
      tipo_corretaje: terceros.corretaje[0], id_corretaje: terceros.corretaje[1],
      tipo_fianza: terceros.fianza[0], id_fianza: terceros.fianza[1],
      tipo_seguro: terceros.seguro[0], id_seguro: terceros.seguro[1],
    },
    p_tabla: pactado?.tabla ?? plan.tabla,
    p_usuario: u.usuario,
  });
  if (error) return { error: error.message };
  refrescar(solicitud);
  if (decision === 1 && data) redirect(`/panel/creditos/${data}?aprobado=1`);
  return { ok: true, mensaje: decision === 2 ? "La solicitud ha sido rechazada." : "La solicitud está en proceso." };
}

export async function anular(solicitud: number, _prev: EstadoAccion, _form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario("solicitud_anulacion");
  const { error } = await db().rpc("anular_solicitud", { p_solicitud: solicitud, p_usuario: u.usuario });
  if (error) return { error: error.message };
  refrescar(solicitud);
  return { ok: true, mensaje: "Solicitud anulada." };
}
