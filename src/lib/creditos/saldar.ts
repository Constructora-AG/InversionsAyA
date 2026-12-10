import "server-only";
import { db, ok } from "@/lib/db";
import {
  accionSaldado, ESTADO_SALDADO, ESTADOS_ACTIVOS, esResidual, estadoAnteriorDe, SALDO_RESIDUAL_MAXIMO, saldoBajo,
} from "./saldado";

export type Resultado = { ok: true; mensaje: string } | { ok: false; mensaje: string };

interface CreditoBase {
  consecutivo: number; estado: number; saldo: number | null; tipo_cliente: string; id_cliente: string;
  periodo_ultimo_pago: number | null; tiempo_meses: number; ultima_cuota: number;
}

const CAMPOS = "consecutivo, estado, saldo, tipo_cliente, id_cliente, periodo_ultimo_pago, tiempo_meses, ultima_cuota";
const pesos = (v: number) => `$${Math.round(v).toLocaleString("es-CO")}`;

async function leer(credito: number): Promise<CreditoBase | null> {
  return ok(await db().from("v_creditos").select(CAMPOS).eq("consecutivo", credito).maybeSingle()) as CreditoBase | null;
}

async function bitacora(usuario: string, accion: string, credito: number): Promise<string | null> {
  const { error } = await db().rpc("guardar_log", { p_usuario: usuario, p_modulo: "Créditos", p_accion: accion, p_extra: String(credito) });
  return error ? error.message : null;
}

/** Cambia el estado solo si el crédito sigue igual (estado y último pago). Devuelve si cambió. */
async function cambiarEstado(credito: number, de: number, a: number, ultimaCuota?: number): Promise<boolean> {
  let q = db().from("creditos").update({ estado: a }).eq("consecutivo", credito).eq("estado", de);
  if (ultimaCuota !== undefined) q = q.eq("ultima_cuota", ultimaCuota);
  return (ok(await q.select("consecutivo")) as unknown[]).length > 0;
}

/** Banderas del cliente (crédito vigente y mora). Un fallo aquí no deshace el cambio: se informa. */
async function actualizarCliente(tipo: string, id: string, conCredito: boolean): Promise<string | null> {
  try {
    if (!conCredito) {
      // Solo se libera si el cliente no tiene otro crédito activo.
      const otros = ok(
        await db().from("creditos").select("consecutivo, solicitudes!inner(tipo_cliente, id_cliente)")
          .in("estado", [...ESTADOS_ACTIVOS]).eq("solicitudes.tipo_cliente", tipo).eq("solicitudes.id_cliente", id).limit(1),
      ) as unknown[];
      if (!otros.length) ok(await db().from("clientes").update({ con_credito: 0 }).eq("tipo", tipo).eq("id", id));
    } else {
      ok(await db().from("clientes").update({ con_credito: 1 }).eq("tipo", tipo).eq("id", id));
    }
    ok(await db().rpc("actualizar_moroso", { p_tipo: tipo, p_id: id }));
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : "error inesperado";
  }
}

/**
 * Marca un crédito como «Saldado» (residuo condonado).
 *  - automático: solo residuos (todas las cuotas pagadas).
 *  - manual: cualquier saldo activo de $40.000 o menos (lo decide una persona).
 * Es seguro ante cambios simultáneos: si el último pago o el saldo cambian mientras tanto, no se
 * salda; y si no se puede registrar en la bitácora (necesaria para reabrir), se deshace.
 */
export async function saldarCredito(credito: number, usuario: string, forma: "automático" | "manual"): Promise<Resultado> {
  const c = await leer(credito);
  if (!c) return { ok: false, mensaje: "El crédito no existe." };
  const permitido = forma === "automático"
    ? esResidual(c.estado, c.saldo, c.periodo_ultimo_pago, Number(c.tiempo_meses))
    : saldoBajo(c.estado, c.saldo);
  if (!permitido) {
    return { ok: false, mensaje: `Solo se puede saldar un crédito activo con saldo de ${pesos(SALDO_RESIDUAL_MAXIMO)} o menos.` };
  }

  if (!(await cambiarEstado(credito, c.estado, ESTADO_SALDADO, Number(c.ultima_cuota)))) {
    return { ok: false, mensaje: "El crédito cambió mientras tanto (estado o pagos). Recargue la página e intente de nuevo." };
  }
  // Verificación posterior: el saldo pudo cambiar por un recálculo simultáneo.
  const despues = await leer(credito);
  if (!despues || Math.abs(Number(despues.saldo ?? 0) - Number(c.saldo ?? 0)) > 0.5 || Number(despues.ultima_cuota) !== Number(c.ultima_cuota)) {
    await cambiarEstado(credito, ESTADO_SALDADO, c.estado);
    return { ok: false, mensaje: "El saldo del crédito cambió mientras tanto. Recargue la página e intente de nuevo." };
  }
  // La bitácora guarda el estado anterior: sin ella no se podría reabrir correctamente.
  const falloLog = await bitacora(usuario, accionSaldado(credito, c.estado, Number(c.saldo), forma), credito);
  if (falloLog) {
    await cambiarEstado(credito, ESTADO_SALDADO, c.estado);
    return { ok: false, mensaje: `No se pudo registrar en la bitácora; el crédito no se saldó (${falloLog}).` };
  }

  const falloCliente = await actualizarCliente(c.tipo_cliente, c.id_cliente, false);
  return {
    ok: true,
    mensaje: `Crédito #${credito} saldado: el residuo de ${pesos(Number(c.saldo))} se dio por pagado.${
      falloCliente ? ` Atención: no se pudieron actualizar los datos del cliente (${falloCliente}); use «Actualizar morosos».` : ""
    }`,
  };
}

/** Deshace el saldado: el crédito vuelve al estado que tenía y el residuo vuelve a estar a cargo del cliente. */
export async function reabrirCredito(credito: number, usuario: string): Promise<Resultado> {
  const c = await leer(credito);
  if (!c) return { ok: false, mensaje: "El crédito no existe." };
  if (c.estado !== ESTADO_SALDADO) return { ok: false, mensaje: "El crédito no está saldado." };

  const ultimo = ok(
    await db().from("log").select("accion").eq("modulo", "Créditos").like("accion", `Crédito saldado (%) con consecutivo: ${credito};%`)
      .order("fecha", { ascending: false }).limit(1).maybeSingle(),
  ) as { accion: string } | null;
  const anterior = estadoAnteriorDe(ultimo?.accion);

  if (!(await cambiarEstado(credito, ESTADO_SALDADO, anterior))) {
    return { ok: false, mensaje: "El crédito cambió mientras tanto. Recargue la página e intente de nuevo." };
  }
  const falloLog = await bitacora(usuario, `Crédito reabierto con consecutivo: ${credito}; vuelve al estado ${anterior}`, credito);
  const falloCliente = await actualizarCliente(c.tipo_cliente, c.id_cliente, true);
  const avisos = [falloLog && `no se pudo registrar en la bitácora (${falloLog})`, falloCliente && `no se pudieron actualizar los datos del cliente (${falloCliente})`]
    .filter(Boolean).join("; ");
  return { ok: true, mensaje: `Crédito #${credito} reabierto.${avisos ? ` Atención: ${avisos}.` : ""}` };
}

/** Créditos activos con residuo (todas las cuotas pagadas y saldo de $40.000 o menos). */
export async function residuales(): Promise<CreditoBase[]> {
  const filas = ok(
    await db().from("v_creditos").select(CAMPOS).in("estado", [...ESTADOS_ACTIVOS]).gt("saldo", 0).lte("saldo", SALDO_RESIDUAL_MAXIMO).limit(10000),
  ) as CreditoBase[];
  return filas.filter((c) => esResidual(c.estado, c.saldo, c.periodo_ultimo_pago, Number(c.tiempo_meses)));
}

/** Consecutivos de los residuos, para excluirlos de las vistas normales. */
export async function idsResiduales(): Promise<number[]> {
  return (await residuales()).map((c) => c.consecutivo);
}

/** Filtro PostgREST «no está en la lista» para excluir residuos (null si no hay). */
export const sinIds = (ids: number[]) => (ids.length ? `(${ids.join(",")})` : null);

/** Aplica el saldado automático a los créditos existentes que ya son residuos. */
export async function saldarResiduales(usuario: string): Promise<{ saldados: number; errores: string[] }> {
  let saldados = 0;
  const errores: string[] = [];
  for (const c of await residuales()) {
    try {
      const r = await saldarCredito(c.consecutivo, usuario, "automático");
      if (r.ok) saldados++;
      else errores.push(`#${c.consecutivo}: ${r.mensaje}`);
    } catch (e) {
      errores.push(`#${c.consecutivo}: ${e instanceof Error ? e.message : "error inesperado"}`);
    }
  }
  return { saldados, errores };
}
