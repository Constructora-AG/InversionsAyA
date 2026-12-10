"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { generarPlan, type CobroSeguro } from "@/lib/finanzas/motor";
import { planConExtraordinariasPactadas, tablaParaGuardar, type CuotaExtraordinaria } from "@/lib/finanzas/extraordinarias";

export interface Linea {
  id: number; nombre: string; interes: number; corretaje: number; fianza: number; seguro: number;
  cobro_seguro: number; minimo_prestamo: number; maximo_prestamo: number; plazo_minimo: number;
  plazo_maximo: number; periodicidad: number; directo: number; corretaje_anual: number;
}

export interface ClienteEncontrado {
  tipo: string; id: string; nombre: string; pagaduria: string; cargo: string; ingreso_promedio: number;
  moroso: number; con_credito: number; retirado: number;
  solicitudPendiente: number | null;
  lineas: Linea[];
}

const CAMPOS_LINEA =
  "id,nombre,interes,corretaje,fianza,seguro,cobro_seguro,minimo_prestamo,maximo_prestamo,plazo_minimo,plazo_maximo,periodicidad,directo,corretaje_anual";

async function lineasDePagaduria(tipo: string, id: string): Promise<Linea[]> {
  const rel = ok(
    await db().from("pagadurias_lineas_credito").select("linea_credito").eq("tipo_pagaduria", tipo).eq("id_pagaduria", id),
  ) as { linea_credito: number }[];
  if (rel.length === 0) return [];
  const lineas = ok(
    await db().from("lineas_creditos").select(CAMPOS_LINEA).in("id", rel.map((r) => r.linea_credito)).order("nombre"),
  ) as Linea[];
  return lineas.map((l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, k === "nombre" ? v : Number(v)])) as unknown as Linea);
}

export async function buscarCliente(tipo: string, id: string): Promise<{ error?: string; cliente?: ClienteEncontrado }> {
  await exigirUsuario("solicitud_nuevo");
  const idLimpio = id.replace(/[^\dA-Za-z-]/g, "");
  if (!idLimpio) return { error: "Escriba la identificación del cliente." };

  const c = ok(
    await db().from("v_clientes").select("*").eq("tipo", tipo).eq("id", idLimpio).maybeSingle(),
  ) as (Omit<ClienteEncontrado, "lineas" | "solicitudPendiente"> & { tipo_pagaduria: string; id_pagaduria: string }) | null;
  if (!c) return { error: "La identificación no se encuentra en la base de datos." };

  const pendiente = ok(
    await db().from("solicitudes").select("consecutivo").eq("estado", 0).eq("tipo_cliente", tipo).eq("id_cliente", idLimpio).limit(1).maybeSingle(),
  ) as { consecutivo: number } | null;

  return {
    cliente: {
      tipo: c.tipo, id: c.id, nombre: c.nombre, pagaduria: c.pagaduria, cargo: c.cargo,
      ingreso_promedio: Number(c.ingreso_promedio), moroso: c.moroso, con_credito: c.con_credito, retirado: c.retirado,
      solicitudPendiente: pendiente?.consecutivo ?? null,
      lineas: await lineasDePagaduria(c.tipo_pagaduria, c.id_pagaduria),
    },
  };
}

export interface EstadoSolicitud {
  error?: string;
}

export async function crearSolicitud(_prev: EstadoSolicitud, form: FormData): Promise<EstadoSolicitud> {
  const u = await exigirUsuario("solicitud_nuevo");

  const tipo = String(form.get("tipo_cliente") ?? "CC");
  const id = String(form.get("id_cliente") ?? "");
  const lineaId = Number(form.get("linea"));
  const monto = Number(String(form.get("monto") ?? "").replace(/\D/g, ""));
  const plazo = Number(form.get("plazo"));
  const banco = Number(form.get("banco") ?? 0);
  const cuenta = String(form.get("cuenta") ?? "").replace(/[^\d-]/g, "").slice(0, 100);
  const tipoCuenta = Number(form.get("tipo_cuenta") ?? 0);

  const { cliente, error } = await buscarCliente(tipo, id);
  if (!cliente) return { error: error ?? "Cliente no válido." };
  if (cliente.solicitudPendiente) return { error: `El cliente ya tiene la solicitud #${cliente.solicitudPendiente} pendiente.` };

  // Las condiciones salen de la línea guardada, nunca del navegador.
  const linea = cliente.lineas.find((l) => l.id === lineaId);
  if (!linea) return { error: "La línea de crédito no está habilitada para la pagaduría del cliente." };
  if (!Number.isFinite(monto) || monto < linea.minimo_prestamo || monto > linea.maximo_prestamo) {
    return { error: `El monto debe estar entre ${linea.minimo_prestamo.toLocaleString("es-CO")} y ${linea.maximo_prestamo.toLocaleString("es-CO")}.` };
  }
  if (!Number.isInteger(plazo) || plazo < linea.plazo_minimo || plazo > linea.plazo_maximo) {
    return { error: `El plazo debe estar entre ${linea.plazo_minimo} y ${linea.plazo_maximo} cuotas.` };
  }

  const parametros = {
    monto, plazo, interesEA: linea.interes, corretaje: linea.corretaje, fianza: linea.fianza, seguro: linea.seguro,
    cobroSeguro: linea.cobro_seguro as CobroSeguro, mensual: linea.periodicidad !== 0, corretajeAnual: linea.corretaje_anual === 1,
  };
  const plan = generarPlan(parametros);

  // Extraordinarias pactadas: se validan aquí con el mismo motor que la pantalla, nunca se confía en el navegador.
  const extras = leerExtraordinarias(form.get("extraordinarias"));
  if (extras === null) return { error: "Las cuotas extraordinarias no son válidas. Revíselas e intente de nuevo." };
  const primeraCuota = String(form.get("primera_cuota") ?? "");
  if (new Set(extras.map((x) => x.fecha)).size !== extras.length) {
    return { error: "Hay dos cuotas extraordinarias en la misma fecha: súmelas en una sola." };
  }
  // Con extraordinarias pactadas, la cuota se calcula descontándolas (igual en todo el plazo) y ese
  // es el plan que se guarda.
  let pactado: { valorCuota: number; valorPagare: number; tabla: ReturnType<typeof tablaParaGuardar> } | null = null;
  if (extras.length) {
    const sim = planConExtraordinariasPactadas(parametros, primeraCuota, extras);
    if (!sim.ok) return { error: `Cuotas extraordinarias: ${sim.mensaje}` };
    pactado = { valorCuota: sim.plan.valorCuota, valorPagare: sim.plan.valorPagare, tabla: tablaParaGuardar(sim.plan) };
  }
  const ultima = plan.tabla.at(-1)!;
  if (!(plan.valorPagare >= monto) || Math.abs(ultima.saldo) > Math.max(1, plan.valorPagare * 0.001)) {
    return { error: "Con estos parámetros la tabla de amortización no salda el crédito. Revise la línea." };
  }

  const { data, error: rpcError } = await db().rpc("crear_solicitud", {
    p_linea: linea.id,
    p_tipo_cliente: cliente.tipo,
    p_id_cliente: cliente.id,
    p_monto: monto,
    p_plazo: plazo,
    p_valor_pagare: pactado?.valorPagare ?? plan.valorPagare,
    p_valor_cuota: pactado?.valorCuota ?? plan.valorCuota,
    p_valor_corretaje: plan.valorCorretaje,
    p_valor_fianza: plan.valorFianza,
    p_banco: banco || 0,
    p_cuenta: cuenta,
    p_tipo_cuenta: [0, 1, 2].includes(tipoCuenta) ? tipoCuenta : 0,
    p_tabla: pactado?.tabla ?? plan.tabla,
    p_usuario: u.usuario,
    p_primera_cuota: extras.length ? primeraCuota : null,
    p_extraordinarias: extras,
  });
  if (rpcError) return { error: rpcError.message };

  revalidatePath("/panel/solicitudes");
  redirect(`/panel/solicitudes/${data}?creada=1`);
}

/** Lista de extraordinarias enviada por el formulario (JSON). null si el formato no es válido. */
function leerExtraordinarias(valor: FormDataEntryValue | null): CuotaExtraordinaria[] | null {
  if (valor === null || valor === "") return [];
  let datos: unknown;
  try {
    datos = JSON.parse(String(valor));
  } catch {
    return null;
  }
  if (!Array.isArray(datos) || datos.length > 60) return null;
  const extras: CuotaExtraordinaria[] = [];
  for (const x of datos) {
    const fecha = String((x as { fecha?: unknown })?.fecha ?? "");
    const valorExtra = Number((x as { valor?: unknown })?.valor);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !Number.isFinite(valorExtra) || valorExtra <= 0) return null;
    extras.push({ fecha, valor: valorExtra });
  }
  return extras;
}
