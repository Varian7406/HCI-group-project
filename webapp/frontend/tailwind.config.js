/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        bench: "#eef4fb",
        ink: "#1e3a5f",
        muted: "#5b7290",
        accent: "#3b82f6",
        accentdeep: "#1d4ed8",
      },
    },
  },
  plugins: [],
};
