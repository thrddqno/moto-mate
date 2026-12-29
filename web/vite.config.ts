import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig(({ mode }) => ({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  plugins: [
    react(),
    tailwind(),
    // The phone app ships its own files; a service worker would serve stale ones after an update.
    mode !== "app" &&
      VitePWA({
        registerType: "autoUpdate",
        manifest: {
          name: "Moto Mate",
          short_name: "Moto Mate",
          description: "Personal motorcycle maintenance logbook",
          theme_color: "#14120F",
          background_color: "#14120F",
          display: "standalone",
          start_url: "/dashboard",
          icons: [
            { src: "/pwa-192x192.png", sizes: "192x192", type: "image/png" },
            { src: "/pwa-512x512.png", sizes: "512x512", type: "image/png" },
            {
              src: "/maskable-512x512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable",
            },
          ],
        },
        workbox: { navigateFallbackDenylist: [/^\/api\//], runtimeCaching: [] },
      }),
  ],
}));
