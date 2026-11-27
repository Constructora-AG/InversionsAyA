// Configuración de vitest para probar documentos (PDF/Excel) y lógica de servidor
// fuera de Next.js: resuelve el alias "@/" y neutraliza "server-only".
//   pnpm vitest run --config tests/vitest.documentos.config.mts
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\//, replacement: `${path.join(raiz, "src")}/` },
      { find: /^server-only$/, replacement: path.join(raiz, "node_modules/server-only/empty.js") },
    ],
  },
  test: { include: ["tests/documentos.test.tsx", "tests/escrituras.test.tsx"], environment: "node", testTimeout: 120_000 },
});
