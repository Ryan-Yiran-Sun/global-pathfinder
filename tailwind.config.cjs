/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        pine: { 50: '#eef3f0', 100: '#dde8e2', 300: '#91aa9f', 500: '#4c7463', 600: '#355b4b', 700: '#29483c', 900: '#172b24' },
        gold: { 200: '#ded3a8', 400: '#c8b774', 600: '#988643' },
      },
      fontFamily: { sans: ['Inter', 'ui-sans-serif', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'] },
      boxShadow: { glass: '0 18px 45px rgba(29,45,38,.08)', soft: '0 8px 24px rgba(29,45,38,.06)' },
      animation: { 'fade-up': 'fadeUp .45s ease-out both', 'gentle-pulse': 'gentlePulse 2s ease-in-out infinite' },
      keyframes: {
        fadeUp: { '0%': { opacity: '0', transform: 'translateY(8px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
        gentlePulse: { '0%, 100%': { opacity: '.55' }, '50%': { opacity: '1' } },
      },
    },
  },
  plugins: [],
}
