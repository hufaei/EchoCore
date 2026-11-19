import { defineConfig } from 'vite';

// GitHub Pages serves the repository site under /EchoCore/, with one path per app (ADR-0004).
export default defineConfig({
  base: '/EchoCore/echo-crypt/',
});
