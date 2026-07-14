const fastify = require("fastify")({ logger: true });
const multipart = require("@fastify/multipart");
const axios = require("axios");
const FormData = require("form-data");

// Configurar las credenciales de tu Azure VPS aquí
const MEDIACMS_URL = process.env.MEDIACMS_URL; // Reemplaza por tu URL real de MediaCMS
const MEDIACMS_USER = process.env.MEDIACMS_USER; // Reemplaza por tu nombre de usuario de MediaCMS
const MEDIACMS_PASS = process.env.MEDIACMS_PASS; // Reemplaza por tu contraseña de MediaCMS

// Registrar el plugin para poder recibir archivos gigantes desde el navegador
fastify.register(multipart, {
  limits: {
    fileSize: 500 * 1024 * 1024, // Límite de 500MB por video (ajústalo si lo necesitas)
  },
});

/**
 * RUTA 1 (GET /): Sirve la interfaz visual del LMS.
 * Al estar en el mismo servidor que la API, el navegador no bloqueará nada por CORS.
 */
fastify.get("/", async (request, reply) => {
  reply.type("text/html").send(`
    <!DOCTYPE html>
    <html lang="es">
    <head>
        <meta charset="UTF-8">
        <title>Wrapper LMS - Fastify Proxy</title>
        <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
    </head>
    <body class="bg-gray-900 text-gray-100 p-6">
        <div class="max-w-3xl mx-auto bg-gray-800 p-8 rounded-xl shadow-2xl border border-gray-700 mt-10">
            <h2 class="text-2xl font-bold text-blue-400 mb-6 border-b border-gray-700 pb-4">Cargar Video al LMS (Bypassing CORS)</h2>
            
            <form id="uploadForm" class="space-y-6">
                <div>
                    <label class="block text-sm font-medium text-gray-300">Título de la Lección</label>
                    <input type="text" id="title" required class="mt-1 block w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-md text-white focus:outline-none focus:ring-blue-500">
                </div>
                <div>
                    <label class="block text-sm font-medium text-gray-300">Descripción del Curso</label>
                    <textarea id="description" rows="3" class="mt-1 block w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-md text-white focus:outline-none focus:ring-blue-500"></textarea>
                </div>
                <div>
                    <label class="block text-sm font-medium text-gray-300">Archivo de Video</label>
                    <input type="file" id="mediaFile" accept="video/*" required class="mt-2 text-sm text-gray-400 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:bg-blue-600 file:text-white hover:file:bg-blue-700">
                </div>
                <button type="submit" id="btn" class="w-full py-3 bg-blue-600 hover:bg-blue-700 font-bold rounded-md transition-colors">Subir Video</button>
            </form>

            <div id="status" class="mt-6 p-4 bg-gray-700 rounded-lg hidden text-sm"></div>
        </div>

        <script>
            document.getElementById('uploadForm').addEventListener('submit', async (e) => {
                e.preventDefault();
                const btn = document.getElementById('btn');
                const status = document.getElementById('status');
                
                btn.disabled = true;
                btn.innerText = "Procesando en el Servidor Proxy...";
                status.classList.remove('hidden');
                status.innerText = "Enviando archivo a Fastify... (Esto puede tardar según el tamaño del video)";

                const formData = new FormData();
                formData.append('title', document.getElementById('title').value);
                formData.append('description', document.getElementById('description').value);
                formData.append('video', document.getElementById('mediaFile').files[0]);

                try {
                    // LLAMADA LOCAL AL MISMO ORIGEN DE FASTIFY (¡CORS CERO!)
                    const res = await fetch('/upload', { method: 'POST', body: formData });
                    const data = await res.json();

                    if (!res.ok) throw new Error(data.error || 'Error desconocido');

                    status.className = "mt-6 p-4 bg-green-900 text-green-200 rounded-lg";
                    status.innerHTML = \`
                        <p class="font-bold mb-2">✓ ¡Video procesado con éxito por el Wrapper!</p>
                        <p class="text-xs font-mono mb-2">Token generado: \${data.friendly_token || data.id}</p>
                        <div class="aspect-video mt-4 rounded overflow-hidden">
                            <iframe src="${MEDIACMS_URL}/embed?m=\${data.friendly_token || data.id}" width="100%" height="100%" frameborder="0" allowfullscreen></iframe>
                        </div>
                    \`;
                } catch (err) {
                    status.className = "mt-6 p-4 bg-red-900 text-red-200 rounded-lg";
                    status.innerText = "Error: " + err.message;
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
 * RUTA 2 (POST /upload): El puente seguro (Proxy).
 * Recibe el archivo del navegador y lo reenvía a Azure por detrás.
 */
fastify.post("/upload", async (request, reply) => {
  try {
    // Obtener el flujo del archivo y los campos del formulario
    const data = await request.file();

    if (!data) {
      return reply.code(400).send({ error: "No se subió ningún archivo" });
    }

    // Crear un formulario virtual idéntico al que exige Django/MediaCMS
    const form = new FormData();
    form.append("title", data.fields.title?.value || "Video desde LMS");
    form.append("description", data.fields.description?.value || "");

    // Pasamos el stream del archivo directamente sin guardarlo en el disco de Fastify
    form.append("media_file", data.file, {
      filename: data.filename,
      contentType: data.mimetype,
    });

    // Cifrar credenciales a Base64 para el Basic Auth de MediaCMS
    const credentials = Buffer.from(
      `${MEDIACMS_USER}:${MEDIACMS_PASS}`,
    ).toString("base64");

    // Hacer la petición de Servidor a Servidor (Azure)
    const response = await axios.post(`${MEDIACMS_URL}/api/v1/media/`, form, {
      headers: {
        ...form.getHeaders(),
        Authorization: `Basic ${credentials}`,
      },
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
    });

    // Devolver la respuesta de MediaCMS limpia al navegador
    return response.data;
  } catch (error) {
    request.log.error(error);
    const statusCode = error.response?.status || 500;
    const errorMessage = error.response?.data || error.message;
    return reply.code(statusCode).send({ error: errorMessage });
  }
});

// Arrancar el servidor en el puerto 3000
fastify.listen({ port: 3000, host: "0.0.0.0" }, (err, address) => {
  if (err) {
    fastify.log.error(err);
    process.exit(1);
  }
  console.log(`🚀 Servidor Wrapper LMS corriendo en: ${address}`);
});
