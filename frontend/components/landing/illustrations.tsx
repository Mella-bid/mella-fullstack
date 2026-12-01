/**
 * Original product illustrations, flat shapes in the brand palette.
 * They are drawn for the example lots on the landing page – no stock imagery, no third-party artwork.
 */
/** Pass a translated `label` when the drawing carries meaning; without one it is hidden from screen readers. */
type P = { className?: string; label?: string };

const a11y = (label?: string) => (label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true });

export function WashingMachine({ className, label }: P) {
  return (
    <svg viewBox="0 0 200 220" className={className} {...a11y(label)}>
      <ellipse cx="100" cy="208" rx="70" ry="7" fill="#171b4a" opacity=".14" />
      <rect x="32" y="14" width="136" height="188" rx="16" fill="#ffffff" stroke="#171b4a" strokeWidth="4" />
      <path d="M32 54h136" stroke="#171b4a" strokeWidth="4" />
      <circle cx="58" cy="34" r="7" fill="#ffc21a" stroke="#171b4a" strokeWidth="3" />
      <rect x="82" y="28" width="52" height="12" rx="6" fill="#e0e4ff" stroke="#171b4a" strokeWidth="3" />
      <circle cx="150" cy="34" r="4" fill="#e8523f" />
      <circle cx="100" cy="124" r="52" fill="#e0e4ff" stroke="#171b4a" strokeWidth="4" />
      <circle cx="100" cy="124" r="38" fill="#3341e5" stroke="#171b4a" strokeWidth="4" />
      <path d="M68 128c9-9 18 9 27 0s18 9 27 0" fill="none" stroke="#9ba6ff" strokeWidth="4" strokeLinecap="round" />
      <path d="M78 106a30 30 0 0 1 20-12" fill="none" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" opacity=".7" />
      <rect x="48" y="190" width="14" height="12" rx="3" fill="#171b4a" />
      <rect x="138" y="190" width="14" height="12" rx="3" fill="#171b4a" />
    </svg>
  );
}

export function Smartphone({ className, label }: P) {
  return (
    <svg viewBox="0 0 160 220" className={className} {...a11y(label)}>
      <ellipse cx="80" cy="210" rx="48" ry="6" fill="#171b4a" opacity=".14" />
      <rect x="32" y="10" width="96" height="196" rx="18" fill="#171b4a" />
      <rect x="39" y="18" width="82" height="180" rx="12" fill="#ffc21a" />
      <circle cx="80" cy="30" r="3.5" fill="#171b4a" />
      <rect x="49" y="46" width="62" height="44" rx="10" fill="#ffffff" />
      <circle cx="65" cy="68" r="9" fill="#3341e5" />
      <path d="M81 62h22M81 74h14" stroke="#171b4a" strokeWidth="4" strokeLinecap="round" />
      <rect x="49" y="100" width="28" height="28" rx="8" fill="#3341e5" />
      <rect x="83" y="100" width="28" height="28" rx="8" fill="#e8523f" />
      <rect x="49" y="134" width="28" height="28" rx="8" fill="#ffffff" />
      <rect x="83" y="134" width="28" height="28" rx="8" fill="#171b4a" />
    </svg>
  );
}

export function CoffeeMachine({ className, label }: P) {
  return (
    <svg viewBox="0 0 200 220" className={className} {...a11y(label)}>
      <ellipse cx="100" cy="208" rx="70" ry="7" fill="#171b4a" opacity=".14" />
      <rect x="30" y="26" width="140" height="42" rx="12" fill="#3341e5" stroke="#171b4a" strokeWidth="4" />
      <rect x="44" y="68" width="112" height="124" rx="10" fill="#ffffff" stroke="#171b4a" strokeWidth="4" />
      <circle cx="62" cy="47" r="7" fill="#ffc21a" stroke="#171b4a" strokeWidth="3" />
      <circle cx="88" cy="47" r="7" fill="#e0e4ff" stroke="#171b4a" strokeWidth="3" />
      <rect x="64" y="84" width="72" height="14" rx="7" fill="#171b4a" />
      <path d="M96 98v22h8V98" fill="#171b4a" />
      <path d="M78 142h44v26a10 10 0 0 1-10 10H88a10 10 0 0 1-10-10Z" fill="#e0e4ff" stroke="#171b4a" strokeWidth="4" />
      <path d="M122 148h8a7 7 0 0 1 0 14h-8" fill="none" stroke="#171b4a" strokeWidth="4" />
      <path d="M90 130c-3-6 3-8 0-14M104 130c-3-6 3-8 0-14" fill="none" stroke="#9ba6ff" strokeWidth="3.5" strokeLinecap="round" />
      <rect x="40" y="190" width="120" height="12" rx="5" fill="#171b4a" />
    </svg>
  );
}

export const LOT_ILLUSTRATIONS = { washer: WashingMachine, phone: Smartphone, coffee: CoffeeMachine } as const;
export type LotKey = keyof typeof LOT_ILLUSTRATIONS;
