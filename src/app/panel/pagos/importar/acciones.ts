"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { celdaANumero, leerExcel } from "@/lib/excel";
import { registrarPago, type CobroSeguro } from "@/lib/finanzas/motor";
import { hoyBogota } from "@/lib/formato";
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
}

/**
 * Importación masiva de pagos (PagosModelo::importar). Una fecha de pago para todo el
 * archivo; columnas "Credito" y "Valor" (en las primeras 8 columnas, sin distinguir
 * mayúsculas). Cada fila se calcula con el motor y se guarda con registrar_pago, en el
 * orden del archivo. Una fila con error no detiene las demás.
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

  const resultados: FilaImportacion[] = [];
  for (let i = 0; i < hoja.filas.length; i++) {
    const fila = i + 2;
    const celdaCredito = hoja.filas[i][colCredito];
    const credito = celdaCredito === null ? "" : String(celdaCredito).trim();
    const valor = celdaANumero(hoja.filas[i][colValor] ?? null);
    const fallo = (mensaje: string) => resultados.push({ fila, credito, valor: Number.isFinite(valor) ? valor : null, ok: false, mensaje });

    if (!credito) { fallo("Falta el crédito."); continue; }
    if (!/^\d+$/.test(credito)) { fallo("El crédito debe ser un número."); continue; }
    if (!Number.isFinite(valor) || valor <= 0) { fallo("Falta el pago o no es un valor válido."); continue; }

    const c = ok(
      await db().from("creditos").select("consecutivo, estado, solicitudes(interes, cobro_seguro, seguro, tiempo_meses)").eq("consecutivo", Number(credito)).maybeSingle(),
    ) as { estado: number; solicitudes: { interes: number; cobro_seguro: number; seguro: number; tiempo_meses: number } } | null;
    if (!c) { fallo(`El crédito ${credito} no existe en la base de datos.`); continue; }
    if (![2, 3, 4].includes(c.estado)) { fallo("El crédito no está desembolsado y activo."); continue; }

    const ultimo = ok(
      await db().from("pagos").select("periodo, saldo, fecha").eq("credito", Number(credito)).order("periodo", { ascending: false }).limit(1).maybeSingle(),
    ) as { periodo: number; saldo: number; fecha: string } | null;
    if (!ultimo) { fallo("El crédito no tiene registro de desembolso."); continue; }

    const r = registrarPago({
      saldoAnterior: Number(ultimo.saldo), periodoAnterior: ultimo.periodo, fechaUltimoPago: ultimo.fecha, fecha, valor,
      interesEA: Number(c.solicitudes.interes), cobroSeguro: Number(c.solicitudes.cobro_seguro) as CobroSeguro, seguro: Number(c.solicitudes.seguro),
    });
    if (!r.ok) { fallo(r.mensaje); continue; }

    const { error } = await db().rpc("registrar_pago", {
      p_credito: Number(credito), p_periodo_anterior: ultimo.periodo, p_fecha: fecha, p_interes: r.interes, p_periodo: r.periodo,
      p_intereses: r.intereses, p_valor: valor, p_saldo: r.saldo, p_capital: r.capital, p_seguro: r.seguro, p_terminado: r.terminado, p_usuario: u.usuario,
    });
    if (error) { fallo(error.message); continue; }
    // Saldado automático, igual que al registrar el pago en la ficha: plan completo y residuo.
    let notaSaldado = "";
    if (!r.terminado && esResidual(c.estado, r.saldo, r.periodo, Number(c.solicitudes.tiempo_meses))) {
      try {
        const s = await saldarCredito(Number(credito), u.usuario, "automático");
        notaSaldado = s.ok ? " · residuo dado por pagado (Saldado)" : ` · no se pudo saldar el residuo: ${s.mensaje}`;
      } catch (e) {
        notaSaldado = ` · no se pudo saldar el residuo: ${e instanceof Error ? e.message : "error inesperado"}`;
      }
    }
    resultados.push({ fila, credito, valor, ok: true, mensaje: r.terminado ? `Cuota ${r.periodo}. El crédito quedó en cero y pasó a Terminado.` : `Cuota ${r.periodo} · saldo ${Math.round(r.saldo).toLocaleString("es-CO")}${notaSaldado}` });
  }

  const buenos = resultados.filter((x) => x.ok).length;
  revalidatePath("/panel/pagos");
  revalidatePath("/panel/creditos");
  revalidatePath("/panel");
  return {
    resumen: `Se importaron ${buenos} de ${resultados.length} pagos${buenos < resultados.length ? " con errores" : ""}.`,
    filas: resultados,
  };
}
