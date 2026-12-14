import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      screens: {
        tab: "720px",
        desk: "1100px",
        wide: "1800px",
      },
      colors: {
        bg: "#0a0a0a",
        panel: "#111111",
        panel2: "#171717",
        line: "#262626",
        line2: "#333333",
        fg: "#fafafa",
        chart: "#d4d4d4",
        accent: "#d9d9d9",
        proxy: "#808080",
        muted: "#a3a3a3",
        dim: "#737373",
        faint: "#404040",
      },
      fontFamily: {
        mono: [
          "ui-monospace",
          "SFMono-Regular",
          "JetBrains Mono",
          "Menlo",
          "Consolas",
          "monospace",
        ],
        sans: [
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
