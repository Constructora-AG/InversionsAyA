import { NextResponse, type NextRequest } from "next/server";

/**
 * Filtro rápido: sin cookie de sesión, al login. La verificación completa
 * (firma, usuario activo y permisos) ocurre en el servidor de cada página/acción.
 */
export function proxy(request: NextRequest) {
  const tieneSesion = request.cookies.has("aya_sesion");
  if (!tieneSesion) {
    const url = new URL("/login", request.url);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
