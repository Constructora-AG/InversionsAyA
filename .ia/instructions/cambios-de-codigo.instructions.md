---
description: "Cómo hacer cambios en este proyecto: alcance, estilo, comentarios y documentación."
applyTo: "**"
---

# Cambios de código

## Alcance

- Haz lo que se pidió con el menor cambio posible. No refactorices, renombres ni limpies código ajeno al pedido; si ves
  algo que conviene arreglar, menciónalo.
- Antes de escribir algo nuevo, busca si ya existe en `src/lib/` o `src/components/` y copia el patrón de la pantalla
  más parecida.
- No quites validaciones, manejo de errores ni casos límite para simplificar.
- No agregues dependencias sin preguntar. Comprueba el nombre exacto del paquete y usa `pnpm`, nunca `npm` ni `yarn`.
- No dejes archivos de ejemplo, demostración ni pruebas sueltas en el repositorio.

## Estilo

- Nombres, textos y comentarios en español, como el resto del código.
- TypeScript estricto: sin `any`. Las consultas no tienen esquema tipado, así que declara la forma del resultado con `as`
  junto a la consulta.
- Constantes con nombre para los valores de negocio (plazos, topes, estados). Si ya existe una, impórtala.
- Comenta el **porqué** (regla de negocio, réplica del sistema original, límite externo), no lo que el código ya dice.
  Si cambias el código, corrige el comentario que quede desactualizado.

## Documentación

Actualiza en el mismo cambio:

- `README.md`: variables de entorno, comandos, funciones nuevas y la lista de pendientes.
- `docs/HALLAZGOS.md`: toda diferencia deliberada frente al sistema PHP original.
- `src/lib/api/catalogo.ts`: si cambia una ruta, un parámetro o un valor posible de la API v2.

## Antes de dar por terminado

1. `pnpm typecheck`, `pnpm lint --max-warnings 0` y `pnpm test`. Es lo mismo que exige el CI, además de `pnpm build`.
2. Si cambió una pantalla o un formulario, pruébalo en el navegador.
3. Informa lo que no pudiste comprobar.

---

_Adaptado de `taming-copilot`, `self-explanatory-code-commenting`, `context-engineering` y `update-docs-on-code-change`, de [github/awesome-copilot](https://github.com/github/awesome-copilot) (licencia MIT, © GitHub, Inc.), commit `09282f2`._
