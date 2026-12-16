/** Recursos de la API v2 que pueden asignarse como scopes a una API key (configuracion/api_recursos.php). */
export const RECURSOS_API = [
  { id: "kpis", etiqueta: "Indicadores (KPIs)", grupo: "Indicadores" },
  { id: "cartera", etiqueta: "Resumen de cartera", grupo: "Indicadores" },
  { id: "cartera_rangos", etiqueta: "Cartera por rango de mora", grupo: "Indicadores" },
  { id: "mora", etiqueta: "Créditos en mora", grupo: "Indicadores" },
  { id: "proyeccion", etiqueta: "Proyección de cobros", grupo: "Indicadores" },
  { id: "rentabilidad", etiqueta: "Rentabilidad por línea", grupo: "Indicadores" },
  { id: "recaudo", etiqueta: "Recaudo por fechas", grupo: "Indicadores" },
  { id: "clasificacion", etiqueta: "Clasificación A-E", grupo: "Indicadores" },
  { id: "creditos", etiqueta: "Lista de créditos", grupo: "Créditos" },
  { id: "credito", etiqueta: "Detalle de crédito", grupo: "Créditos" },
  { id: "pagos", etiqueta: "Pagos de un crédito", grupo: "Créditos" },
  { id: "amortizacion", etiqueta: "Plan de pagos de un crédito", grupo: "Créditos" },
  { id: "solicitudes", etiqueta: "Solicitudes", grupo: "Solicitudes" },
  { id: "solicitud", etiqueta: "Detalle de solicitud", grupo: "Solicitudes" },
  { id: "clientes", etiqueta: "Lista de clientes", grupo: "Clientes" },
  { id: "cliente", etiqueta: "Detalle de cliente", grupo: "Clientes" },
  { id: "pagadurias", etiqueta: "Pagadurías", grupo: "Catálogos" },
  { id: "pagaduria", etiqueta: "Detalle de pagaduría", grupo: "Catálogos" },
  { id: "lineas", etiqueta: "Líneas de crédito", grupo: "Catálogos" },
  { id: "tasa_usura", etiqueta: "Tasa de usura", grupo: "Catálogos" },
  { id: "terceros", etiqueta: "Aseguradoras, afianzadoras y corredores", grupo: "Catálogos" },
] as const;

export const IDS_RECURSOS: string[] = RECURSOS_API.map((r) => r.id);

/**
 * '*' o lista CSV de recursos válidos. A diferencia de normalizarScopes() del original, una lista vacía
 * o sin ningún recurso válido devuelve "" (sin acceso), no '*'.
 */
export function normalizarScopes(entrada: string[] | string): string {
  const lista = (Array.isArray(entrada) ? entrada : entrada.split(","))
    .map((s) => s.trim())
    .filter(Boolean);
  if (lista.includes("*")) return "*";
  const validos = [...new Set(lista.filter((s) => IDS_RECURSOS.includes(s)))];
  return validos.length === IDS_RECURSOS.length ? "*" : validos.join(",");
}
