/** Roles de terceros (tablas terceros_corretaje / terceros_fianza / terceros_seguro). */
export const ROLES_TERCERO = {
  corretaje: { nombre: "Corretaje", plural: "Corredores", descripcion: "Comisionistas de intermediación del crédito." },
  fianza: { nombre: "Fianza", plural: "Fiadores", descripcion: "Entidades que avalan el crédito a cambio de la fianza." },
  seguro: { nombre: "Seguro", plural: "Aseguradoras", descripcion: "Aseguradoras del seguro de vida deudor." },
} as const;

export type RolTercero = keyof typeof ROLES_TERCERO;

export const esRolTercero = (v: unknown): v is RolTercero => typeof v === "string" && v in ROLES_TERCERO;
