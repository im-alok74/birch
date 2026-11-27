const config = {
  plugins: {
    "@tailwindcss/postcss": {},
    // Flattens Tailwind's @layer blocks so older browsers (Edge/Chrome before v99, common on shop PCs)
    // still get styles instead of a raw unstyled page.
    "@csstools/postcss-cascade-layers": {},
  },
};

export default config;
