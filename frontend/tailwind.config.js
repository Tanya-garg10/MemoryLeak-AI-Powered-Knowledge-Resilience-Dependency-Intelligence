/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { 950: "#050912", 900: "#080e1c", 800: "#0c1426", 700: "#14203a", 600: "#1d2b4a" },
        cyan: { 300: "#67e8f9", 400: "#22d3ee", 500: "#06b6d4" },
        warn: { 400: "#fb923c", 500: "#f97316" },
      },
      fontFamily: { sans: ["Inter", "ui-sans-serif", "system-ui", "Segoe UI", "sans-serif"] },
    },
  },
  plugins: [],
};
