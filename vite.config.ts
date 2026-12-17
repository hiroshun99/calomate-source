import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { nitro } from "nitro/vite";

export default defineConfig(({ command }) => ({
  server: {
    host: "127.0.0.1",
    port: 8080,
    strictPort: true,
    fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/*.db", "**/data/**"] },
    proxy: { "/api/nutrition": "http://127.0.0.1:8090" },
  },
  preview: { host: "127.0.0.1", port: 8080, strictPort: true },
  resolve: { tsconfigPaths: true },
  plugins: [
    tailwind(),
    tanstackStart(),
    ...(command === "build" ? [nitro({ preset: "node-server" })] : []),
    react(),
  ],
}));
