/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,ts,jsx,tsx,html}'],
  // Light theme only — modelled on the "beautiful-ui" reference system.

  theme: {
    extend: {

      // ── Fonts ──────────────────────────────────────────────
      fontFamily: {
        sans:    ['Inter', 'system-ui', 'sans-serif'],
        // `display` kept for backwards-compat with existing markup, now sans.
        display: ['Inter', 'system-ui', 'sans-serif'],
        mono:    ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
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
        // Surfaces / backgrounds (existing token names, repointed to light)
        bg: {
          DEFAULT: '#f7f7f5',                 // app background (warm off-white)
          alt:     '#fbfbfa',                 // slightly raised panels
          dark:    '#f0f0ec',                 // inset fields / hover wells
          footer:  '#efefec',
          card:    '#ffffff',                 // cards, modals, dropdowns
        },

        // Primary action accent — reference warm orange
        orange: {
          DEFAULT: '#e56d24',
          light:   '#f0803a',
          hover:   '#cf5f1c',
          dim:     '#fdeee2',                 // soft peach fill
          pastel:  '#ffd6b8',
          glow:    'rgba(229, 109, 36, 0.25)',
        },

        // Reference accents
        emerald: {
          DEFAULT: '#1f7a5f',
          light:   '#2a9074',
          ink:     '#0f5c45',
          soft:    '#e4f5ec',
          pastel:  '#bff3dd',
        },
        sky: {
          DEFAULT: '#2f6fec',
          ink:     '#1e56c8',
          soft:    '#e7effe',
          pastel:  '#bfe0ff',
        },
        violet: {
          DEFAULT: '#7048e8',
          soft:    '#efeafe',
          pastel:  '#ddd2fb',
        },

        // Text ramp
        ink: {
          DEFAULT: '#1c1c1a',                 // headings / primary
          body:    '#52524e',                 // body copy
          muted:   '#6f6f69',                 // secondary
          subtle:  '#9a9a93',                 // helper text
          faint:   '#c7c7c0',                 // disabled / captions
          footer:  '#83837d',
          footerLink: '#5f5f59',
          mono:    '#a6a6a0',
        },

        // Borders
        border: {
          DEFAULT: 'rgba(23, 23, 21, 0.09)',
          md:      'rgba(23, 23, 21, 0.12)',
          lg:      'rgba(23, 23, 21, 0.16)',
          xl:      'rgba(23, 23, 21, 0.20)',
          orange:  'rgba(229, 109, 36, 0.35)',
          'orange-strong': 'rgba(229, 109, 36, 0.55)',
          'orange-dim':    'rgba(229, 109, 36, 0.28)',
          'orange-glow':   'rgba(229, 109, 36, 0.35)',
          emerald: 'rgba(31, 122, 95, 0.30)',
        },

        // Status colours — light pastel tint + readable text
        status: {
          'good-bg':     '#e4f5ec',
          'good-border': 'rgba(31, 122, 95, 0.28)',
          'good-text':   '#1f7a5f',
          'good-icon':   '#1f7a5f',

          'warn-bg':     '#fdeee2',
          'warn-border': 'rgba(180, 90, 27, 0.28)',
          'warn-text':   '#b4531a',
          'warn-icon':   '#cf5f1c',

          'crit-bg':     '#fdeae8',
          'crit-border': 'rgba(192, 57, 43, 0.26)',
          'crit-text':   '#c0392b',
          'crit-icon':   '#c0392b',

          'info-bg':     '#e7effe',
          'info-border': 'rgba(47, 111, 236, 0.26)',
          'info-text':   '#2f6fec',
        },

        // Mac traffic-light dots (kept for any window-chrome usage)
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

      // ── Box shadows (soft, light-theme) ────────────────────
      boxShadow: {
        'nav':     '0 1px 2px rgba(17,17,15,0.05)',
        'sm':      '0 1px 2px rgba(17,17,15,0.05)',
        'card':    '0 1px 3px rgba(17,17,15,0.06), 0 1px 2px rgba(17,17,15,0.04)',
        'card-hover': '0 6px 20px rgba(17,17,15,0.09)',
        'result':  '0 12px 40px rgba(17,17,15,0.10), 0 0 0 1px rgba(23,23,21,0.05)',
        'dropdown':'0 12px 32px rgba(17,17,15,0.14), 0 0 0 1px rgba(23,23,21,0.05)',
        'pop':     '0 8px 28px rgba(17,17,15,0.12)',

        // Accent glows
        'orange-sm': '0 1px 2px rgba(229,109,36,0.20)',
        'orange':    '0 2px 12px rgba(229,109,36,0.22)',
        'orange-lg': '0 4px 18px rgba(229,109,36,0.24)',
        'emerald':   '0 2px 12px rgba(31,122,95,0.20)',
      },

      // ── Backdrop blur ──────────────────────────────────────
      backdropBlur: {
        'nav':    '12px',
        'hero':   '16px',
        'badge':  '6px',
        'result': '10px',
      },

      backdropSaturate: {
        '200': '180%',
      },

      // ── Spacing extras ─────────────────────────────────────
      spacing: {
        '4.5':  '18px',
        '18':   '72px',
        '22':   '88px',
        '26':   '104px',
        '30':   '120px',
        '52':   '208px',
        'sidebar': '236px',
      },

      // ── Max widths ─────────────────────────────────────────
      maxWidth: {
        'nav':      '860px',
        'content':  '1200px',
        'reading':  '760px',
      },

      // ── Font sizes ─────────────────────────────────────────
      fontSize: {
        '2xs': ['10px', { lineHeight: '1.4' }],
        'xs':  ['11px', { lineHeight: '1.5' }],
        'sm':  ['12.5px', { lineHeight: '1.55' }],
        'base': ['13px', { lineHeight: '1.6' }],
        'md':  ['15px', { lineHeight: '1.6' }],
        'lg':  ['17px', { lineHeight: '1.5' }],
      },

      letterSpacing: {
        'tighter': '-0.03em',
        'tight':   '-0.015em',
        'wide':    '0.04em',
        'wider':   '0.08em',
        'widest':  '0.12em',
      },

      lineHeight: {
        'display': '1.06',
        'heading': '1.15',
        'body':    '1.6',
        'loose':   '1.72',
      },

      transitionTimingFunction: {
        'nav':  'cubic-bezier(.4,0,.2,1)',
      },

      transitionDuration: {
        '350': '350ms',
      },

      // ── Animations ─────────────────────────────────────────
      keyframes: {
        'fade-up': {
          'from': { opacity: '0', transform: 'translateY(14px)' },
          'to':   { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': {
          'from': { opacity: '0' },
          'to':   { opacity: '1' },
        },
        'dd-in': {
          'from': { opacity: '0', transform: 'translateY(-6px) scale(0.98)' },
          'to':   { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        'shimmer': {
          '100%': { transform: 'translateX(100%)' },
        },
        'blink': {
          '0%, 100%': { opacity: '1' },
          '50%':      { opacity: '0' },
        },
      },

      animation: {
        'fade-up': 'fade-up 0.4s cubic-bezier(.2,.7,.3,1) both',
        'fade-in': 'fade-in 0.3s ease both',
        'dd-in':   'dd-in 0.15s ease both',
        'blink':   'blink 1s steps(1) infinite',
      },

      backgroundImage: {
        'btn-orange':      'linear-gradient(180deg, #ef7c33 0%, #e56d24 100%)',
        'btn-emerald':     'linear-gradient(180deg, #2a9074 0%, #1f7a5f 100%)',
        'shimmer':         'linear-gradient(90deg, transparent, rgba(23,23,21,0.06), transparent)',
      },
    },
  },

  plugins: [],
}
