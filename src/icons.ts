const paths = {
  sound: 'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 5q7 7 0 14',
  mute: 'M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6',
  expand: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
  shrink: 'M9 4v5H4m11-5v5h5M9 20v-5H4m11 5v-5h5',
  pause: 'M8 5v14M16 5v14',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2.1Q12 12 12 14M12 17h.01',
  close: 'M5 5l14 14M5 19 19 5',
  fire: 'M13 2c0 5-5 6-5 11-1-1-2-3-2-4C0 17 7 22 12 22c7 0 10-7 7-12-1 3-2 3-2 3 1-5-1-9-4-11Z',
  clock: 'M21 13a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 9v4l3 2M10 1h4',
  fast: 'M3 5l9 7-9 7zM12 5l9 7-9 7z',
  chevron: 'M9 5l7 7-7 7',
  restart: 'M3 4v6h6M3 10a9 9 0 1 1 1 7',
  check: 'M3 13l6 6L21 5',
  back: 'M5 12h15M12 5l-7 7 7 7',
  tips: 'M9 18h6M10 21h4M9 15q0-2-2-4a6 6 0 1 1 10 0q-2 2-2 4z',
  arrow: 'M5 12h15M13 5l7 7-7 7',
}
export const icon = (name: keyof typeof paths) =>
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + paths[name] + '"/></svg>'
