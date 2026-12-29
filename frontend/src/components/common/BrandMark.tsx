const DOTS = Array.from({ length: 22 }, (_, index) => {
  const angle = (index / 22) * Math.PI * 2 - Math.PI / 2;
  const ring = index % 2 === 0 ? 15 : 10;
  const size = 1.6 + ((index * 7) % 5) * 0.55;
  return {
    cx: 20 + Math.cos(angle) * ring,
    cy: 20 + Math.sin(angle) * ring,
    r: size,
    fill: index % 5 === 0 ? '#f6a623' : index % 3 === 0 ? '#1f8fe0' : '#0a3a5c',
  };
});

export function BrandMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      {DOTS.map((dot, index) => (
        <circle key={index} cx={dot.cx} cy={dot.cy} r={dot.r} fill={dot.fill} />
      ))}
    </svg>
  );
}

export function BrandLogo({ name }: { name: string }) {
  return (
    <span className="brand-logo">
      <BrandMark />
      <span className="brand-logo-text">{name}</span>
    </span>
  );
}
