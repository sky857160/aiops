/** @type {import('tailwindcss').Config} */

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    container: {
      center: true,
    },
    extend: {
      colors: {
        cyber: {
          bg: '#060b14',
          surface: '#0d1421',
          border: '#1e2d4a',
          cyan: '#00d4ff',
          green: '#00ff88',
          text: '#e0e8f0',
          muted: '#8899aa',
          dim: '#4a6a8a',
        }
      },
      fontFamily: {
        sans: ['"Noto Sans SC"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
    },
  },
  plugins: [],
};