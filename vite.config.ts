import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const supabaseUrl = env.VITE_SUPABASE_URL;
  const anonKey = env.VITE_SUPABASE_ANON_KEY;

  return {
    plugins: [react(), tailwindcss()],
    build: {
      rollupOptions: {
        output: {
          // Libraries rarely change: a new version of the app does not download them again.
          manualChunks: {
            react: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client'],
            supabase: ['@supabase/auth-js', '@supabase/postgrest-js'],
          },
        },
      },
    },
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
