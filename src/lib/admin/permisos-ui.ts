/** Banderas de la tabla roles agrupadas por módulo, para formularios y exportación. */
export const GRUPOS_PERMISOS: { modulo: string; permisos: { clave: string; nombre: string }[] }[] = [
  { modulo: "Administración", permisos: [{ clave: "administrador", nombre: "Administrador del sistema" }] },
  {
    modulo: "Solicitudes",
    permisos: [
      { clave: "solicitud_ver", nombre: "Ver" },
      { clave: "solicitud_nuevo", nombre: "Crear" },
      { clave: "solicitud_aprobacion", nombre: "Aprobar / rechazar" },
      { clave: "solicitud_anulacion", nombre: "Anular" },
    ],
  },
  {
    modulo: "Créditos",
    permisos: [
      { clave: "credito_ver", nombre: "Ver" },
      { clave: "credito_documento_recibido", nombre: "Documentos recibidos" },
      { clave: "credito_desembolso", nombre: "Desembolsar" },
    ],
  },
  { modulo: "Pagos", permisos: [{ clave: "pago_ver", nombre: "Ver" }, { clave: "pago_nuevo", nombre: "Registrar" }] },
  {
    modulo: "Clientes",
    permisos: [
      { clave: "cliente_ver", nombre: "Ver" },
      { clave: "cliente_nuevo", nombre: "Crear" },
      { clave: "cliente_edicion", nombre: "Editar" },
      { clave: "cliente_eliminacion", nombre: "Eliminar" },
    ],
  },
  {
    modulo: "Pagadurías",
    permisos: [
      { clave: "pagaduria_ver", nombre: "Ver" },
      { clave: "pagaduria_nuevo", nombre: "Crear" },
      { clave: "pagaduria_edicion", nombre: "Editar" },
      { clave: "pagaduria_eliminacion", nombre: "Eliminar" },
    ],
  },
  {
    modulo: "Líneas de crédito",
    permisos: [
      { clave: "linea_credito_ver", nombre: "Ver" },
      { clave: "linea_credito_nuevo", nombre: "Crear" },
      { clave: "linea_credito_edicion", nombre: "Editar" },
      { clave: "linea_credito_eliminacion", nombre: "Eliminar" },
    ],
  },
  {
    modulo: "Terceros",
    permisos: [
      { clave: "tercero_ver", nombre: "Ver" },
      { clave: "tercero_nuevo", nombre: "Crear" },
      { clave: "tercero_edicion", nombre: "Editar" },
      { clave: "tercero_eliminacion", nombre: "Eliminar" },
    ],
  },
  { modulo: "Informes", permisos: [{ clave: "informe_ver", nombre: "Ver informes" }] },
];

export const CLAVES_PERMISOS = GRUPOS_PERMISOS.flatMap((g) => g.permisos.map((p) => p.clave));

/** Valor de bandera de rol (int 0/1 o boolean) → boolean. */
export const activa = (v: unknown) => v === true || Number(v) === 1;
