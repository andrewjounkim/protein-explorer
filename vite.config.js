import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths, so the built site works whether GitHub Pages
  // serves it from the domain root or from /protein-explorer/.
  base: './',
  test: {
    // Our tests are pure math and text parsing, so they don't need a browser.
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
});
