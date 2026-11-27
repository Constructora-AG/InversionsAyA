import type { Permiso } from "@/lib/auth/permisos";

export interface ItemNav {
  href: string;
  nombre: string;
  permiso?: Permiso | "admin";
  /** Aún no migrado del sistema anterior. */
  pronto?: boolean;
}

export const SECCIONES: { titulo: string; items: ItemNav[] }[] = [
  { titulo: "General", items: [{ href: "/", nombre: "Resumen" }] },
  {
    titulo: "Originación",
    items: [
      { href: "/solicitudes", nombre: "Solicitudes", permiso: "solicitud_ver" },
      { href: "/solicitudes/nueva", nombre: "Nueva solicitud", permiso: "solicitud_nuevo" },
    ],
  },
  {
    titulo: "Cartera",
    items: [
      { href: "/creditos", nombre: "Créditos", permiso: "credito_ver" },
      { href: "/pagos", nombre: "Pagos", permiso: "pago_ver" },
      { href: "/informes", nombre: "Informes", permiso: "informe_ver", pronto: true },
    ],
  },
  {
    titulo: "Maestros",
    items: [
      { href: "/clientes", nombre: "Clientes", permiso: "cliente_ver" },
      { href: "/pagadurias", nombre: "Pagadurías", permiso: "pagaduria_ver", pronto: true },
      { href: "/lineas", nombre: "Líneas de crédito", permiso: "linea_credito_ver", pronto: true },
      { href: "/terceros", nombre: "Terceros", permiso: "tercero_ver", pronto: true },
    ],
  },
  {
    titulo: "Administración",
    items: [
      { href: "/usuarios", nombre: "Usuarios y roles", permiso: "admin", pronto: true },
      { href: "/tasa-usura", nombre: "Tasa de usura", permiso: "admin", pronto: true },
      { href: "/configuracion", nombre: "Configuración", permiso: "admin", pronto: true },
      { href: "/bitacora", nombre: "Bitácora", permiso: "admin", pronto: true },
    ],
  },
];
