const fastify = require("fastify")({
  logger: true,
  connectionTimeout: 0,
  keepAliveTimeout: 0,
});
const multipart = require("@fastify/multipart");
const { google } = require("googleapis");

// Configura tus credenciales secretas de Google Cloud aquí
const YT_CLIENT_ID = process.env.YT_CLIENT_ID;
const YT_CLIENT_SECRET = process.env.YT_CLIENT_SECRET;
const YT_REFRESH_TOKEN = process.env.YT_REFRESH_TOKEN;

const oauth2Client = new google.auth.OAuth2(
  YT_CLIENT_ID,
  YT_CLIENT_SECRET,
  "https://developers.google.com/oauthplayground",
);

oauth2Client.setCredentials({ refresh_token: YT_REFRESH_TOKEN });
const youtube = google.youtube({ version: "v3", auth: oauth2Client });

fastify.register(multipart, {
  limits: { fileSize: 2000 * 1024 * 1024 }, // Límite de 2GB
});

fastify.addHook("onReady", () => {
  fastify.server.timeout = 0;
  fastify.server.headersTimeout = 0;
});

/**
 * RUTA 1: Vista del LMS (Frontend)
 * Carga el formulario y lista los videos previamente subidos a tu canal
 */
fastify.get("/", async (request, reply) => {
  let videosHtml = "";

  try {
    // 1. Obtener el ID de la lista de reproducción "Uploads" de tu canal
    const channelRes = await youtube.channels.list({
      part: "contentDetails",
      mine: true,
    });
    const uploadsPlaylistId =
      channelRes.data.items[0].contentDetails.relatedPlaylists.uploads;

    // 2. Traer los últimos 20 videos de esa lista (Trae públicos, ocultos y privados)
    const playlistRes = await youtube.playlistItems.list({
      part: "snippet",
      playlistId: uploadsPlaylistId,
      maxResults: 20,
    });

    const items = playlistRes.data.items || [];

    // 3. Mapear los videos a bloques de HTML interactivos
    videosHtml = items
      .map((item) => {
        const videoId = item.snippet.resourceId.videoId;
        const title = item.snippet.title;
        const thumbnail =
          item.snippet.thumbnails?.medium?.url ||
          "https://via.placeholder.com/320x180";

        return `
            <div class="bg-slate-700 rounded-lg overflow-hidden border border-slate-600 flex flex-col justify-between shadow-md">
                <img src="${thumbnail}" alt="Thumbnail" class="w-full aspect-video object-cover">
                <div class="p-4 flex-1 flex flex-col justify-between">
                    <div>
                        <h4 class="font-bold text-sm text-white line-clamp-2" title="${title}">${title}</h4>
                        <p class="text-xs text-slate-400 mt-1 font-mono">ID: ${videoId}</p>
                    </div>
                    <button onclick="selectVideo('${videoId}', '${title.replace(/'/g, "\\'")}')" class="w-full mt-4 text-center text-xs bg-red-600 hover:bg-red-700 text-white font-bold py-2 rounded transition-colors">
                        Seleccionar para Lección
                    </button>
                </div>
            </div>
            `;
      })
      .join("");
  } catch (err) {
    request.log.error(err);
    videosHtml = `<p class="text-red-400 text-sm col-span-3">⚠️ Error al listar videos de YouTube: ${err.message}. Asegúrate de que tu Token tenga permisos de lectura (Scope: youtube o youtube.readonly).</p>`;
  }

  reply.type("text/html").send(`
    <!DOCTYPE html>
    <html lang="es">
    <head>
        <meta charset="UTF-8">
        <title>LMS Core - YouTube Hub</title>
        <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
    </head>
    <body class="bg-slate-900 text-slate-100 p-6">
        <div class="max-w-6xl mx-auto space-y-10">
            
            <div class="bg-slate-800 p-8 rounded-xl shadow-2xl border border-slate-700">
                <h2 class="text-2xl font-bold text-red-500 mb-6 border-b border-slate-700 pb-4">Módulo de Carga: Video Nuevo</h2>
                <form id="uploadForm" class="space-y-4">
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label class="block text-sm font-medium text-slate-300">Título de la Clase</label>
                            <input type="text" id="title" required class="mt-1 block w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-md text-white focus:outline-none focus:ring-red-500 text-sm">
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-slate-300">Seleccionar Archivo MP4</label>
                            <input type="file" id="mediaFile" accept="video/*" required class="mt-1 block w-full text-sm text-slate-400 file:mr-4 file:py-1.5 file:px-4 file:rounded-md file:border-0 file:bg-red-600 file:text-white hover:file:bg-red-700 cursor-pointer">
                        </div>
                    </div>
                    <button type="submit" id="btn" class="w-full py-2.5 bg-red-600 hover:bg-red-700 font-bold rounded-md transition-colors shadow-lg text-sm">Subir a YouTube</button>
                </form>
                <div id="status" class="mt-4 p-4 bg-slate-700 rounded-lg hidden text-sm"></div>
            </div>

            <div class="bg-slate-800 p-8 rounded-xl shadow-2xl border border-slate-700">
                <h3 class="text-xl font-bold text-slate-200 mb-6 border-b border-slate-700 pb-4">Biblioteca: Reutilizar Video Existente</h3>
                <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6">
                    ${videosHtml || '<p class="text-slate-500 text-sm col-span-4">No se encontraron videos en este canal.</p>'}
                </div>
            </div>

        </div>

        <script>
            // Función ejecutada al hacer clic en "Seleccionar para Lección"
            function selectVideo(id, title) {
                alert("¡Video Seleccionado para tu DB!\\n\\nID: " + id + "\\nTítulo: " + title);
                console.log({ action: "save_to_lms_db", videoId: id, label: title });
                // Aquí harías un fetch() a la base de datos de tu LMS real para guardar el ID en la lección.
            }

            document.getElementById('uploadForm').addEventListener('submit', async (e) => {
                e.preventDefault();
                const btn = document.getElementById('btn');
                const status = document.getElementById('status');
                
                btn.disabled = true;
                btn.innerText = "Subiendo archivo...";
                status.classList.remove('hidden');
                status.className = "mt-4 p-4 bg-slate-700 text-slate-300 rounded-lg text-xs font-mono";
                status.innerText = "Transfiriendo flujo binario hacia los servidores de Google...";

                const formData = new FormData();
                formData.append('title', document.getElementById('title').value);
                formData.append('video', document.getElementById('mediaFile').files[0]);

                try {
                    const res = await fetch('/upload', { method: 'POST', body: formData });
                    const data = await res.json();

                    if (!res.ok) throw new Error(data.error || 'Error en Google API');

                    status.className = "mt-4 p-4 bg-red-950 text-red-200 rounded-lg border border-red-800";
                    status.innerHTML = \`
                        <p class="font-bold mb-1">✓ ¡Clase guardada exitosamente en YouTube!</p>
                        <p class="text-xs text-red-400 mb-3">ID: \${data.id}</p>
                        <div class="aspect-video bg-black rounded overflow-hidden">
                            <iframe src="https://www.youtube.com/embed/\${data.id}" width="100%" height="100%" frameborder="0" allowfullscreen></iframe>
                        </div>
                        <button onclick="window.location.reload()" class="mt-4 px-4 py-1.5 bg-slate-700 text-white rounded text-xs hover:bg-slate-600">Actualizar Biblioteca</button>
                    \`;
                } catch (err) {
                    status.className = "mt-4 p-4 bg-red-900 text-red-100 rounded-lg";
                    status.innerText = "Error: " + err.message;
                } finally {
                    btn.disabled = false;
                    btn.innerText = "Subir a YouTube";
                }
            });
        </script>
    </body>
    </html>
    `);
});

/**
 * RUTA 2: Endpoint para subir videos nuevos
 */
fastify.post("/upload", async (request, reply) => {
  try {
    const data = await request.file();
    if (!data)
      return reply.code(400).send({ error: "Falta el archivo de video" });

    const title = data.fields.title?.value || "Clase Virtual";

    const response = await youtube.videos.insert({
      part: "snippet,status",
      requestBody: {
        snippet: {
          title: title,
          description: "Subido desde LMS Framework",
          categoryId: "27",
        },
        status: { privacyStatus: "unlisted", embeddable: true },
      },
      media: { body: data.file },
    });

    return response.data;
  } catch (error) {
    request.log.error(error);
    const statusCode = error.response?.status || 500;
    const errorMessage = error.response?.data?.error?.message || error.message;
    return reply.code(statusCode).send({ error: errorMessage });
  }
});

fastify.listen({ port: 3000, host: "0.0.0.0" }, (err, address) => {
  if (err) {
    process.exit(1);
  }
  console.log(`🚀 YouTube Module activo en: ${address}`);
});
