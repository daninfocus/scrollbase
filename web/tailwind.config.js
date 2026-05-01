export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
      },
      colors: {
        'mercury-blue':   '#5266eb',
        'ghost-blue':     '#cdddff',
        'deep-space':     '#171721',
        'midnight-slate': '#1e1e2a',
        'graphite':       '#272735',
        'lead':           '#70707d',
        'starlight':      '#ededf3',
        'silver':         '#c3c3cc',
      },
      borderRadius: {
        pill:    '32px',
        'pill-lg': '40px',
      },
    },
  },
  plugins: [],
}
