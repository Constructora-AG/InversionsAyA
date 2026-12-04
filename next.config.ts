import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Panel interno: cada pantalla depende de la sesión y de datos en vivo,
  // así que se renderiza dinámicamente (sin prerender ni caché de componentes).
  cacheComponents: false,
  // Librerías de Node que no deben empaquetarse (PDF, Excel, correo).
  serverExternalPackages: ["@react-pdf/renderer", "exceljs", "nodemailer"],
  // Plantillas de Word y Excel de los documentos para firmar: se leen del disco en tiempo de ejecución.
  outputFileTracingIncludes: {
    "/panel/solicitudes/documentos": ["src/lib/documentos/plantillas/**/*"],
  },
  poweredByHeader: false,
  // El servidor MCP llama /api/v2/ con barra final y no sigue redirecciones.
  skipTrailingSlashRedirect: true,
  // Importaciones de Excel (Vercel limita cada petición a 4,5 MB).
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
