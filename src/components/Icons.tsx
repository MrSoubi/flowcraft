/** Small stroke icons for the toolbar: one visual weight on every platform, unlike Unicode glyphs. */

const PATHS = {
  menu: 'M4 6h16M4 12h16M4 18h16',
  undo: 'M9 14l-4-4 4-4M5 10h9a5 5 0 0 1 0 10h-2',
  redo: 'M15 14l4-4-4-4M19 10h-9a5 5 0 0 0 0 10h2',
  reset: 'M6 5v14M19 5l-10 7 10 7z',
  step: 'M5 5l10 7-10 7zM19 5v14',
  chevron: 'M6 9l6 6 6-6',
  auto: 'M5 9h14v10H5zM12 9V5.5M9.5 13v2M14.5 13v2M12 4.5v.01',
  alert: 'M12 4l9 16H3zM12 10v4M12 17v.01',
  batch: 'M3 20h18M6 20v-6M11 20V5M16 20v-9',
  settings: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM8 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  resource: 'M4 12h15M14 7l5 5-5 5',
  state: 'M4 12h2M9 12h2M14 12h5M15 8l4 4-4 4',
  alignLeft: 'M4 4v16M8 7h11v4H8zM8 14h6v4H8z',
  alignCenter: 'M12 4v16M6 7h12v4H6zM8 14h8v4H8z',
  alignRight: 'M20 4v16M5 7h11v4H5zM10 14h6v4h-6z',
  alignTop: 'M4 4h16M7 8h4v11H7zM14 8h4v6h-4z',
  alignMiddle: 'M4 12h16M7 6h4v12H7zM14 8h4v8h-4z',
  alignBottom: 'M4 20h16M7 5h4v11H7zM14 10h4v6h-4z',
  spreadH: 'M4 4v16M20 4v16M10 8h4v8h-4z',
  spreadV: 'M4 4h16M4 20h16M8 10h8v4H8z',
} as const;

const FILLED = {
  play: 'M7 4.5v15l13-7.5z',
  pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
} as const;

export type IconName = keyof typeof PATHS | keyof typeof FILLED;

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  const filled = name in FILLED;
  return (
    <svg
      className="ico"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={filled ? FILLED[name as keyof typeof FILLED] : PATHS[name as keyof typeof PATHS]} />
    </svg>
  );
}
