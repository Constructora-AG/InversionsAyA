import "server-only";
import bcrypt from "bcryptjs";
import { TOTP, Secret } from "otpauth";

/**
 * Contraseñas del sistema original: bcrypt(contraseña + salt) con prefijo PHP `$2y$`.
 * `$2y$` y `$2a$`/`$2b$` son el mismo algoritmo; se normaliza el prefijo.
 */
export async function verificarContrasena(contrasena: string, salt: string, hash: string): Promise<boolean> {
  if (!hash) return false;
  const normalizado = hash.startsWith("$2y$") ? "$2b$" + hash.slice(4) : hash;
  return bcrypt.compare(contrasena + salt, normalizado);
}

/** Hash de una contraseña aleatoria que nadie tiene. */
const HASH_FICTICIO = "$2b$10$oFiiRSYkzGrBrCcBWIMsUudYn3U1Hd1d0ncVf1/4/Je6NipuKmTL.";

/** Tarda lo mismo que verificar una contraseña real: el tiempo de respuesta no revela si el usuario existe. */
export async function simularVerificacion(contrasena: string): Promise<void> {
  await verificarContrasena(contrasena, "", HASH_FICTICIO);
}

/** Mismo esquema que el original, para que ambos sistemas acepten la contraseña. */
export async function generarHash(contrasena: string): Promise<{ hash: string; salt: string }> {
  const alfabeto = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const bytes = crypto.getRandomValues(new Uint8Array(50));
  const salt = Array.from(bytes, (b) => alfabeto[b % alfabeto.length]).join("");
  const hash = (await bcrypt.hash(contrasena + salt, 10)).replace(/^\$2[ab]\$/, "$2y$");
  return { hash, salt };
}

/** Política del original: mínimo 8 caracteres, al menos una letra y un dígito. */
export function validarPolitica(contrasena: string): string | null {
  if (contrasena.length < 8) return "La contraseña debe tener al menos 8 caracteres.";
  if (!/[A-Za-z]/.test(contrasena) || !/\d/.test(contrasena)) return "La contraseña debe incluir letras y números.";
  return null;
}

/**
 * TOTP RFC 6238 (SHA-1, 6 dígitos, 30 s, ventana ±1), compatible con configuracion/totp.php.
 * Devuelve el contador usado, o null si el código no es válido o ya se usó.
 */
export function verificarTotp(secreto: string, codigo: string, ultimoContador: number | null): number | null {
  if (!/^\d{6}$/.test(codigo)) return null;
  const totp = new TOTP({ secret: Secret.fromBase32(secreto), algorithm: "SHA1", digits: 6, period: 30 });
  const delta = totp.validate({ token: codigo, window: 1 });
  if (delta === null) return null;
  const contador = Math.floor(Date.now() / 1000 / 30) + delta;
  if (ultimoContador !== null && contador <= ultimoContador) return null; // reutilización
  return contador;
}
