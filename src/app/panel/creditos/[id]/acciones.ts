"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { registrarPago, type CobroSeguro } from "@/lib/finanzas/motor";
import { recalcularCredito } from "@/lib/finanzas/recalculo";
import { hoyBogota } from "@/lib/formato";
import { datosRecalculo } from "./datos";

export interface EstadoPago {
  ok?: boolean;
  error?: string;
  mensaje?: string;
}

/** "1.234.567,89" o "1234567.89" → número (no exportado: no es una acción). */
function aNumero(texto: string): number {
  const t = texto.trim().replace(/\s|\$/g, "");
  if (!t) return NaN;
  const normal = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/\.(?=\d{3}(\D|$))/g, "");
  return Number(normal);
}

export async function eliminarPago(credito: number, idPago: number, _prev: EstadoPago, _form: FormData): Promise<EstadoPago> {
  const u = await exigirUsuario("pago_nuevo");
  const { error } = await db().rpc("eliminar_pago", { p_credito: credito, p_id: idPago, p_usuario: u.usuario });
  if (error) return { error: error.message };
  revalidatePath(`/panel/creditos/${credito}`);
  revalidatePath("/panel/creditos");
  revalidatePath("/panel/pagos");
  revalidatePath("/panel");
  return { ok: true, mensaje: "El pago ha sido eliminado." };
}

export async function actualizarMorosos(_prev: EstadoPago, _form: FormData): Promise<EstadoPago> {
  await exigirUsuario("admin");
  const { data, error } = await db().rpc("actualizar_todos_los_morosos");
  if (error) return { error: error.message };
  const r = (Array.isArray(data) ? data[0] : data) as { procesados: number; en_mora: number };
  revalidatePath("/panel/creditos");
  revalidatePath("/panel/clientes");
  return { ok: true, mensaje: `Se actualizaron ${r.procesados} clientes. En mora: ${r.en_mora}.` };
}

export async function recalcularAccion(credito: number, _prev: EstadoPago, form: FormData): Promise<EstadoPago> {
  const u = await exigirUsuario("credito_desembolso");
  const d = await datosRecalculo(credito);
  if (!d) return { error: "Crédito no encontrado" };
  if (d.estado < 2) return { error: "El crédito no ha sido desembolsado" };

  const num = (k: string) => aNumero(String(form.get(k) ?? ""));
  const interes = num("interes");
  const seguro = num("seguro");
  const cobro = Number(form.get("cobro_seguro"));
  const cuotas = Number(form.get("cuotas_restantes"));
  const corretaje = num("corretaje");
  const fianza = num("fianza");
  if (![interes, seguro, corretaje, fianza].every((x) => Number.isFinite(x) && x >= 0)) return { error: "Revise los valores: deben ser números positivos." };
  if (!(interes > 0)) return { error: "La tasa de interés debe ser mayor a cero." };
  if (![0, 1, 2].includes(cobro)) return { error: "Forma de cobro del seguro no válida." };
  if (fianza >= 100) return { error: "La fianza debe ser menor a 100 %." };

  const r = recalcularCredito({
    montoSolicitado: d.montoSolicitado, interes, seguro, cobroSeguro: cobro as CobroSeguro, corretaje, fianza,
    corretajeAnual: d.corretajeAnual, mensual: d.mensual, cuotasRestantes: cuotas, pagos: d.pagos,
  });
  if (!r.ok) return { error: r.mensaje };

  const { error } = await db().rpc("recalcular_credito", {
    p_credito: credito,
    p_ultimo_periodo: d.ultimaCuota,
    p_pagare: r.pagareApertura,
    p_tabla: r.filas,
    p_pagos: r.pagos,
    p_sol: {
      interes, seguro, cobro_seguro: cobro, tiempo_meses: r.nuevoTiempo, corretaje, fianza,
      valor_cuota: r.nuevoValorCuota, valor_corretaje: r.valorCorretaje, valor_fianza: r.valorFianza, valor_pagare: r.valorPagare,
    },
    p_usuario: u.usuario,
  });
  if (error) return { error: error.message };
  revalidatePath(`/panel/creditos/${credito}`);
  revalidatePath("/panel/creditos");
  revalidatePath("/panel");
  return {
    ok: true,
    mensaje: `Crédito recalculado desde el inicio con los pagos realizados. Nueva cuota: $${Math.round(r.nuevoValorCuota).toLocaleString("es-CO")} — Saldo actual recalculado: $${Math.round(r.saldoReconstruido).toLocaleString("es-CO")}.`,
  };
}

export async function marcarDocumentosRecibidos(credito: number, _prev: EstadoPago, _form: FormData): Promise<EstadoPago> {
  const u = await exigirUsuario("credito_documento_recibido");
  const { error } = await db().rpc("documentos_recibidos", { p_credito: credito, p_usuario: u.usuario });
  if (error) return { error: error.message };
  revalidatePath(`/panel/creditos/${credito}`);
  revalidatePath("/panel/creditos");
  return { ok: true, mensaje: "Documentos marcados como recibidos." };
}

export async function desembolsar(credito: number, _prev: EstadoPago, form: FormData): Promise<EstadoPago> {
  const u = await exigirUsuario("credito_desembolso");
  const fechaDesembolso = String(form.get("fecha") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaDesembolso)) return { error: "Escriba la fecha del desembolso." };
  const { error } = await db().rpc("desembolsar_credito", { p_credito: credito, p_fecha: fechaDesembolso, p_usuario: u.usuario });
  if (error) return { error: error.message };
  revalidatePath(`/panel/creditos/${credito}`);
  revalidatePath("/panel/creditos");
  revalidatePath("/panel");
  return { ok: true, mensaje: "Crédito desembolsado. Ya puede recibir pagos." };
}

export async function registrarPagoAccion(credito: number, _prev: EstadoPago, form: FormData): Promise<EstadoPago> {
  const u = await exigirUsuario("pago_nuevo");

  const fechaPago = String(form.get("fecha") ?? "");
  const valor = aNumero(String(form.get("valor") ?? ""));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaPago)) return { error: "Escriba una fecha válida." };
  if (fechaPago > hoyBogota()) return { error: "La fecha de pago no puede ser posterior a hoy." };
  if (!Number.isFinite(valor) || valor <= 0) return { error: "El valor a pagar debe ser un número mayor a cero." };

  const c = ok(
    await db()
      .from("creditos")
      .select("consecutivo, estado, solicitudes(interes, cobro_seguro, seguro)")
      .eq("consecutivo", credito)
      .maybeSingle(),
  ) as { consecutivo: number; estado: number; solicitudes: { interes: number; cobro_seguro: number; seguro: number } } | null;
  if (!c) return { error: "El crédito no existe." };
  if (![2, 3, 4].includes(c.estado)) return { error: "Solo se registran pagos en créditos desembolsados y activos." };

  const ultimo = ok(
    await db().from("pagos").select("periodo, saldo, fecha").eq("credito", credito).order("periodo", { ascending: false }).limit(1).maybeSingle(),
  ) as { periodo: number; saldo: number; fecha: string } | null;
  if (!ultimo) return { error: "El crédito no tiene registro de desembolso (pago 0)." };

  const r = registrarPago({
    saldoAnterior: Number(ultimo.saldo),
    periodoAnterior: ultimo.periodo,
    fechaUltimoPago: ultimo.fecha,
    fecha: fechaPago,
    valor,
    interesEA: Number(c.solicitudes.interes),
    cobroSeguro: Number(c.solicitudes.cobro_seguro) as CobroSeguro,
    seguro: Number(c.solicitudes.seguro),
  });
  if (!r.ok) return { error: r.mensaje };

  const { error } = await db().rpc("registrar_pago", {
    p_credito: credito,
    p_periodo_anterior: ultimo.periodo,
    p_fecha: fechaPago,
    p_interes: r.interes,
    p_periodo: r.periodo,
    p_intereses: r.intereses,
    p_valor: valor,
    p_saldo: r.saldo,
    p_capital: r.capital,
    p_seguro: r.seguro,
    p_terminado: r.terminado,
    p_usuario: u.usuario,
  });
  if (error) return { error: error.message };

  revalidatePath(`/panel/creditos/${credito}`);
  revalidatePath("/panel/creditos");
  revalidatePath("/panel");
  return {
    ok: true,
    mensaje: r.terminado
      ? "Pago registrado. El crédito quedó saldado y pasó a Terminado."
      : `Pago de la cuota ${r.periodo} registrado.`,
  };
}
