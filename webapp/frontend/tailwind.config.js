/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        bench: "#eef4fb",
        ink: "#16243a",
        muted: "#4a6080",
        accent: "#2f6fed",
        accentdeep: "#1c4ed8",
      },
      /* One family for the whole app. The stack starts with the variable
       * UI faces that ship with current operating systems (Inter if it is
       * installed, then the Segoe/SF/Roboto UI faces) and falls back to
       * system-ui, so nothing has to be downloaded and the app still works
       * offline. */
      fontFamily: {
        sans: [
          "Inter var",
          "Inter",
          "Segoe UI Variable Text",
          "Segoe UI",
          "system-ui",
          "-apple-system",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
        mono: ["ui-monospace", "SFMono-Regular", "Cascadia Mono", "Consolas", "monospace"],
      },
      /* A deliberately larger, tighter type scale than Tailwind's default:
       * the pilot feedback was that everything read too small. At the 17px
       * root these map to 14 / 16 / 18 / 20 / 23 / 27 / 34 px. */
      fontSize: {
        xs: ["0.82rem", { lineHeight: "1.35", letterSpacing: "0.01em" }],
        sm: ["0.94rem", { lineHeight: "1.5", letterSpacing: "0.004em" }],
        base: ["1.06rem", { lineHeight: "1.58", letterSpacing: "-0.006em" }],
        lg: ["1.18rem", { lineHeight: "1.45", letterSpacing: "-0.012em" }],
        xl: ["1.35rem", { lineHeight: "1.35", letterSpacing: "-0.018em" }],
        "2xl": ["1.6rem", { lineHeight: "1.25", letterSpacing: "-0.022em" }],
        "3xl": ["2rem", { lineHeight: "1.15", letterSpacing: "-0.028em" }],
      },
      boxShadow: {
        card: "0 1px 2px rgba(15,32,56,.06), 0 18px 40px -18px rgba(15,32,56,.28)",
        float: "0 2px 6px rgba(15,32,56,.12), 0 22px 46px -20px rgba(15,32,56,.45)",
      },
      borderRadius: {
        xl2: "1.15rem",
      },
    },
  },
  plugins: [],
};
