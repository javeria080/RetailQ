/** RETAILQ - Tailwind Configuration
 * "AI Vision" purple theme — see theme/muiTheme.js for the matching
 * MUI palette (kept in sync so Tailwind utilities and MUI components
 * look identical).
 */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#f5f3ff',
          100: '#ede9fe',
          200: '#ddd6fe',
          300: '#c4b5fd',
          400: '#a78bfa',
          500: '#8b5cf6',
          600: '#7c3aed',
          700: '#6d28d9',
          800: '#5b21b6',
          900: '#4c1d95',
        },
      },
      backgroundImage: {
        'primary-gradient': 'linear-gradient(135deg, #6d28d9 0%, #8b5cf6 100%)',
        'hero-gradient': 'linear-gradient(160deg, #2e1065 0%, #5b21b6 45%, #7c3aed 100%)',
      },
      borderRadius: {
        xl2: '1.25rem',
      },
    },
  },
  plugins: [],
};
