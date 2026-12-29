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
    // Only for the manifest. A service worker showed the previous site after every update, so the
    // one shipped now removes itself, and its saved files, from browsers that still have the old one.
    mode !== "app" &&
      VitePWA({
        selfDestroying: true,
        injectRegister: false,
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
      }),
  ],
}));
