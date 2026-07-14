# Local Courses

Este proyecto contiene tres pequeños servidores Node.js con Fastify que resuelven el mismo problema de forma distinta: permitir subir videos desde un navegador hacia un servicio externo sin depender de CORS directos.

## ¿Qué problema resuelve?

En muchos casos, un frontend web no puede subir archivos directamente a APIs externas como MediaCMS, Immich o YouTube por restricciones de CORS o autenticación. Estos servidores actúan como un proxy interno:

- el navegador envía el archivo al servidor local,
- el servidor local lo reenvía al servicio externo,
- y devuelve una respuesta al usuario.

## Archivos del proyecto

- [index.js](index.js): proxy para MediaCMS.
- [immich.js](immich.js): proxy para Immich.
- [youtube.js](youtube.js): proxy para YouTube.
- [package.json](package.json): configuración de scripts y dependencias.

## Instalación

```bash
pnpm install
```

## Variables de entorno

Antes de ejecutar cualquiera de los servidores, debes definir las variables de entorno necesarias.

### Para MediaCMS

```bash
MEDIACMS_URL=...
MEDIACMS_USER=...
MEDIACMS_PASS=...
```

### Para Immich

```bash
IMMICH_URL=...
IMMICH_API_KEY=...
```

### Para YouTube

```bash
YT_CLIENT_ID=...
YT_CLIENT_SECRET=...
YT_REFRESH_TOKEN=...
```

## Scripts disponibles

En [package.json](package.json) están definidos estos comandos:

### `pnpm start`

Inicia el servidor de MediaCMS.

```bash
pnpm start
```

### `pnpm media`

Ejecuta el mismo servidor que `start`, pero con un nombre más claro para distinguir el uso del proyecto.

```bash
pnpm media
```

### `pnpm imm`

Inicia el servidor especializado para Immich.

```bash
pnpm imm
```

### `pnpm yt`

Inicia el servidor especializado para subir videos a YouTube.

```bash
pnpm yt
```

## Descripción de cada implementación

### 1. MediaCMS

Archivo: [index.js](index.js)

Este servidor sirve una interfaz web sencilla para subir un video y enviarlo a MediaCMS mediante un proxy seguro.

Características:

- recibe el archivo desde el navegador,
- lo reenvía a la API de MediaCMS,
- usa autenticación básica con usuario y contraseña,
- muestra el resultado en la misma página.

### 2. Immich

Archivo: [immich.js](immich.js)

Este servidor permite subir videos a una instancia de Immich usando su API.

Características:

- recibe el archivo localmente,
- lo envía a Immich con la API key,
- genera metadatos básicos necesarios para la carga,
- permite ver el video en la interfaz de streaming.

### 3. YouTube

Archivo: [youtube.js](youtube.js)

Este servidor ofrece una mini interfaz para subir videos a YouTube mediante la API de Google.

Características:

- usa OAuth2 con refresh token,
- permite seleccionar un archivo y subirlo a YouTube,
- muestra una vista previa del video subido,
- también lista videos existentes en el canal.

## Resumen rápido

Los tres servidores comparten la misma idea:

- recibir un archivo desde el navegador,
- enviarlo a un servicio externo,
- evitar problemas de CORS y autenticación desde el frontend.

La diferencia principal está en el destino final:

- MediaCMS → gestión de media corporativa.
- Immich → almacenamiento multimedia propio.
- YouTube → publicación de videos en YouTube.

## Recomendación

Si solo vas a usar uno, ejecuta el script correspondiente al servicio que necesitas:

```bash
pnpm media
pnpm imm
pnpm yt
```
