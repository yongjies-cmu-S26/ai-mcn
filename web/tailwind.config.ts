import type { Config } from 'tailwindcss';

// Analyst Terminal — editorial data-terminal tokens.
// Signal system: lime = winners, coral = flops.
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#08090B',
        panel: '#0F1115',
        panel2: '#15181D',
        line: '#222731',
        text: '#ECEEF0',
        muted: '#929AA6',
        faint: '#5A626E',
        lime: '#C8FA4B',
        coral: '#FF6B4A',
        amber: '#FFC861',
      },
      fontFamily: {
        display: ['var(--font-display)', 'Georgia', 'serif'],
        body: ['var(--font-body)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
export default config;
