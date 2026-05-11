/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,ts,jsx,tsx,html}'],
  darkMode: 'class',

  theme: {
    extend: {

      // ── Fonts ──────────────────────────────────────────────
      fontFamily: {
        sans:    ['Inter', 'sans-serif'],
        display: ['Cormorant Garamond', 'Georgia', 'serif'],
        mono:    ['ui-monospace', 'SFMono-Regular', 'monospace'],
      },

      fontWeight: {
        light:    '300',
        normal:   '400',
        medium:   '500',
        semibold: '600',
        bold:     '700',
      },

      // ── Colours ────────────────────────────────────────────
      colors: {
        // Backgrounds
        bg: {
          DEFAULT: '#0a0a0c',
          alt:     '#0a0a0b',
          dark:    '#080809',
          footer:  '#17171c',
          card:    'rgba(22, 22, 26, 0.95)',
        },

        // Orange accent
        orange: {
          DEFAULT: '#f97316',
          light:   '#fb923c',
          hover:   '#fb923c',
          dim:     'rgba(249, 115, 22, 0.14)',
          glow:    'rgba(249, 115, 22, 0.40)',
        },

        // Text ramp
        ink: {
          DEFAULT: '#f4f4f5',
          muted:   'rgba(255, 255, 255, 0.45)',
          subtle:  'rgba(255, 255, 255, 0.28)',
          faint:   'rgba(255, 255, 255, 0.10)',
          footer:  '#75758a',
          footerLink: '#93939f',
          mono:    'rgba(255, 255, 255, 0.25)',
        },

        // Borders
        border: {
          DEFAULT: 'rgba(255, 255, 255, 0.08)',
          md:      'rgba(255, 255, 255, 0.10)',
          lg:      'rgba(255, 255, 255, 0.14)',
          xl:      'rgba(255, 255, 255, 0.18)',
          orange:  'rgba(249, 115, 22, 0.32)',
          'orange-strong': 'rgba(249, 115, 22, 0.60)',
          'orange-dim':    'rgba(249, 115, 22, 0.28)',
          'orange-glow':   'rgba(249, 115, 22, 0.38)',  // glass pill border
        },

        // Status colours (bg tints + text)
        status: {
          'good-bg':     'rgba(5, 150, 105, 0.15)',
          'good-border': 'rgba(5, 150, 105, 0.30)',
          'good-text':   '#34d399',
          'good-icon':   '#059669',

          'warn-bg':     'rgba(217, 119, 6, 0.15)',
          'warn-border': 'rgba(217, 119, 6, 0.30)',
          'warn-text':   '#fbbf24',
          'warn-icon':   '#d97706',

          'crit-bg':     'rgba(220, 38, 38, 0.15)',
          'crit-border': 'rgba(220, 38, 38, 0.30)',
          'crit-text':   '#f87171',
          'crit-icon':   '#dc2626',

          'info-bg':     'rgba(96, 165, 250, 0.15)',
          'info-border': 'rgba(96, 165, 250, 0.30)',
          'info-text':   '#60a5fa',
        },

        // Mac traffic-light dots (used in result card)
        dot: {
          red:    '#ff5f57',
          yellow: '#ffbd2e',
          green:  '#28c840',
        },
      },

      // ── Border radius ──────────────────────────────────────
      borderRadius: {
        'sm':   '8px',
        'md':   '10px',
        'lg':   '12px',
        'xl':   '14px',
        '2xl':  '16px',
        '3xl':  '20px',
        '4xl':  '22px',
        '5xl':  '24px',
        'pill': '999px',
      },

      // ── Box shadows ────────────────────────────────────────
      boxShadow: {
        // Navigation
        'nav':
          '0 8px 32px rgba(0,0,0,0.45), 0 0 0 0.5px rgba(255,255,255,0.04), 0 0 60px rgba(249,115,22,0.04)',

        // Cards / modals
        'card':
          '0 20px 50px rgba(0,0,0,0.50)',
        'result':
          '0 32px 80px rgba(0,0,0,0.70), 0 0 0 1px rgba(249,115,22,0.08)',
        'dropdown':
          '0 20px 60px rgba(0,0,0,0.65), 0 0 0 0.5px rgba(255,255,255,0.04)',

        // Pricing
        'pro-card':
          '0 0 0 1px rgba(249,115,22,0.10), 0 20px 50px rgba(249,115,22,0.10)',
        'pro-card-hover':
          '0 0 0 1px rgba(249,115,22,0.22), 0 24px 60px rgba(249,115,22,0.16)',
        'ultimate-card':
          '0 0 0 1px rgba(239,68,68,0.08), 0 18px 44px rgba(239,68,68,0.08)',

        // Orange glows
        'orange-sm':   '0 0 14px rgba(249,115,22,0.32)',
        'orange':      '0 0 20px rgba(249,115,22,0.40)',
        'orange-lg':   '0 4px 20px rgba(249,115,22,0.35)',
        'orange-xl':   '0 6px 28px rgba(249,115,22,0.45)',

        // FAQ active item
        'faq-open':
          '0 18px 40px rgba(249,115,22,0.08)',
        'faq-closed':
          '0 8px 20px rgba(0,0,0,0.22)',
      },

      // ── Backdrop blur (used extensively) ──────────────────
      backdropBlur: {
        'nav':    '24px',
        'hero':   '20px',
        'badge':  '8px',
        'result': '12px',
      },

      // ── Backdrop saturate ──────────────────────────────────
      backdropSaturate: {
        '200': '200%',
      },

      // ── Spacing extras ─────────────────────────────────────
      spacing: {
        '4.5':  '18px',
        '18':   '72px',
        '22':   '88px',
        '26':   '104px',
        '30':   '120px',
        '52':   '208px',
      },

      // ── Max widths ─────────────────────────────────────────
      maxWidth: {
        'nav':      '860px',
        'pricing':  '1280px',
        'faq':      '760px',
        'cta':      '56rem',   // ~896px
      },

      // ── Font sizes ─────────────────────────────────────────
      fontSize: {
        // Fixed sizes used in UI
        '2xs': ['10px', { lineHeight: '1.4' }],
        'xs':  ['11px', { lineHeight: '1.5' }],
        'sm':  ['12.5px', { lineHeight: '1.6' }],
        'base': ['13px', { lineHeight: '1.6' }],
        'md':  ['1.0625rem', { lineHeight: '1.68' }],  // body copy
        'lg':  ['15px', { lineHeight: '1.5' }],

        // Clamp scales for headings (use as CSS custom properties or inline styles)
        // These can't be expressed natively in Tailwind; use plugin or inline style:
        //   clamp(3rem, 8.5vw, 6.8rem)  — hero H1
        //   clamp(2.4rem, 5vw, 3.8rem)  — section H2 large
        //   clamp(2.2rem, 4.5vw, 3.5rem)— section H2 medium
        //   clamp(2rem, 4vw, 3rem)       — pricing H2
        //   clamp(1.8rem, 3.5vw, 2.8rem) — FAQ H2
      },

      // ── Letter spacing ─────────────────────────────────────
      letterSpacing: {
        'tighter': '-0.025em',  // logo wordmark
        'tight':   '-0.01em',   // headings, nav
        'wide':    '0.04em',    // FAQ number chips
        'wider':   '0.1em',     // overline labels
        'widest':  '0.12em',    // section overlines
      },

      // ── Line heights ───────────────────────────────────────
      lineHeight: {
        'display': '1.04',
        'heading': '1.1',
        'body':    '1.68',
        'loose':   '1.78',
      },

      // ── Transitions ────────────────────────────────────────
      transitionTimingFunction: {
        'nav':  'cubic-bezier(.4,0,.2,1)',
      },

      transitionDuration: {
        '350': '350ms',
      },

      // ── Animations ─────────────────────────────────────────
      keyframes: {
        'fade-up': {
          'from': { opacity: '0', transform: 'translateY(18px)' },
          'to':   { opacity: '1', transform: 'translateY(0)' },
        },
        'dd-in': {
          'from': { opacity: '0', transform: 'translateY(-6px) scale(0.97)' },
          'to':   { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        'glow-pulse': {
          '0%, 100%': { opacity: '0.3' },
          '50%':       { opacity: '0.6' },
        },
      },

      animation: {
        'fade-up': 'fade-up 0.4s ease both',
        'dd-in':   'dd-in 0.15s ease both',
        'glow':    'glow-pulse 3s ease-in-out infinite',
      },

      // ── Background images ──────────────────────────────────
      backgroundImage: {
        // Hero overlays
        'hero-overlay':
          'linear-gradient(rgba(5,5,6,0.58) 0%, rgba(5,5,6,0.45) 30%, rgba(5,5,6,0.72) 65%, rgba(5,5,6,0.97) 100%)',
        'fade-bottom':
          'linear-gradient(to bottom, transparent, #0a0a0c)',

        // Orange radial glow (hero top)
        'orange-glow-top':
          'radial-gradient(at center top, rgba(249,115,22,0.22) 0%, transparent 68%)',
        // FAQ section radial
        'orange-glow-center':
          'radial-gradient(circle at 50% 0%, rgba(249,115,22,0.08) 0%, transparent 55%)',

        // Pricing CTA gradient button
        'btn-orange':
          'linear-gradient(135deg, #F97316, #EA580C)',
        'btn-orange-hover':
          'linear-gradient(135deg, #FB923C, #F97316)',

        // Checks +23 card
        'card-orange':
          'linear-gradient(135deg, rgb(249,115,22) 0%, rgb(234,88,12) 100%)',
      },
    },
  },

  plugins: [],
}