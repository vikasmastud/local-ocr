import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset URLs keep the build portable on GitHub Pages, S3
  // sub-folders and other static hosts.
  base: './',
});
