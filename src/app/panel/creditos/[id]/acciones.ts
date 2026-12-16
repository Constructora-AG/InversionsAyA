"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { registrarPago, type CobroSeguro } from "@/lib/finanzas/motor";
import { recalcularCredito, redondear2 } from "@/lib/finanzas/recalculo";
import { proyectarTrasAbono } from "@/lib/finanzas/extraordinarias";
import { pagoIgualRegistrado } from "@/lib/creditos/pagos-registrados";
import { ESTADO_SALDADO, esResidual } from "@/lib/creditos/saldado";
import { reabrirCredito, saldarCredito, saldarResiduales } from "@/lib/creditos/saldar";
import { hoyBogota } from "@/lib/formato";
import { datosRecalculo } from "./datos";

export interface EstadoPago {
  ok?: boolean;
  error?: string;
  mensaje?: string;
  /** Ya hay un pago con la misma fecha y valor: el formulario pide confirmarlo. */
  repetido?: boolean;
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
  // Un crédito saldado no se modifica: eliminar un pago le devolvería saldo sin reabrirlo.
  const actual = ok(await db().from("creditos").select("estado").eq("consecutivo", credito).maybeSingle()) as { estado: number } | null;
  if (actual?.estado === ESTADO_SALDADO) return { error: "El crédito está saldado. Reábralo antes de eliminar pagos." };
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
  if (d.estado === ESTADO_SALDADO) return { error: "El crédito está saldado. Reábralo antes de recalcularlo." };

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
  const extraordinario = form.get("extraordinario") === "1";
  if (extraordinario && !u.puede("credito_desembolso")) {
    return { error: "Su usuario no puede registrar abonos extraordinarios: cambian la cuota y el plazo del crédito (permiso de recálculo)." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaPago)) return { error: "Escriba una fecha válida." };
  if (fechaPago > hoyBogota()) return { error: "La fecha de pago no puede ser posterior a hoy." };
  if (!Number.isFinite(valor) || valor <= 0) return { error: "El valor a pagar debe ser un número mayor a cero." };

  const c = ok(
    await db()
      .from("creditos")
      .select("consecutivo, estado, solicitud, solicitudes(interes, cobro_seguro, seguro, periodicidad, tiempo_meses, corretaje, fianza, valor_cuota, valor_corretaje, valor_fianza, valor_pagare, lineas_creditos(corretaje_anual))")
      .eq("consecutivo", credito)
      .maybeSingle(),
  ) as {
    consecutivo: number; estado: number; solicitud: number;
    solicitudes: DatosSolicitudAbono & {
      periodicidad: number; tiempo_meses: number; valor_cuota: number; lineas_creditos: { corretaje_anual: number } | null;
    };
  } | null;
  if (!c) return { error: "El crédito no existe." };
  if (![2, 3, 4].includes(c.estado)) return { error: "Solo se registran pagos en créditos desembolsados y activos." };

  const ultimo = ok(
    await db().from("pagos").select("periodo, saldo, fecha").eq("credito", credito).order("periodo", { ascending: false }).limit(1).maybeSingle(),
  ) as { periodo: number; saldo: number; fecha: string } | null;
  if (!ultimo) return { error: "El crédito no tiene registro de desembolso (pago 0)." };

  // El formulario dice sobre qué pago se calculó. Si ya hay otro, es un reenvío o lo registró otra persona.
  if (String(form.get("periodo_anterior") ?? "") !== String(ultimo.periodo)) {
    revalidatePath(`/panel/creditos/${credito}`);
    return { error: "Este crédito ya tiene un pago más reciente que el que mostraba la pantalla. No se registró nada: revise la lista de pagos antes de intentarlo de nuevo." };
  }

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

  const repetido = await pagoIgualRegistrado(credito, fechaPago, valor);
  if (repetido && form.get("confirmar_repetido") !== "1") {
    return { repetido: true, error: "Este crédito ya tiene un pago con la misma fecha y el mismo valor. Si de verdad es otro pago, marque la casilla de confirmación y regístrelo." };
  }

  // Abonos ya registrados: no cuentan como cuotas (número de cuota y aniversario del corretaje anual).
  const { count: abonosContados } = await db().from("pagos").select("id", { count: "exact", head: true }).eq("credito", credito).eq("extraordinario", true);
  const abonosPrevios = abonosContados ?? 0;

  // Abono extraordinario: se valida ANTES de registrar el pago, para no dejarlo a medias.
  const sol = c.solicitudes;
  let proyeccion: ProyeccionAbono | null = null;
  if (extraordinario && !r.terminado) {
    // Con extraordinarias pactadas la cuota ya las descontaba: se mantienen la cuota y el plazo.
    const { count: pactadas } = await db().from("solicitudes_extraordinarias").select("id", { count: "exact", head: true }).eq("solicitud", c.solicitud);
    const p = proyectarTrasAbono({
      saldo: r.saldo, periodoAbono: r.periodo, cuotasPendientes: Number(sol.tiempo_meses) - ultimo.periodo, valorCuota: Number(sol.valor_cuota),
      interesEA: Number(sol.interes), mensual: Number(sol.periodicidad) !== 0, seguro: Number(sol.seguro), cobroSeguro: Number(sol.cobro_seguro) as CobroSeguro,
      // Provisional: el recargo del corretaje anual se cobra sobre el saldo después del abono.
      corretajeAnual: Number(sol.lineas_creditos?.corretaje_anual) === 1
        ? { porcentaje: Number(sol.corretaje), cuotasPagadas: Math.max(0, ultimo.periodo - abonosPrevios) }
        : null,
      mantenerPlazo: (pactadas ?? 0) > 0,
    });
    if (!p.ok) return { error: p.mensaje };
    proyeccion = p;
  }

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
    // La marca de abono queda en el mismo pago (pagos.extraordinario), en la misma transacción.
    p_extraordinario: proyeccion !== null,
  });
  if (error) return { error: error.message };

  revalidatePath(`/panel/creditos/${credito}`);
  revalidatePath("/panel/creditos");
  revalidatePath("/panel");

  if (proyeccion) {
    // Recálculo de las cuotas futuras (el pago ya quedó marcado como abono).
    let fallo: string | null;
    try {
      fallo = await aplicarAbonoExtraordinario(credito, r.periodo, proyeccion, sol, u.usuario);
    } catch (e) {
      fallo = e instanceof Error ? e.message : "error inesperado.";
    }
    if (fallo) {
      return { error: `El abono extraordinario quedó registrado, pero no se pudieron recalcular las cuotas restantes: ${fallo} Use «Recalcular crédito».` };
    }
    const cuota = `$${Math.round(proyeccion.valorCuota).toLocaleString("es-CO")}`;
    const sigue = Math.abs(proyeccion.valorCuota - Number(sol.valor_cuota)) < 1 ? "sigue en" : "queda en";
    const recargo = proyeccion.recargaCorretaje > 0
      ? ` El recargo de corretaje anual del aniversario queda en $${Math.round(proyeccion.recargaCorretaje).toLocaleString("es-CO")} (sobre el saldo después del abono).`
      : "";
    return { ok: true, mensaje: `Abono extraordinario registrado. La cuota ${sigue} ${cuota} y quedan ${proyeccion.cuotasRestantes} cuotas.${recargo}` };
  }
  // Número de cuota visible: el período interno menos los abonos extraordinarios anteriores.
  const numeroCuota = r.periodo - abonosPrevios;
  if (r.terminado) return { ok: true, mensaje: "Pago registrado. El crédito quedó en cero y pasó a Terminado." };

  // Saldado automático: se pagaron todas las cuotas del plan y solo queda un residuo ($40.000 o menos).
  if (esResidual(c.estado, r.saldo, r.periodo, Number(sol.tiempo_meses))) {
    try {
      const s = await saldarCredito(credito, u.usuario, "automático");
      if (s.ok) {
        revalidatePath("/panel/pagos");
        return { ok: true, mensaje: `Pago de la cuota ${numeroCuota} registrado. ${s.mensaje}` };
      }
      return { ok: true, mensaje: `Pago de la cuota ${numeroCuota} registrado. No se pudo saldar el residuo: ${s.mensaje}` };
    } catch (e) {
      return { ok: true, mensaje: `Pago de la cuota ${numeroCuota} registrado. No se pudo saldar el residuo: ${e instanceof Error ? e.message : "error inesperado"}.` };
    }
  }
  return { ok: true, mensaje: `Pago de la cuota ${numeroCuota} registrado.` };
}

type ProyeccionAbono = Extract<ReturnType<typeof proyectarTrasAbono>, { ok: true }>;
interface DatosSolicitudAbono {
  interes: number; seguro: number; cobro_seguro: number; corretaje: number; fianza: number;
  valor_corretaje: number; valor_fianza: number; valor_pagare: number;
}

/**
 * Después de un abono extraordinario: reemplaza las cuotas futuras del plan y actualiza la cuota
 * y el plazo de la solicitud con recalcular_credito, pero SIN tocar los pagos registrados
 * (p_pagos vacío). Las filas ya pagadas del plan toman los valores reales de los pagos.
 * La marca de «extraordinario» queda en el pago (pagos.extraordinario), escrita por registrar_pago.
 */
async function aplicarAbonoExtraordinario(
  credito: number,
  periodoAbono: number,
  p: ProyeccionAbono,
  sol: DatosSolicitudAbono,
  usuario: string,
): Promise<string | null> {
  const pagos = ok(
    await db().from("pagos").select("periodo, interes, intereses, capital, amortizacion_cuota, saldo, seguro").eq("credito", credito).order("periodo"),
  ) as { periodo: number; interes: number; intereses: number; capital: number; amortizacion_cuota: number; saldo: number; seguro: number }[];
  const pago0 = pagos.find((x) => x.periodo === 0);
  if (!pago0) return "el crédito no tiene registro de desembolso.";

  const tabla = [
    ...pagos.filter((x) => x.periodo > 0).map((x) => ({
      periodo: x.periodo, interes: Number(x.interes), intereses: Number(x.intereses), capital: Number(x.capital),
      cuota: Number(x.amortizacion_cuota), saldo: Number(x.saldo), seguro: Number(x.seguro),
    })),
    ...p.filas.map((f) => ({
      periodo: f.periodo, interes: f.interes, intereses: redondear2(f.intereses), capital: redondear2(f.capital),
      cuota: redondear2(f.cuota), saldo: redondear2(f.saldo), seguro: redondear2(f.seguro),
    })),
  ];

  const { error } = await db().rpc("recalcular_credito", {
    p_credito: credito,
    p_ultimo_periodo: periodoAbono,
    p_pagare: Number(pago0.saldo),
    p_tabla: tabla,
    p_pagos: [],
    p_sol: {
      interes: Number(sol.interes), seguro: Number(sol.seguro), cobro_seguro: Number(sol.cobro_seguro), corretaje: Number(sol.corretaje),
      fianza: Number(sol.fianza), valor_corretaje: Number(sol.valor_corretaje), valor_fianza: Number(sol.valor_fianza),
      valor_pagare: Number(sol.valor_pagare), tiempo_meses: p.nuevoTiempo, valor_cuota: redondear2(p.valorCuota),
    },
    p_usuario: usuario,
  });
  if (error) return error.message;
  return null;
}

const revalidarCartera = (credito?: number) => {
  if (credito) revalidatePath(`/panel/creditos/${credito}`);
  revalidatePath("/panel/creditos");
  revalidatePath("/panel/pagos");
  revalidatePath("/panel");
};

/** Marca manualmente un crédito con saldo residual como «Saldado». Mismo permiso que el recálculo. */
export async function saldarAccion(credito: number, _prev: EstadoPago, _form: FormData): Promise<EstadoPago> {
  const u = await exigirUsuario("credito_desembolso");
  let r: Awaited<ReturnType<typeof saldarCredito>>;
  try {
    r = await saldarCredito(credito, u.usuario, "manual");
  } catch (e) {
    revalidarCartera(credito);
    return { error: `No se pudo saldar: ${e instanceof Error ? e.message : "error inesperado"}. Recargue la página para ver el estado actual.` };
  }
  if (!r.ok) return { error: r.mensaje };
  revalidarCartera(credito);
  return { ok: true, mensaje: r.mensaje };
}

/** Deshace el saldado: el crédito vuelve a su estado anterior y el residuo vuelve a cobrarse. */
export async function reabrirAccion(credito: number, _prev: EstadoPago, _form: FormData): Promise<EstadoPago> {
  const u = await exigirUsuario("credito_desembolso");
  let r: Awaited<ReturnType<typeof reabrirCredito>>;
  try {
    r = await reabrirCredito(credito, u.usuario);
  } catch (e) {
    revalidarCartera(credito);
    return { error: `No se pudo reabrir: ${e instanceof Error ? e.message : "error inesperado"}. Recargue la página para ver el estado actual.` };
  }
  if (!r.ok) return { error: r.mensaje };
  revalidarCartera(credito);
  return { ok: true, mensaje: r.mensaje };
}

/** Salda de una vez los créditos que ya pagaron todas sus cuotas y quedaron con un residuo. */
export async function saldarResidualesAccion(_prev: EstadoPago, _form: FormData): Promise<EstadoPago> {
  const u = await exigirUsuario("credito_desembolso");
  const { saldados, errores } = await saldarResiduales(u.usuario);
  revalidarCartera();
  if (errores.length) return { error: `Se saldaron ${saldados} créditos; ${errores.length} con error: ${errores.slice(0, 5).join(" · ")}` };
  return { ok: true, mensaje: saldados ? `Se saldaron ${saldados} créditos.` : "No hay créditos por saldar." };
}
