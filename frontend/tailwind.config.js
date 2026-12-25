/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx,js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        cairo: ['Cairo', 'Tajawal', 'system-ui', 'sans-serif'],
      },
      colors: {
        ahwa: {
          warm: '#f59e0b',
          brass: '#d97706',
          tea: '#92400e',
          dark: '#1c1917',
        },
        cyber: {
          cyan: '#06b6d4',
          neon: '#22d3ee',
          violet: '#8b5cf6',
          pink: '#ec4899',
          dark: '#0f172a',
        },
      },
    },
  },
  plugins: [],
};
