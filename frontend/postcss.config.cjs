// CommonJS format so Turbopack resolves require() from THIS file's location
// (frontend/node_modules), not the incorrect parent workspace root.
module.exports = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};
