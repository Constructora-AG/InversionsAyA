---
description: "Pruebas con Vitest."
applyTo: "tests/**/*.ts, tests/**/*.tsx, src/lib/**/*.ts"
---

# Pruebas

## Cuándo

- Todo error corregido lleva una prueba que falle sin el arreglo.
- Son obligatorias en cálculos de dinero, fechas, mora, permisos, importaciones y validación de entradas.

## Cómo

- En `tests/`, con nombre en español que describa la regla: «no hay mora dentro del plazo».
- Valores esperados concretos, calculados aparte. No copies la salida del código ni uses `toBeTruthy`.
- Incluye los límites: 0, negativo, vacío, `NaN`, última cuota, fin de mes, año bisiesto, separadores «1.234,56» y archivo
  repetido.
- Independientes entre sí, sin red y sin depender de la fecha de hoy.
- Prueba la lógica real. Si está mezclada con la base, extráela a una función pura en `src/lib/`; simula solo lo externo.
- No debilites ni borres una prueba para que pase. Si la regla de negocio cambió, dilo.

## Comandos

```bash
pnpm test                          # sin base de datos: es el que se usa siempre
pnpm test tests/mora.test.ts       # un archivo
```

`pnpm test:bd` corre contra **producción**: pide autorización. `api-v2` crea y borra una API key, y `escrituras` modifica datos
cuando se usa `ESCRITURAS=1`.

---

_Adaptado de `nodejs-javascript-vitest` y `code-review-generic`, de [github/awesome-copilot](https://github.com/github/awesome-copilot) (licencia MIT, © GitHub, Inc.), commit `09282f2`._
