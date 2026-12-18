import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        obsidian: "#050807",
        surface: "#101813",
        emeraldAccent: "#00E58A",
        emeraldDark: "#073B28",
        titanium: "#A7B1AD",
        ice: "#F3F7F5",
        recRed: "#FF4545",
      },
      boxShadow: {
        glow: "0 0 28px rgba(0, 229, 138, 0.24)",
        redGlow: "0 0 28px rgba(255, 69, 69, 0.34)",
      },
    },
  },
  plugins: [],
};

export default config;
