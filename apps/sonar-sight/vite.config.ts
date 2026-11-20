import { defineConfig } from 'vite';

// GitHub Pages serves this app at https://hufaei.github.io/EchoCore/sonar-sight/ (ADR-0004).
// Vite requires a default export here.
export default defineConfig({
  base: '/EchoCore/sonar-sight/',
});
