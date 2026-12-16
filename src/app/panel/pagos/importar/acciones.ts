"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { celdaANumero, leerExcel } from "@/lib/excel";
import { registrarPago, type CobroSeguro } from "@/lib/finanzas/motor";
import { fecha as fechaCorta, hoyBogota } from "@/lib/formato";
import { mismoValor, type FilaDeArchivo } from "@/lib/creditos/pagos-iguales";
import { importadasConOtraFecha, pagoIgualRegistrado } from "@/lib/creditos/pagos-registrados";
import { esResidual } from "@/lib/creditos/saldado";
import { saldarCredito } from "@/lib/creditos/saldar";

export interface FilaImportacion {
  fila: number;
  credito: string;
  valor: number | null;
  ok: boolean;
  mensaje: string;
}

export interface EstadoImportacion {
  error?: string;
  resumen?: string;
  filas?: FilaImportacion[];
  /** Fecha con la que quedaron los pagos. */
  fecha?: string;
  /** No se importó nada: el archivo parece ya importado con otra fecha y hay que confirmarlo. */
  confirmar?: string;
}

/**
 * Importación masiva de pagos (PagosModelo::importar). Una fecha de pago para todo el
 * archivo; columnas "Credito" y "Valor" (en las primeras 8 columnas, sin distinguir
 * mayúsculas). Cada fila se calcula con el motor y se guarda con registrar_pago, en el
 * orden del archivo. Una fila con error no detiene las demás. Un pago que ya existe (mismo crédito,
 * fecha y valor) se omite, así que volver a subir un archivo a medias CON LA MISMA FECHA no duplica
 * nada; si parece importado con otra fecha, se pide confirmación antes de registrar.
 */
export async function importarPagos(_prev: EstadoImportacion, form: FormData): Promise<EstadoImportacion> {
  const u = await exigirUsuario("pago_nuevo");
  const fecha = String(form.get("fecha") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { error: "Escriba la fecha de pago." };
  if (fecha > hoyBogota()) return { error: "La fecha de pago no puede ser posterior a hoy." };

  let hoja;
  try {
    // Límite de 3,5 MB: Server Actions admite 4 MB (next.config.ts) y Vercel 4,5 MB por petición.
    hoja = await leerExcel(form.get("archivo") as File, 3.5 * 1024 * 1024);
  } catch (e) {
    return { error: (e as Error).message };
  }
  if (hoja.filas.length === 0) return { error: "El libro de Excel no tiene datos." };
  const encab = hoja.encabezados.slice(0, 8).map((h) => h.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toUpperCase());
  const colCredito = encab.indexOf("CREDITO");
  const colValor = encab.indexOf("VALOR");
  if (colCredito < 0) return { error: "La columna Crédito no está en el libro de Excel." };
  if (colValor < 0) return { error: "La columna Valor no está en el libro de Excel." };

  const entradas = hoja.filas.map((f) => ({
    credito: String(f[colCredito] ?? "").trim(),
    valor: celdaANumero(f[colValor] ?? null),
  }));

  if (form.get("confirmar_otra_fecha") !== "1") {
    const validas = entradas.filter((e) => /^\d+$/.test(e.credito) && e.valor > 0).map((e) => ({ credito: Number(e.credito), valor: e.valor }));
    let parecidas;
    try {
      parecidas = await importadasConOtraFecha(validas, fecha);
    } catch (e) {
      console.error("Importar pagos: no se pudo comprobar si el archivo ya se importó", e);
      return { error: "No se pudo comprobar si el archivo ya se había importado. No se registró nada: intente de nuevo." };
    }
    if (parecidas.length > 0) {
      const fechas = [...new Set(parecidas.map((p) => p.fecha))].sort().map((f) => fechaCorta(f)).join(", ");
      return {
        confirmar: `No se importó nada. ${parecidas.length} de ${entradas.length} filas ya tienen un pago del mismo valor con otra fecha cercana (${fechas}). Si ya había importado este archivo, use esa misma fecha: los pagos que ya están se omiten.`,
      };
    }
  }

  const resultados: FilaImportacion[] = [];
  const registradas: FilaDeArchivo[] = [];
  for (const [i, { credito, valor }] of entradas.entries()) {
    let r: ResultadoFila;
    try {
      const enEsteArchivo = registradas.some((x) => x.credito === Number(credito) && mismoValor(x.valor, valor));
      r = enEsteArchivo
        ? { ok: false, mensaje: "Fila repetida: este archivo ya trae otra igual, y esa sí quedó registrada. Si son dos pagos, registre el segundo desde la ficha del crédito." }
        : await importarFila(credito, valor, fecha, u.usuario);
      if (r.ok) registradas.push({ credito: Number(credito), valor });
    } catch (e) {
      // Un fallo de la base en una fila no puede ocultar lo que ya se registró en las anteriores.
      console.error("Importar pagos: fallo inesperado en una fila", e);
      r = { ok: false, mensaje: "No se pudo confirmar si quedó registrado. Vuelva a subir el archivo: si ya está, se omite." };
    }
    resultados.push({ fila: i + 2, credito, valor: Number.isFinite(valor) ? valor : null, ...r });
  }

  const buenos = resultados.filter((x) => x.ok).length;
  revalidatePath("/panel/pagos");
  revalidatePath("/panel/creditos");
  revalidatePath("/panel");
  return {
    resumen: `Se importaron ${buenos} de ${resultados.length} pagos${buenos < resultados.length ? " con errores" : ""}.`,
    filas: resultados,
    fecha,
  };
}

type ResultadoFila = Pick<FilaImportacion, "ok" | "mensaje">;

/** Valida, calcula y registra el pago de una fila. */
async function importarFila(credito: string, valor: number, fecha: string, usuario: string): Promise<ResultadoFila> {
  const fallo = (mensaje: string): ResultadoFila => ({ ok: false, mensaje });

  if (!credito) return fallo("Falta el crédito.");
  if (!/^\d+$/.test(credito)) return fallo("El crédito debe ser un número.");
  if (!Number.isFinite(valor) || valor <= 0) return fallo("Falta el pago o no es un valor válido.");

  const c = ok(
    await db().from("creditos").select("consecutivo, estado, solicitudes(interes, cobro_seguro, seguro, tiempo_meses)").eq("consecutivo", Number(credito)).maybeSingle(),
  ) as { estado: number; solicitudes: { interes: number; cobro_seguro: number; seguro: number; tiempo_meses: number } } | null;
  if (!c) return fallo(`El crédito ${credito} no existe en la base de datos.`);

  const ultimo = ok(
    await db().from("pagos").select("periodo, saldo, fecha").eq("credito", Number(credito)).order("periodo", { ascending: false }).limit(1).maybeSingle(),
  ) as { periodo: number; saldo: number; fecha: string } | null;

  // Antes que el estado: el pago repetido pudo ser el que terminó el crédito.
  if (await pagoIgualRegistrado(Number(credito), fecha, valor)) {
    return fallo("Ya estaba registrado: el crédito tiene un pago con esta fecha y este valor. Si es otro pago, regístrelo desde la ficha del crédito.");
  }
  if (![2, 3, 4].includes(c.estado)) return fallo("El crédito no está desembolsado y activo.");
  if (!ultimo) return fallo("El crédito no tiene registro de desembolso.");

  const r = registrarPago({
    saldoAnterior: Number(ultimo.saldo), periodoAnterior: ultimo.periodo, fechaUltimoPago: ultimo.fecha, fecha, valor,
    interesEA: Number(c.solicitudes.interes), cobroSeguro: Number(c.solicitudes.cobro_seguro) as CobroSeguro, seguro: Number(c.solicitudes.seguro),
  });
  if (!r.ok) return fallo(r.mensaje);

  const { error } = await db().rpc("registrar_pago", {
    p_credito: Number(credito), p_periodo_anterior: ultimo.periodo, p_fecha: fecha, p_interes: r.interes, p_periodo: r.periodo,
    p_intereses: r.intereses, p_valor: valor, p_saldo: r.saldo, p_capital: r.capital, p_seguro: r.seguro, p_terminado: r.terminado, p_usuario: usuario,
  });
  if (error) return fallo(error.message);
  if (r.terminado) return { ok: true, mensaje: `Cuota ${r.periodo}. El crédito quedó en cero y pasó a Terminado.` };

  // Saldado automático, igual que al registrar el pago en la ficha: plan completo y residuo.
  let notaSaldado = "";
  if (esResidual(c.estado, r.saldo, r.periodo, Number(c.solicitudes.tiempo_meses))) {
    try {
      const s = await saldarCredito(Number(credito), usuario, "automático");
      notaSaldado = s.ok ? " · residuo dado por pagado (Saldado)" : ` · no se pudo saldar el residuo: ${s.mensaje}`;
    } catch (e) {
      notaSaldado = ` · no se pudo saldar el residuo: ${e instanceof Error ? e.message : "error inesperado"}`;
    }
  }
  return { ok: true, mensaje: `Cuota ${r.periodo} · saldo ${Math.round(r.saldo).toLocaleString("es-CO")}${notaSaldado}` };
}
