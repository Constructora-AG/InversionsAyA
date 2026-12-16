"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function EnlaceNav({ href, nombre, pronto }: { href: string; nombre: string; pronto?: boolean }) {
  const ruta = usePathname();
  const activo = href === "/panel" ? ruta === "/panel" : ruta === href || (ruta.startsWith(href + "/") && href !== "/panel/solicitudes") || (href === "/panel/solicitudes" && ruta.startsWith("/panel/solicitudes/") && ruta !== "/panel/solicitudes/nueva");

  if (pronto) {
    return (
      <span className="flex items-center justify-between px-3 py-1.5 text-sm text-papel/35 max-lg:py-2.5" title="Módulo en migración">
        {nombre}
        <span className="text-[0.625rem] uppercase tracking-wider">pronto</span>
      </span>
    );
  }

  return (
    <Link
      href={href}
      aria-current={activo ? "page" : undefined}
      className={`relative block px-3 py-1.5 text-sm transition-colors max-lg:py-2.5 ${
        activo ? "bg-papel/10 font-semibold text-papel" : "text-papel/75 hover:bg-papel/5 hover:text-papel"
      }`}
    >
      {activo && <span aria-hidden className="absolute inset-y-1 left-0 w-[3px] bg-verde-claro" />}
      {nombre}
    </Link>
  );
}
