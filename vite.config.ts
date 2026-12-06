import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const supabaseUrl = env.VITE_SUPABASE_URL;
  const anonKey = env.VITE_SUPABASE_ANON_KEY;

  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      proxy: supabaseUrl && anonKey
        ? {
            '/supabase-proxy': {
              target: supabaseUrl,
              changeOrigin: true,
              rewrite: (path) => path.replace(/^\/supabase-proxy/, ''),
              configure: (proxy) => {
                proxy.on('proxyReq', (proxyReq) => {
                  proxyReq.setHeader('apikey', anonKey);
                });
              },
            },
          }
        : undefined,
    },
  };
});
