const fastify = require("fastify")({
  logger: true,
  connectionTimeout: 0,
  keepAliveTimeout: 0,
});
const multipart = require("@fastify/multipart");
const axios = require("axios");
const FormData = require("form-data");

// Configuración de tu instancia de Immich en Azure
const IMMICH_URL = process.env.IMMICH_URL; // Reemplaza por tu URL real de Immich
const IMMICH_API_KEY = process.env.IMMICH_API_KEY; // Generada en Configuración de Usuario > API Keys

fastify.register(multipart, {
  limits: { fileSize: 2000 * 1024 * 1024 }, // Límite de 2GB
});

fastify.addHook("onReady", () => {
  fastify.server.timeout = 0;
  fastify.server.headersTimeout = 0;
});

/**
 * RUTA 1: Panel de Control del LMS (Frontend)
 * Muestra el formulario de subida y la lista de videos existentes en tu Immich
 */
fastify.get("/", async (request, reply) => {
  // Obtenemos los videos actuales de Immich para mostrarlos en el LMS
  let assetsHtml = "";
  try {
    const response = await axios.get(`${IMMICH_URL}/api/assets`, {
      headers: { "x-api-key": IMMICH_API_KEY },
    });

    // Filtramos para mostrar solo videos en la lista inferior
    const videos = response.data.filter((asset) => asset.type === "VIDEO");
    assetsHtml = videos
      .map(
        (v) => `
            <div class="bg-gray-700 p-4 rounded-lg flex flex-col justify-between">
                <p class="font-semibold text-sm text-white truncate">${v.originalFileName}</p>
                <p class="text-xs text-gray-400 mt-1">Duración: ${v.duration || "Procesando..."}</p>
                <a href="${IMMICH_URL}/api/assets/${v.id}/video/playback" target="_blank" class="mt-3 text-center text-xs bg-blue-600 hover:bg-blue-700 text-white font-bold py-1.5 px-3 rounded transition-colors">
                    Ver Stream Directo
                </a>
            </div>
        `,
      )
      .join("");
  } catch (err) {
    assetsHtml = `<p class="text-red-400 text-sm">No se pudieron cargar los archivos previos: ${err.message}</p>`;
  }

  reply.type("text/html").send(`
    <!DOCTYPE html>
    <html lang="es">
    <head>
        <meta charset="UTF-8">
        <title>LMS Core - Immich Wrapper</title>
        <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
    </head>
    <body class="bg-gray-900 text-gray-100 p-6">
        <div class="max-w-5xl mx-auto space-y-8">
            <div class="bg-gray-800 p-8 rounded-xl shadow-2xl border border-gray-700">
                <h2 class="text-2xl font-bold text-emerald-400 mb-6 border-b border-gray-700 pb-4">Cargar Video de Clase (Immich Engine)</h2>
                
                <form id="uploadForm" class="space-y-4">
                    <div>
                        <label class="block text-sm font-medium text-gray-300">Archivo de Video para la Lección</label>
                        <input type="file" id="mediaFile" accept="video/*" required class="mt-2 text-sm text-gray-400 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:bg-emerald-600 file:text-white hover:file:bg-emerald-700 cursor-pointer">
                    </div>
                    <button type="submit" id="btn" class="w-full py-3 bg-emerald-600 hover:bg-emerald-700 font-bold rounded-md transition-colors shadow-lg">Subir a la Nube de Azure</button>
                </form>

                <div id="status" class="mt-6 p-4 bg-gray-700 rounded-lg hidden text-sm"></div>
            </div>

            <div class="bg-gray-800 p-8 rounded-xl shadow-2xl border border-gray-700">
                <h3 class="text-xl font-bold text-gray-200 mb-4">Clases Almacenadas en el Servidor</h3>
                <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                    ${assetsHtml || '<p class="text-gray-500 text-sm">No hay videos guardados aún.</p>'}
                </div>
            </div>
        </div>

        <script>
            document.getElementById('uploadForm').addEventListener('submit', async (e) => {
                e.preventDefault();
                const btn = document.getElementById('btn');
                const status = document.getElementById('status');
                
                btn.disabled = true;
                btn.innerText = "Transfiriendo al Servidor Proxy...";
                status.classList.remove('hidden');
                status.className = "mt-6 p-4 bg-gray-700 text-gray-300 rounded-lg";
                status.innerText = "Subiendo archivo binario a Immich a través de Fastify... Por favor, no cierres la ventana.";

                const formData = new FormData();
                formData.append('video', document.getElementById('mediaFile').files[0]);

                try {
                    const res = await fetch('/upload', { method: 'POST', body: formData });
                    const data = await res.json();

                    if (!res.ok) throw new Error(data.error || 'Error en el procesamiento del buffer');

                    status.className = "mt-6 p-4 bg-emerald-950 text-emerald-200 rounded-lg border border-emerald-800";
                    status.innerHTML = \`
                        <p class="font-bold mb-1">✓ ¡Clase guardada exitosamente en tu almacenamiento!</p>
                        <p class="text-xs text-emerald-400 mb-3">Asset ID (Gúardalo en tu BD): \${data.id}</p>
                        <p class="text-xs mb-2">Previsualización del Reproductor Streaming:</p>
                        <div class="aspect-video bg-black rounded overflow-hidden shadow-inner">
                            <video src="${IMMICH_URL}/api/assets/\${data.id}/video/playback" controls class="w-full h-full"></video>
                        </div>
                    \`;
                } catch (err) {
                    status.className = "mt-6 p-4 bg-red-950 text-red-200 rounded-lg border border-red-800";
                    status.innerText = "Error crítico de transferencia: " + err.message;
                } finally {
                    btn.disabled = false;
                    btn.innerText = "Subir Video";
                }
            });
        </script>
    </body>
    </html>
    `);
});

/**
 * RUTA 2: El Proxy Seguro hacia la API de Immich
 * Mapea los metadatos obligatorios de Immich (deviceAssetId, deviceId, etc.)
 */
fastify.post("/upload", async (request, reply) => {
  try {
    const data = await request.file();
    if (!data)
      return reply.code(400).send({ error: "Falta el archivo de video" });

    // Identificadores requeridos por Immich para el control de duplicados (Deduplicación)
    const uniqueAssetId = `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const nowIso = new Date().toISOString();

    const form = new FormData();
    // Immich exige que el archivo viaje obligatoriamente bajo la clave 'assetData'
    form.append("assetData", data.file, {
      filename: data.filename,
      contentType: data.mimetype,
    });

    // Metadatos obligatorios para construir el payload de Immich
    form.append("deviceAssetId", uniqueAssetId);
    form.append("deviceId", "fastify-lms-proxy");
    form.append("fileCreatedAt", nowIso);
    form.append("fileModifiedAt", nowIso);

    // Envío de Servidor a Servidor usando la API Key nativa de Immich
    const response = await axios.post(`${IMMICH_URL}/api/assets`, form, {
      headers: {
        ...form.getHeaders(),
        "x-api-key": IMMICH_API_KEY,
      },
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
      timeout: 0, // Quita el timeout para cargas pesadas
    });

    return response.data;
  } catch (error) {
    request.log.error(error);
    const statusCode = error.response?.status || 500;
    const errorMessage = error.response?.data?.message || error.message;
    return reply.code(statusCode).send({ error: errorMessage });
  }
});

fastify.listen({ port: 3000, host: "0.0.0.0" }, (err, address) => {
  if (err) {
    process.exit(1);
  }
  console.log(`🚀 Servidor Wrapper de Immich escuchando en: ${address}`);
});
