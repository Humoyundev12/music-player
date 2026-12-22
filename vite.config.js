import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { handleApiRequest } from './server/apiHandler.js';

function neonBackendPlugin() {
  const attachMiddleware = (middlewares) => {
    middlewares.use(async (req, res, next) => {
      try {
        const handled = await handleApiRequest(req, res);
        if (handled) return;
      } catch (err) {
        console.error('Vite middleware API xatosi:', err);
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ success: false, error: err.message }));
        }
        return;
      }
      next();
    });
  };

  return {
    name: 'neon-postgresql-api-plugin',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  server: {
    host: true, // 0.0.0.0 barcha tarmoq interfeyslariga ulanadi (telefon, planshet, kompyuter)
    port: 5173,
  },
  preview: {
    host: true,
    port: 4173,
  },
  plugins: [
    react(),
    tailwindcss(),
    neonBackendPlugin(),
  ],
});
