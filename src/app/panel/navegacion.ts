import type { Permiso } from "@/lib/auth/permisos";

export type RequisitoNav = Permiso | "admin" | "superadmin";

export interface ItemNav {
  href: string;
  nombre: string;
  /** Permiso de rol, "admin" (usuario admin o rol administrador) o "superadmin". */
  permiso?: RequisitoNav;
  /** Aún no disponible. */
  pronto?: boolean;
}

export const SECCIONES: { titulo: string; items: ItemNav[] }[] = [
  { titulo: "General", items: [{ href: "/panel", nombre: "Resumen" }] },
  {
    titulo: "Originación",
    items: [
      { href: "/panel/solicitudes", nombre: "Solicitudes", permiso: "solicitud_ver" },
      { href: "/panel/solicitudes/nueva", nombre: "Nueva solicitud", permiso: "solicitud_nuevo" },
    ],
  },
  {
    titulo: "Cartera",
    items: [
      { href: "/panel/creditos", nombre: "Créditos", permiso: "credito_ver" },
      { href: "/panel/pagos", nombre: "Pagos", permiso: "pago_ver" },
      { href: "/panel/informes", nombre: "Informes", permiso: "informe_ver" },
      { href: "/panel/asistente", nombre: "Asistente IA", permiso: "superadmin" },
    ],
  },
  {
    titulo: "Maestros",
    items: [
      { href: "/panel/clientes", nombre: "Clientes", permiso: "cliente_ver" },
      { href: "/panel/pagadurias", nombre: "Pagadurías", permiso: "pagaduria_ver" },
      { href: "/panel/lineas", nombre: "Líneas de crédito", permiso: "linea_credito_ver" },
      { href: "/panel/terceros", nombre: "Terceros", permiso: "tercero_ver" },
    ],
  },
  {
    titulo: "Administración",
    items: [
      { href: "/panel/usuarios", nombre: "Usuarios", permiso: "admin" },
      { href: "/panel/roles", nombre: "Roles", permiso: "admin" },
      { href: "/panel/tasa-usura", nombre: "Tasa de usura", permiso: "admin" },
      { href: "/panel/configuracion", nombre: "Configuración", permiso: "admin" },
      { href: "/panel/bitacora", nombre: "Bitácora", permiso: "admin" },
      { href: "/panel/api-keys", nombre: "API keys", permiso: "admin" },
    ],
  },
  {
    titulo: "Sistema",
    items: [
      { href: "/panel/sistema", nombre: "Estado del sistema", permiso: "superadmin" },
      { href: "/panel/respaldos", nombre: "Respaldos", permiso: "superadmin" },
    ],
  },
];

/** ¿El usuario cumple el requisito de un ítem de navegación? */
export function cumple(
  u: { esAdmin: boolean; esSuperadmin: boolean; puede: (p: Permiso) => boolean },
  requisito?: RequisitoNav,
): boolean {
  if (!requisito) return true;
  if (requisito === "superadmin") return u.esSuperadmin;
  if (requisito === "admin") return u.esAdmin;
  return u.puede(requisito);
}
