import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Each build gets an id; the app compares it with /version.json to notice new deploys.
const buildId = Date.now().toString(36);

function versionFile(): Plugin {
  return {
    name: 'version-file',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ buildId }) });
    },
  };
}

export default defineConfig({
  plugins: [react(), versionFile()],
  define: { __BUILD_ID__: JSON.stringify(buildId) },
});
