import type { Config } from 'tailwindcss';

// Analyst Terminal tokens (lifted from previews/vibe-analyst-terminal.html)
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#0A0B0D',
        panel: '#111317',
        panel2: '#15181D',
        line: '#23262B',
        text: '#E7E9EA',
        muted: '#8A9099',
        faint: '#5A6069',
        lime: '#C2F94B',
      },
      fontFamily: {
        display: ['var(--font-space-grotesk)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-plex-mono)', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
export default config;
