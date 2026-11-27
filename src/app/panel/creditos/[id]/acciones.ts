"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { registrarPago, type CobroSeguro } from "@/lib/finanzas/motor";
import { hoyBogota } from "@/lib/formato";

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
