/** Decorative office-building illustration for the BD hero banner. */
export function BuildingArt({ brand }: { brand: string }) {
  const windows = [];
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 9; col += 1) {
      windows.push(
        <rect
          key={`${row}-${col}`}
          x={118 + col * 17}
          y={52 + row * 17}
          width={13}
          height={12}
          rx={1.5}
          fill={(row + col) % 3 === 0 ? '#bfe0f7' : '#7fb9e3'}
        />,
      );
    }
  }
  return (
    <svg className="bd-hero-art" viewBox="0 0 360 130" aria-hidden="true">
      <defs>
        <linearGradient id="bd-wave" x1="0" x2="1">
          <stop offset="0" stopColor="#f6a623" stopOpacity="0" />
          <stop offset="0.4" stopColor="#f6a623" />
          <stop offset="1" stopColor="#f29a12" />
        </linearGradient>
        <linearGradient id="bd-glass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a6fa6" />
          <stop offset="1" stopColor="#0d3f66" />
        </linearGradient>
      </defs>
      <path d="M0 70 C 90 20, 180 110, 360 18" stroke="url(#bd-wave)" strokeWidth="9" fill="none" strokeLinecap="round" />
      <path d="M30 96 C 120 60, 220 110, 360 50" stroke="#0a3a5c" strokeOpacity="0.12" strokeWidth="14" fill="none" />
      <polygon points="108,40 280,24 280,128 108,128" fill="url(#bd-glass)" />
      <polygon points="280,24 316,40 316,128 280,128" fill="#0a3a5c" />
      <rect x="196" y="28" width="78" height="20" rx="3" fill="#fff" />
      <text x="235" y="42.5" textAnchor="middle" fontSize="13" fontWeight="700" fill="#0a3a5c" fontFamily="Georgia, serif">
        {brand}
      </text>
      {windows}
      <rect x="108" y="122" width="208" height="6" fill="#e8eef4" />
      <rect x="180" y="104" width="30" height="18" rx="2" fill="#bfe0f7" />
      {[86, 330].map((x) => (
        <g key={x}>
          <rect x={x - 2} y="104" width="4" height="22" fill="#6b4a2b" />
          <circle cx={x} cy="98" r="14" fill="#3f9b4a" />
          <circle cx={x - 7} cy="104" r="9" fill="#58b85f" />
        </g>
      ))}
    </svg>
  );
}
