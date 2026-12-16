---
description: "Next.js 16 (App Router) y React 19 en este proyecto: páginas, acciones, rutas y formularios."
applyTo: "src/**/*.ts, src/**/*.tsx, next.config.ts"
---

# Next.js y React

Lee primero la guía que corresponda en `node_modules/next/dist/docs/01-app/`. Si contradice este archivo en cómo funciona
una API, vale la guía instalada.

## Servidor y cliente

- Componentes de servidor por defecto. `"use client"` solo en la pieza que necesita estado, eventos o APIs del navegador,
  nunca en una página o un layout completo.
- Pasa a los componentes cliente solo los campos que usan: todo lo que recibe un componente cliente llega al navegador.
- Los módulos que tocan la base o secretos empiezan con `import "server-only"`.
- `next/dynamic` con `{ ssr: false }` solo dentro de un componente cliente.
- `params`, `searchParams`, `cookies()` y `headers()` son asíncronos: usa `await`.
- No llames tus propias rutas `/api` desde el servidor; importa la función de `src/lib/`.

## Caché

- `cacheComponents` está desactivado **a propósito** (ver `next.config.ts`): cada pantalla depende de la sesión y de
  datos en vivo. No uses `"use cache"`, `cacheTag` ni `unstable_cache`.
- Después de escribir, llama a `revalidatePath` para todas las pantallas que muestran el dato, no solo la actual.

## Acciones del servidor

Orden fijo; `src/app/panel/terceros/acciones.ts` sirve de ejemplo:

1. `await exigirUsuario("permiso")` en la primera línea.
2. Leer y validar el formulario con `texto`, `numero`, `entero`, `bandera` y `fechaOpcional` de `src/lib/maestros/campos.ts`.
3. Escribir con una función SQL (`db().rpc(...)`) y revisar `error`.
4. `revalidatePath` y devolver `{ ok, mensaje }` o `{ error }`.

- Los errores esperados se devuelven como `{ error }`. Lanzar una excepción muestra la pantalla de error y borra lo escrito.
- En un archivo `"use server"` toda función exportada es invocable desde fuera. Las auxiliares no se exportan.

## Formularios

- React 19 reinicia los campos no controlados cuando termina la acción de `<form action>`. Comprueba que tras guardar, y
  tras un error de validación, los `select`, las casillas y los textos muestren lo que el usuario dejó.
- Un componente con `key` que cambia al guardar se vuelve a montar y pierde su mensaje: muestra el resultado fuera de él.
- Desactiva el botón mientras se envía. Eso no evita duplicados por sí solo: la protección va en el servidor.

## Páginas y rutas

- Cada `page.tsx` y `route.ts` del panel verifica la sesión y el permiso por su cuenta; el layout y `src/proxy.ts` no bastan.
- Los parámetros de la URL pueden venir vacíos, repetidos o inválidos: valídalos y usa un valor por defecto.
- Usa `loading.tsx` con los componentes de `src/components/Esqueletos.tsx` en las pantallas que tardan.
- Evita `Date.now()`, `Math.random()` y `window` al renderizar; producen diferencias entre servidor y navegador.

---

_Adaptado de `nextjs` y `performance-optimization`, de [github/awesome-copilot](https://github.com/github/awesome-copilot) (licencia MIT, © GitHub, Inc.), commit `09282f2`._
