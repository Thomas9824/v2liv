import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const supabaseUrl = env.VITE_SUPABASE_URL;
  const secretKey = env.SUPABASE_SECRET_KEY;

  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      proxy: supabaseUrl && secretKey
        ? {
            '/supabase-proxy': {
              target: supabaseUrl,
              changeOrigin: true,
              rewrite: (path) => path.replace(/^\/supabase-proxy/, ''),
              configure: (proxy) => {
                proxy.on('proxyReq', (proxyReq) => {
                  proxyReq.setHeader('apikey', secretKey);
                  proxyReq.setHeader('Authorization', `Bearer ${secretKey}`);
                  proxyReq.setHeader('user-agent', 'v2liv-dev-proxy/1.0');
                  proxyReq.removeHeader('origin');
                  proxyReq.removeHeader('referer');
                  proxyReq.removeHeader('sec-fetch-site');
                  proxyReq.removeHeader('sec-fetch-mode');
                  proxyReq.removeHeader('sec-fetch-dest');
                  proxyReq.removeHeader('sec-ch-ua');
                  proxyReq.removeHeader('sec-ch-ua-mobile');
                  proxyReq.removeHeader('sec-ch-ua-platform');
                });
              },
            },
          }
        : undefined,
    },
  };
});
