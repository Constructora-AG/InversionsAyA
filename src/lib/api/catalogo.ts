/**
 * Catálogo único de recursos de la API REST v2 (réplica de configuracion/api_recursos.php).
 * De aquí salen la validación de scopes, ?recurso=schema y ?recurso=openapi; el servidor MCP
 * (mcp-api/servidor.php) construye sus herramientas leyendo schema.
 */

export interface ParametroApi {
  nombre: string;
  tipo: "string" | "integer";
  requerido: boolean;
  descripcion: string;
  enum?: (string | number)[];
  minimo?: number;
  maximo?: number;
  defecto?: string | number;
  formato?: string;
}

export interface RecursoApi {
  etiqueta: string;
  grupo: string;
  descripcion: string;
  paginado: boolean;
  parametros: ParametroApi[];
}

const tipoId: ParametroApi = { nombre: "tipo", tipo: "string", requerido: true, descripcion: "Tipo de identificación (CC, CE, NIT, PA, ...)" };

const BASE: Record<string, RecursoApi> = {
  kpis: {
    etiqueta: "Indicadores (KPIs)",
    grupo: "Indicadores",
    descripcion:
      "Indicadores clave: cartera activa (créditos, monto desembolsado, saldo), créditos terminados, solicitudes pendientes, clientes (activos, morosos, con crédito), ingresos cobrados (intereses y seguros) y mora (créditos, saldo, tasa y % del saldo en mora).",
    paginado: false,
    parametros: [],
  },
  cartera: {
    etiqueta: "Resumen de cartera",
    grupo: "Indicadores",
    descripcion: "Cantidad de créditos y monto total agrupados por estado del crédito.",
    paginado: false,
    parametros: [],
  },
  cartera_rangos: {
    etiqueta: "Cartera por rango de mora",
    grupo: "Indicadores",
    descripcion: "Cartera activa con saldo agrupada por rangos de mora: al día, 1-30, 31-60, 61-90 y más de 90 días (cantidad y saldo).",
    paginado: false,
    parametros: [],
  },
  mora: {
    etiqueta: "Créditos en mora",
    grupo: "Indicadores",
    descripcion: "Créditos activos que hoy están en mora, con cliente, pagaduría, línea, saldo, fecha del último pago y días de mora.",
    paginado: false,
    parametros: [
      {
        nombre: "orden",
        tipo: "string",
        requerido: false,
        descripcion: "saldo = mayor saldo primero (impacto); dias = más antiguos primero",
        enum: ["saldo", "dias"],
        defecto: "saldo",
      },
    ],
  },
  proyeccion: {
    etiqueta: "Proyección de cobros",
    grupo: "Indicadores",
    descripcion:
      "Recaudo proyectado mes a mes a partir del mes actual, según las cuotas aún no pagadas del plan de amortización real de cada crédito activo.",
    paginado: false,
    parametros: [{ nombre: "meses", tipo: "integer", requerido: false, descripcion: "Meses a proyectar", minimo: 1, maximo: 24, defecto: 6 }],
  },
  rentabilidad: {
    etiqueta: "Rentabilidad por línea",
    grupo: "Indicadores",
    descripcion:
      "Por línea de crédito: número de créditos, monto total, intereses y seguros cobrados, ingresos totales y tasa de retorno (%). Excluye créditos pendientes y anulados.",
    paginado: false,
    parametros: [],
  },
  recaudo: {
    etiqueta: "Recaudo por fechas",
    grupo: "Indicadores",
    descripcion:
      "Pagos de cuotas recibidos en un rango de fechas: totales (capital, intereses, seguro, valor de cuotas) y detalle paginado. No incluye el registro inicial que se crea al desembolsar.",
    paginado: true,
    parametros: [
      { nombre: "desde", tipo: "string", requerido: false, formato: "date", descripcion: "Fecha inicial AAAA-MM-DD (por defecto, el primer día del mes actual)" },
      { nombre: "hasta", tipo: "string", requerido: false, formato: "date", descripcion: "Fecha final AAAA-MM-DD, incluida (por defecto, hoy)" },
    ],
  },
  clasificacion: {
    etiqueta: "Clasificación A-E",
    grupo: "Indicadores",
    descripcion:
      "Última clasificación de cartera A-E (criterios Superfinanciera): resumen por categoría, provisiones y detalle por crédito. Si no hay clasificación guardada, se calcula al vuelo.",
    paginado: false,
    parametros: [],
  },
  creditos: {
    etiqueta: "Lista de créditos",
    grupo: "Créditos",
    descripcion:
      "Lista paginada de créditos (más recientes primero) con cliente, pagaduría, línea, saldo actual y último pago. Se puede filtrar por estado y por cliente.",
    paginado: true,
    parametros: [
      {
        nombre: "estado",
        tipo: "integer",
        requerido: false,
        descripcion:
          "Estado del crédito: 0=Pendiente, 1=Documentos Recibidos, 2=Desembolsado, 3=Cobro Cartera, 4=Cobro Jurídico, 5=Terminado, 6=Anulado, 7=Saldado (residuo dado por pagado)",
        minimo: 0,
        maximo: 6,
      },
      { nombre: "tipo_cliente", tipo: "string", requerido: false, descripcion: "Tipo de identificación del cliente (usar junto con id_cliente)" },
      { nombre: "id_cliente", tipo: "string", requerido: false, descripcion: "Número de identificación del cliente (usar junto con tipo_cliente)" },
    ],
  },
  credito: {
    etiqueta: "Detalle de crédito",
    grupo: "Créditos",
    descripcion:
      "Detalle completo de un crédito por su consecutivo: condiciones, cliente, pagaduría, línea, saldo actual, último pago y cuotas pagadas.",
    paginado: false,
    parametros: [{ nombre: "id", tipo: "string", requerido: true, descripcion: "Consecutivo del crédito" }],
  },
  pagos: {
    etiqueta: "Pagos de un crédito",
    grupo: "Créditos",
    descripcion:
      "Historial de pagos de un crédito en orden de período (capital, intereses, seguro, valor de la cuota y saldo después de cada pago).",
    paginado: false,
    parametros: [{ nombre: "credito", tipo: "string", requerido: true, descripcion: "Consecutivo del crédito" }],
  },
  amortizacion: {
    etiqueta: "Plan de pagos de un crédito",
    grupo: "Créditos",
    descripcion:
      "Plan de amortización completo de un crédito: cada cuota con capital, intereses, seguro, valor y saldo, marcada como pagada o pendiente, más totales de lo pendiente.",
    paginado: false,
    parametros: [{ nombre: "credito", tipo: "string", requerido: true, descripcion: "Consecutivo del crédito" }],
  },
  solicitudes: {
    etiqueta: "Solicitudes",
    grupo: "Solicitudes",
    descripcion: "Lista paginada de solicitudes de crédito (más recientes primero). Se puede filtrar por estado y por cliente.",
    paginado: true,
    parametros: [
      {
        nombre: "estado",
        tipo: "integer",
        requerido: false,
        descripcion: "Estado de la solicitud: 0=Pendiente, 1=Aprobada, 2=Rechazada, 3=En Proceso, 4=Anulada",
        minimo: 0,
        maximo: 4,
      },
      { nombre: "tipo_cliente", tipo: "string", requerido: false, descripcion: "Tipo de identificación del cliente (usar junto con id_cliente)" },
      { nombre: "id_cliente", tipo: "string", requerido: false, descripcion: "Número de identificación del cliente (usar junto con tipo_cliente)" },
    ],
  },
  solicitud: {
    etiqueta: "Detalle de solicitud",
    grupo: "Solicitudes",
    descripcion:
      "Detalle completo de una solicitud de crédito por su consecutivo (condiciones, valores calculados, cliente, pagaduría, línea y crédito asociado si ya existe).",
    paginado: false,
    parametros: [{ nombre: "id", tipo: "string", requerido: true, descripcion: "Consecutivo de la solicitud" }],
  },
  clientes: {
    etiqueta: "Lista de clientes",
    grupo: "Clientes",
    descripcion:
      "Lista paginada de clientes activos (no retirados), ordenada por nombre. Permite buscar por nombre o número de documento y filtrar morosos.",
    paginado: true,
    parametros: [
      { nombre: "buscar", tipo: "string", requerido: false, descripcion: "Texto a buscar en el nombre o en el número de documento (mínimo 2 caracteres)" },
      { nombre: "morosos", tipo: "integer", requerido: false, descripcion: "1 = solo clientes en mora, 0 = solo clientes sin mora", enum: [0, 1] },
    ],
  },
  cliente: {
    etiqueta: "Detalle de cliente",
    grupo: "Clientes",
    descripcion: "Datos de un cliente (contacto, cargo, ingreso, pagaduría, estado) con sus créditos activos y el saldo de cada uno.",
    paginado: false,
    parametros: [tipoId, { nombre: "id", tipo: "string", requerido: true, descripcion: "Número de identificación" }],
  },
  pagadurias: {
    etiqueta: "Pagadurías",
    grupo: "Catálogos",
    descripcion: "Pagadurías registradas con contacto, estado, total de clientes y clientes morosos.",
    paginado: false,
    parametros: [],
  },
  pagaduria: {
    etiqueta: "Detalle de pagaduría",
    grupo: "Catálogos",
    descripcion: "Detalle de una pagaduría, con las líneas de crédito habilitadas para ella y sus totales de clientes.",
    paginado: false,
    parametros: [tipoId, { nombre: "id", tipo: "string", requerido: true, descripcion: "Número de identificación de la pagaduría" }],
  },
  lineas: {
    etiqueta: "Líneas de crédito",
    grupo: "Catálogos",
    descripcion: "Líneas de crédito con tasa de interés, seguro, fianza, corretaje, montos y plazos mínimos/máximos y periodicidad.",
    paginado: false,
    parametros: [],
  },
  tasa_usura: {
    etiqueta: "Tasa de usura",
    grupo: "Catálogos",
    descripcion: "Tasa de usura vigente configurada en el sistema y su historial reciente (últimos 24 registros).",
    paginado: false,
    parametros: [],
  },
  terceros: {
    etiqueta: "Aseguradoras, afianzadoras y corredores",
    grupo: "Catálogos",
    descripcion:
      "Terceros que prestan servicios a los créditos: aseguradoras (seguro), afianzadoras (fianza) y corredores (corretaje), con contacto y estado.",
    paginado: false,
    parametros: [
      { nombre: "rol", tipo: "string", requerido: false, descripcion: "Filtrar por rol; sin este parámetro devuelve los tres grupos", enum: ["seguro", "fianza", "corretaje"] },
    ],
  },
};

/** Catálogo con pagina/limite añadidos a los recursos paginados (como el original). */
export const CATALOGO: Record<string, RecursoApi> = Object.fromEntries(
  Object.entries(BASE).map(([k, r]) => [
    k,
    r.paginado
      ? {
          ...r,
          parametros: [
            ...r.parametros,
            { nombre: "pagina", tipo: "integer", requerido: false, descripcion: "Número de página", minimo: 1, defecto: 1 },
            { nombre: "limite", tipo: "integer", requerido: false, descripcion: "Registros por página", minimo: 1, maximo: 200, defecto: 50 },
          ],
        }
      : r,
  ]),
);

export const RECURSOS = Object.keys(CATALOGO);

export const ESTADOS_CREDITO: Record<number, string> = {
  0: "Pendiente",
  1: "Documentos Recibidos",
  2: "Desembolsado",
  3: "Cobro Cartera",
  4: "Cobro Jurídico",
  5: "Terminado",
  6: "Anulado",
  7: "Saldado",
};

export const ESTADOS_SOLICITUD: Record<number, string> = { 0: "Pendiente", 1: "Aprobada", 2: "Rechazada", 3: "En Proceso", 4: "Anulada" };

export function schema(baseUrl: string) {
  return {
    nombre: "API Financiera A&A v2",
    version: "2.1.0",
    base_url: baseUrl,
    solo_lectura: true,
    metodos: ["GET"],
    auth: "Header X-API-Key: <api_key>",
    formato_url: [`${baseUrl}?recurso=<recurso>&<param>=<valor>`, `${baseUrl}<recurso>?<param>=<valor>`],
    formato_respuesta: {
      exito: { generado_en: "fecha ISO 8601", data: "contenido del recurso" },
      error: { generado_en: "fecha ISO 8601", error: { codigo: "código HTTP", mensaje: "texto" } },
    },
    paginacion: "Los recursos paginados devuelven {items, paginacion:{total, pagina, limite, paginas}}",
    limite_peticiones: "120 por minuto por API key (headers X-RateLimit-*; 429 al excederlo)",
    moneda: "COP (pesos colombianos), sin separadores de miles",
    endpoints: Object.entries(CATALOGO).map(([recurso, d]) => ({
      recurso,
      grupo: d.grupo,
      etiqueta: d.etiqueta,
      descripcion: d.descripcion,
      paginado: d.paginado,
      parametros: d.parametros,
      // Formato anterior ([nombre, descripción]); se mantiene por compatibilidad.
      params: d.parametros.map((p) => [p.nombre, p.descripcion]),
    })),
    estados_credito: ESTADOS_CREDITO,
    estados_solicitud: ESTADOS_SOLICITUD,
    periodicidad: { 0: "Quincenal", 1: "Mensual" },
  };
}

export function openapi(baseUrl: string) {
  const error = {
    type: "object",
    properties: {
      generado_en: { type: "string", format: "date-time" },
      error: { type: "object", properties: { codigo: { type: "integer" }, mensaje: { type: "string" } } },
    },
  };
  const exito = {
    type: "object",
    properties: {
      generado_en: { type: "string", format: "date-time" },
      data: { description: "Contenido del recurso. Los recursos paginados devuelven {items, paginacion}." },
    },
  };
  const resp = (description: string) => ({ description, content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } });
  const respuestas = {
    "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Respuesta" } } } },
    "400": resp("Parámetros inválidos o faltantes"),
    "401": resp("Falta la API key"),
    "403": resp("API key inválida, desactivada o sin acceso a este recurso"),
    "404": resp("Recurso o registro no encontrado"),
    "429": resp("Límite de peticiones excedido"),
    "503": resp("Sistema bloqueado temporalmente"),
  };

  const paths: Record<string, unknown> = {
    "/schema": {
      get: { operationId: "schema", tags: ["Descubrimiento"], summary: "Catálogo de recursos, parámetros y estados, y recursos permitidos para la key", responses: respuestas },
    },
  };
  for (const [rec, d] of Object.entries(CATALOGO)) {
    paths[`/${rec}`] = {
      get: {
        operationId: rec,
        tags: [d.grupo],
        summary: d.etiqueta,
        description: d.descripcion,
        parameters: d.parametros.map((p) => {
          const sch: Record<string, unknown> = { type: p.tipo };
          if (p.enum) sch.enum = p.enum;
          if (p.minimo !== undefined) sch.minimum = p.minimo;
          if (p.maximo !== undefined) sch.maximum = p.maximo;
          if (p.defecto !== undefined) sch.default = p.defecto;
          if (p.formato) sch.format = p.formato;
          return { name: p.nombre, in: "query", required: p.requerido, description: p.descripcion, schema: sch };
        }),
        responses: respuestas,
      },
    };
  }

  return {
    openapi: "3.0.3",
    info: {
      title: "API Financiera A&A v2",
      version: "2.1.0",
      description:
        "API de SOLO LECTURA para consultar cartera de créditos, clientes, solicitudes, pagos, indicadores y clasificación de riesgo. Montos en COP. Límite: 120 peticiones/minuto por key. Estados de crédito: 0=Pendiente, 1=Documentos Recibidos, 2=Desembolsado, 3=Cobro Cartera, 4=Cobro Jurídico, 5=Terminado, 6=Anulado, 7=Saldado (residuo dado por pagado). Estados de solicitud: 0=Pendiente, 1=Aprobada, 2=Rechazada, 3=En Proceso, 4=Anulada.",
    },
    servers: [{ url: baseUrl.replace(/\/$/, ""), description: "Producción" }],
    security: [{ ApiKeyHeader: [] }],
    components: {
      securitySchemes: { ApiKeyHeader: { type: "apiKey", in: "header", name: "X-API-Key" } },
      schemas: { Respuesta: exito, Error: error },
    },
    paths,
  };
}
