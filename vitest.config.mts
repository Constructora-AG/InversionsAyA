// Configuración de vitest para todo tests/.
//
//   pnpm test        → pruebas sin base de datos. NO lee .env: las pruebas que necesitan
//                      SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY se omiten solas (skipIf).
//   pnpm test:bd     → carga .env y corre también las pruebas contra la base real
//                      (lectura; api-v2 crea y borra una API key temporal).
//   pnpm test:watch  → modo observación, sin base.
//
// Las escrituras (tests/escrituras.test.tsx) solo corren con ESCRITURAS=1; ver README.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { defineConfig } from "vitest/config";

const raiz = path.dirname(fileURLToPath(import.meta.url));

/** Variables de .env (vacío si no existe el archivo). */
function leerEnv(): Record<string, string> {
  const archivo = path.join(raiz, ".env");
  return existsSync(archivo) ? (parseEnv(readFileSync(archivo, "utf8")) as Record<string, string>) : {};
}

export default defineConfig(({ mode }) => ({
  resolve: {
    alias: [
      { find: /^@\//, replacement: `${path.join(raiz, "src")}/` },
      // "server-only" lanza un error fuera de Next.js; en pruebas se neutraliza.
      { find: /^server-only$/, replacement: path.join(raiz, "node_modules/server-only/empty.js") },
    ],
  },
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    environment: "node",
    testTimeout: 120_000,
    // Solo en modo "bd" se cargan las variables de .env (todas, sin exigir prefijo).
    env: mode === "bd" ? leerEnv() : {},
  },
}));
