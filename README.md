# Ezequiel Morales · ForcexDev

Portafolio de ciberseguridad, ingeniería de redes y desarrollo de software.

[Ver sitio](https://forcex.dev/) · [English](https://forcex.dev/en.html) · [CV en PDF](public/documents/Ezequiel-Morales-CV.pdf)

<picture>
  <source media="(max-width: 600px)" srcset="docs/portfolio-390.webp">
  <img src="docs/portfolio-1440.webp" alt="Portada del portafolio con la Tierra vista desde la órbita y controles de radio" width="100%">
</picture>

## Para explorar

- [Proyectos](https://forcex.dev/#projects) · PharmaLogic, UDP Map y Compendium Notes. El laboratorio incluye seis demostraciones interactivas sobre memoria, facturación de flotas, seguridad ciclista, algoritmos de ordenamiento, redes y hábitos digitales.
- [Arcade](https://forcex.dev/#game-hub) · 16 carátulas, dos formas de recorrer la colección y una banda sonora por título.
- [Contacto](https://forcex.dev/#contact) · Perfiles técnicos, formulario y globo interactivo.

## Desarrollo local

Usa Node.js 22.12 o superior y npm 9.6.5 o superior.

```sh
npm ci
npm run dev
```

Abre [localhost:4321/](http://localhost:4321/). Astro genera páginas estáticas en español e inglés. El cambio de idioma conserva la reproducción en curso.

## Comprobaciones

```sh
npm run check
npm run build
```

Con el servidor local activo, ejecuta las pruebas de diseño con Playwright.

```sh
npx playwright install chromium
node tests/intro.mjs
node tests/layout.mjs
```

El pie usa WebGPU cuando está disponible. Si el dispositivo pierde el contexto, el navegador carece de soporte o se solicita movimiento reducido, se muestra una captura local del mismo motor.

La prueba opcional `node tests/audio.mjs` recorre las carátulas con el audio silenciado y comprueba el estado de reproducción. Requiere conexión con YouTube.

## Publicación

Cloudflare Workers (Static Assets) construye y publica `dist/` en [forcex.dev](https://forcex.dev/) al actualizar `main`. GitHub Pages mantiene una redirección desde la URL anterior (`forcexdev.github.io/my-portfolio/`) hacia `forcex.dev`.
