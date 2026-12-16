import type { Config } from 'tailwindcss'

const config: Config = {
  darkMode: ['class'],
  content: [
    './index.html',
    './src/**/*.{ts,tsx}',
  ],
  theme: {
    // Flat design: depth comes from borders and surface tones, never shadows.
    boxShadow: {
      sm: 'none',
      DEFAULT: 'none',
      md: 'none',
      lg: 'none',
      xl: 'none',
      '2xl': 'none',
      inner: 'none',
      none: 'none',
    },
    extend: {
      colors: {
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        border: 'hsl(var(--border))',
        'border-strong': 'hsl(var(--border-strong))',
        input: 'hsl(var(--input))',
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        destructive: 'hsl(var(--destructive))',
        sidebar: 'hsl(var(--sidebar))',
        panel: 'hsl(var(--panel))',
        surface: 'hsl(var(--surface))',
        active: 'hsl(var(--active))',
        tertiary: 'hsl(var(--tertiary))',
        'code-bg': 'hsl(var(--code-bg))',
        'tag-bg': 'hsl(var(--tag-bg))',
        'tag-text': 'hsl(var(--tag-text))',
      },
      fontFamily: {
        sans: ['var(--font-app)', 'Inter', 'sans-serif'],
        serif: ['var(--font-app)', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      keyframes: {
        // The Claude mark while Claude is using inkwell: turns and breathes.
        'claude-working': {
          '0%': { transform: 'rotate(0deg) scale(1)' },
          '25%': { transform: 'rotate(90deg) scale(0.75)' },
          '50%': { transform: 'rotate(180deg) scale(1.15)' },
          '75%': { transform: 'rotate(270deg) scale(0.85)' },
          '100%': { transform: 'rotate(360deg) scale(1)' },
        },
      },
      animation: {
        'claude-working': 'claude-working 1.8s ease-in-out infinite',
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
    },
  },
  plugins: [],
}

export default config
