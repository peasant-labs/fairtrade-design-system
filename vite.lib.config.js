import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { LIB_EXTERNALS } from './scripts/lib-externals.mjs'

const LIB_ENTRIES = {
  ui: 'src/ui/index.js',
  // ./icons passthrough — re-exports lucide-react (kept external below),
  // so consumers tree-shake named icons from the shared fairtrade copy.
  icons: 'src/icons.js',
  // ./closed-value: the shared closed-set factory every surface set (and a
  // host's own set) is built from. Dependency-free, so it stays a tiny entry.
  'closed-value': 'src/ui/closed-value.js',
  // Per-surface entry points (HYBRID boundary): each app imports only its
  // own surface bundle, so a peasant app importing ./graph never pulls in
  // the village ./commons surfaces (intra-package bundle isolation). As
  // separate entries these code-split cleanly; the isolation guard
  // (scripts/assert-pack-contents.mjs) asserts the split holds across each
  // entry's transitive module closure.
  graph: 'src/ui/graph/index.js',
  commons: 'src/ui/commons/index.js',
  analytics: 'src/ui/analytics/index.js',
  // ./share: the transcript share card, drawn by satori on a server and by React DOM on a
  // page. Hook-free and react-dom-free; scripts/assert-pack-contents.mjs asserts it stays so.
  share: 'src/share/index.js',
}

const ENTRY_OUTPUT_BY_ID = new Map(
  Object.entries(LIB_ENTRIES).map(([name, rel]) => [resolve(rel), `${name}.js`]),
)

export default defineConfig({
  publicDir: false,
  plugins: [react()],
  build: {
    outDir: 'dist/lib',
    emptyOutDir: true,
    lib: {
      entry: LIB_ENTRIES,
      formats: ['es'],
      cssFileName: 'ui-imports',
    },
    rollupOptions: {
      external: [...LIB_EXTERNALS],
      output: {
        preserveModules: true,
        preserveModulesRoot: 'src',
        entryFileNames: (chunkInfo) =>
          (chunkInfo.facadeModuleId && ENTRY_OUTPUT_BY_ID.get(chunkInfo.facadeModuleId)) ||
          '[name].js',
      },
    },
  },
})
