import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { powerApps } from "@microsoft/power-apps-vite/plugin"

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), powerApps()],
  // Die beiden Zusatzseiten gehören zur Anmeldung beim KI-Agenten
  build: { rollupOptions: { input: ['index.html', 'agent-signin.html', 'agent-redirect.html'] } },
});
