import { NextResponse, type NextRequest } from "next/server";

/**
 * - creditos.ayainversiones.com.co → el panel (la raíz lleva a /panel).
 * - /panel/* exige cookie de sesión; la verificación completa (firma, usuario activo
 *   y permisos) ocurre en el servidor de cada página y acción.
 * - El resto (landing, simulador, /login, /api/v2) es público.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const host = request.headers.get("host") ?? "";

  if (host.startsWith("creditos.") && pathname === "/") {
    return NextResponse.redirect(new URL("/panel", request.url));
  }

  if (pathname === "/panel" || pathname.startsWith("/panel/")) {
    if (!request.cookies.has("aya_sesion")) {
      return NextResponse.redirect(new URL("/login", request.url));
    }
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/panel/:path*"],
};
