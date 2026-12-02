// Lumen's mark: a white L with two sparks of light on AUI green (2026-12-02, direction "Spark").
// One drawing for the top bar, the sign-in page and Ask Lumen; the favicon and app icons are made
// from the same shapes (src/app/icon.svg). Brand colours are fixed here on purpose: the mark must
// look the same on any surface.
export default function LogoMark({ size = 30, className = "" }: { size?: number; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 512 512" width={size} height={size} className={`shrink-0 ${className}`}>
      <rect width="512" height="512" rx="116" fill="#1a4524" />
      <path d="M178 122h52v178h122v52H178z" fill="#fff" stroke="#fff" strokeWidth="20" strokeLinejoin="round" />
      <path d="M350 104c4 36 6 38 42 46-36 8-38 10-42 46-4-36-6-38-42-46 36-8 38-10 42-46z" fill="#f5b335" />
      <path d="M398 218c2 14 3 15 17 18-14 3-15 4-17 18-2-14-3-15-17-18 14-3 15-4 17-18z" fill="#f5b335" />
    </svg>
  );
}
