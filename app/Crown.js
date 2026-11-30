export default function Crown({ size = 40, white = false }) {
  const stroke = white ? '#FFFFFF' : '#102544';
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M10 46 L14 18 L25 32 L32 12 L39 32 L50 18 L54 46 Z" fill="#F2D2B8" stroke={stroke} strokeWidth="3" strokeLinejoin="round" />
      <line x1="32" y1="12" x2="32" y2="38" stroke="#145CD6" strokeWidth="2.5" />
      <circle cx="14" cy="18" r="4" fill="#145CD6" />
      <circle cx="32" cy="12" r="4" fill="#145CD6" />
      <circle cx="50" cy="18" r="4" fill="#145CD6" />
      <circle cx="32" cy="38" r="3.5" fill="#145CD6" />
      <rect x="10" y="50" width="44" height="5" rx="1" fill="#B68A42" />
    </svg>
  );
}
