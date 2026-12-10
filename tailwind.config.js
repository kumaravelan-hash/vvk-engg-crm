/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./client/src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Montserrat', 'sans-serif'],
        montserrat: ['Montserrat', 'sans-serif'],
        display: ['Zalando Sans Expanded', 'Montserrat', 'sans-serif'],
        cta: ['Manrope', 'Montserrat', 'sans-serif'],
      },
      colors: {
        vvk: {
          50: '#f0f7ff',
          100: '#e0effe',
          200: '#b9dffe',
          300: '#7cc4fd',
          400: '#36a5fa',
          500: '#0c87eb',
          600: '#026bc9',
          700: '#0355a2',
          800: '#074885',
          900: '#0c3d6e',
          950: '#082649',
        },
        gold: {
          50: '#fbf9ed',
          100: '#f5f0ce',
          200: '#ece09c',
          300: '#dfc963',
          400: '#d4b338',
          500: '#bc9827',
          600: '#9d751e',
          700: '#7d551c',
          800: '#69441e',
          900: '#5a3a1f',
        }
      }
    },
  },
  plugins: [],
}
