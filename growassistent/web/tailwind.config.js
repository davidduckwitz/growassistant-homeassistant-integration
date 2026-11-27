// Tailwind-Konfiguration (Play-CDN). Als eigene Datei statt Inline-Skript,
// damit die Content-Security-Policy der Desktop-App keine Inline-Skripte erlauben muss.
tailwind.config = {
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
      colors: {
        leaf: { 50: '#f0fdf4', 100: '#dcfce7', 500: '#22c55e', 600: '#16a34a', 700: '#15803d', 900: '#14532d', 950: '#0a2e1a' },
      },
    },
  },
};
