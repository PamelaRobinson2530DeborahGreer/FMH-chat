/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        panel: 'var(--panel)',
        sidebar: 'var(--sidebar)',
        mine: 'var(--mine)',
        accent: 'var(--accent)',
        text: 'var(--text)',
        muted: 'var(--muted)'
      },
      boxShadow: {
        soft: 'var(--shadow-soft)'
      },
      borderRadius: {
        lg: 'var(--radius-lg)',
        sm: 'var(--radius-sm)'
      }
    }
  },
  plugins: []
};
