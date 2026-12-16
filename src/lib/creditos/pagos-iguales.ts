/**
 * Detección de pagos repetidos: mismo crédito, misma fecha y mismo valor. Sirve para que reenviar
 * el formulario o volver a subir el mismo Excel no registre dos veces la misma cuota.
 */
import { diasEntre } from "@/lib/finanzas/motor";

/** Diferencia menor a medio peso: los valores se guardan con decimales, pero se pagan en pesos. */
const TOLERANCIA = 0.5;

export interface PagoRegistrado {
  periodo: number;
  fecha: string;
  valor: number;
}

/**
 * Días en los que un pago del mismo valor con OTRA fecha hace sospechar que es el mismo archivo. Debe
 * ser menor que una quincena: dos nóminas seguidas traen los mismos valores y no son un error.
 */
export const DIAS_SOSPECHA = 10;

export const mismoValor = (a: number, b: number) => Math.abs(a - b) < TOLERANCIA;

/** Pago ya registrado con la misma fecha y valor (el desembolso, período 0, no cuenta). */
export function buscarPagoIgual(pagos: PagoRegistrado[], fecha: string, valor: number): PagoRegistrado | null {
  return pagos.find((p) => p.periodo > 0 && p.fecha.slice(0, 10) === fecha && mismoValor(p.valor, valor)) ?? null;
}

export interface FilaDeArchivo { credito: number; valor: number }

/**
 * Filas de un archivo que coinciden (crédito y valor) con un pago de fecha cercana pero distinta:
 * lo más probable es que el archivo ya se haya importado con esa otra fecha.
 */
export function coincidenciasOtraFecha(filas: FilaDeArchivo[], pagos: (PagoRegistrado & { credito: number })[], fecha: string) {
  return filas.flatMap((f) => {
    const p = pagos.find((x) => {
      const dia = x.fecha.slice(0, 10);
      return x.credito === f.credito && x.periodo > 0 && dia !== fecha && Math.abs(diasEntre(dia, fecha)) < DIAS_SOSPECHA && mismoValor(x.valor, f.valor);
    });
    return p ? [{ ...f, fecha: p.fecha.slice(0, 10) }] : [];
  });
}
