/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // "prompt": a new version waits until the user accepts, so an open check-in form is never reloaded mid-entry.
      registerType: "prompt",
      includeAssets: ["favicon.ico", "favicon-*.png", "apple-touch-icon.png", "brand/*.png", "screenshots/*.png", "notification-click.js"],
      manifest: {
        id: "/",
        name: "SSA India Check-ins",
        short_name: "SSA Check-in",
        description: "Visitor check-in for SSA India, Moon & Baker and Tentuff: check visitors in, alert the right team instantly and track footfall.",
        lang: "en-IN",
        dir: "ltr",
        start_url: "/",
        scope: "/",
        display: "standalone",
        display_override: ["standalone", "minimal-ui"],
        orientation: "any",
        background_color: "#faf8f8",
        theme_color: "#c4121a",
        categories: ["business", "productivity"],
        prefer_related_applications: false,
        launch_handler: { client_mode: "focus-existing" },
        icons: [
          ...[48, 72, 96, 144, 192, 256, 384, 512].map((n) => ({ src: `pwa-${n}x${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose: "any" })),
          { src: "pwa-maskable-192x192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
          { src: "pwa-maskable-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          { src: "pwa-monochrome-512x512.png", sizes: "512x512", type: "image/png", purpose: "monochrome" },
        ],
        screenshots: [
          { src: "screenshots/sign-in-wide.png", sizes: "1280x720", type: "image/png", form_factor: "wide", label: "Sign in to SSA India Check-ins" },
          { src: "screenshots/sign-in-narrow.png", sizes: "390x844", type: "image/png", form_factor: "narrow", label: "Sign in on your phone" },
        ],
        shortcuts: [
          { name: "New check-in", short_name: "Check in", description: "Check a visitor in", url: "/check-in", icons: [{ src: "pwa-192x192.png", sizes: "192x192" }] },
          { name: "Check-ins", short_name: "Check-ins", description: "Browse recent check-ins", url: "/check-ins", icons: [{ src: "pwa-192x192.png", sizes: "192x192" }] },
          { name: "Dashboard", short_name: "Dashboard", description: "Today's footfall", url: "/dashboard", icons: [{ src: "pwa-192x192.png", sizes: "192x192" }] },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,woff2,png,svg,ico}"],
        cleanupOutdatedCaches: true,
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [{ urlPattern: ({ url }) => url.pathname.startsWith("/api/"), handler: "NetworkOnly" }],
        // SW helper that opens the right route when a notification is tapped.
        importScripts: ["notification-click.js"],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: { proxy: { "/api": "http://localhost:8000" } },
  test: { environment: "jsdom", globals: true, setupFiles: ["./src/test-setup.ts"] },
});
