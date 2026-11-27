/** Permisos = columnas de la tabla `roles` (igual que configuracion/constantes.php). */
export const PERMISOS = [
  "linea_credito_nuevo", "linea_credito_edicion", "linea_credito_eliminacion", "linea_credito_ver",
  "pagaduria_nuevo", "pagaduria_edicion", "pagaduria_eliminacion", "pagaduria_ver",
  "cliente_nuevo", "cliente_edicion", "cliente_eliminacion", "cliente_ver",
  "solicitud_nuevo", "solicitud_aprobacion", "solicitud_ver", "solicitud_anulacion",
  "credito_desembolso", "credito_documento_recibido", "credito_ver",
  "pago_ver", "pago_nuevo",
  "tercero_nuevo", "tercero_edicion", "tercero_eliminacion", "tercero_ver",
  "informe_ver",
] as const;

export type Permiso = (typeof PERMISOS)[number];

export const USUARIO_ADMINISTRADOR = "admin";
export const USUARIO_SUPERADMIN = "superadmin";
