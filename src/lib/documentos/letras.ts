/**
 * Números en letras (español de Colombia) para los documentos legales:
 * 103685 → "ciento tres mil seiscientos ochenta y cinco".
 * Enteros de 0 a 999.999.999.999. Los decimales se descartan.
 */
const UNIDADES = [
  "cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve",
  "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve",
  "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve",
];
const DECENAS = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const CENTENAS = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];

function hasta999(n: number): string {
  if (n === 100) return "cien";
  const c = Math.floor(n / 100);
  const r = n % 100;
  let resto = "";
  if (r > 0 && r < 30) resto = UNIDADES[r];
  else if (r >= 30) resto = DECENAS[Math.floor(r / 10)] + (r % 10 ? ` y ${UNIDADES[r % 10]}` : "");
  return [CENTENAS[c], resto].filter(Boolean).join(" ");
}

/** "uno" pasa a "un" delante de "mil" y "millones" (veintiún mil, un millón). */
const apocopar = (s: string) => s.replace(/uno$/, "un").replace(/veintiun$/, "veintiún");

export function numeroALetras(valor: number): string {
  let n = Math.floor(Math.abs(valor));
  if (n === 0) return "cero";
  if (n > 999_999_999_999) throw new Error("Número demasiado grande para escribir en letras.");

  const millones = Math.floor(n / 1_000_000);
  n %= 1_000_000;
  const miles = Math.floor(n / 1000);
  const unidades = n % 1000;

  const partes: string[] = [];
  if (millones) {
    partes.push(millones === 1 ? "un millón" : `${apocopar(numeroALetrasMiles(millones))} millones`);
  }
  if (miles) partes.push(miles === 1 ? "mil" : `${apocopar(hasta999(miles))} mil`);
  if (unidades) partes.push(hasta999(unidades));
  return partes.join(" ");
}

/** Para los millones: hasta 999.999 (p. ej. "doscientos mil millones"). */
function numeroALetrasMiles(n: number): string {
  const miles = Math.floor(n / 1000);
  const unidades = n % 1000;
  const partes: string[] = [];
  if (miles) partes.push(miles === 1 ? "mil" : `${apocopar(hasta999(miles))} mil`);
  if (unidades) partes.push(hasta999(unidades));
  return partes.join(" ");
}

/**
 * Cantidad delante de un sustantivo, concordando en género:
 *  - masculino (pesos, meses): "uno" → "un", "veintiuno" → "veintiún" ("ochenta y un pesos", "un mes").
 *  - femenino (quincenas): "uno" → "una", "veintiuno" → "veintiuna", "-cientos" → "-cientas".
 */
export function cantidadEnLetras(valor: number, genero: "masculino" | "femenino"): string {
  const t = numeroALetras(valor);
  if (genero === "masculino") return t.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un");
  return t.replace(/ientos/g, "ientas").replace(/uno$/, "una").replace(/veintiún mil/g, "veintiuna mil").replace(/(^|\s)un mil/g, "$1una mil");
}

/** Pesos en letras, como en los documentos: "CIENTO TRES MIL SEISCIENTOS OCHENTA Y CINCO PESOS".
 *  Las cifras redondas en millones llevan "de": "UN MILLÓN DE PESOS". */
export function pesosEnLetras(valor: number): string {
  const n = Math.round(valor);
  const texto = cantidadEnLetras(n, "masculino");
  const de = n >= 1_000_000 && n % 1_000_000 === 0 ? " de" : "";
  return `${texto}${de} pesos`.toUpperCase();
}

/** "Dos Mil Veintiséis": cada palabra con mayúscula inicial, como en el pagaré. */
export function tituloEnLetras(valor: number): string {
  return numeroALetras(valor).replace(/(^|\s)(\p{L})/gu, (_, e: string, l: string) => e + l.toUpperCase());
}

export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
