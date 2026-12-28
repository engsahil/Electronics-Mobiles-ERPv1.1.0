import React from 'react';

export type BrandVariant = 'primary' | 'dark' | 'light' | 'monochrome' | 'watermark';

const COLORS: Record<BrandVariant, { bracket: string; diamond: string }> = {
  primary: { bracket: '#242321', diamond: '#94734D' },
  dark: { bracket: '#242321', diamond: '#242321' },
  light: { bracket: '#F3F0E9', diamond: '#C6B294' },
  monochrome: { bracket: '#242321', diamond: '#242321' },
  watermark: { bracket: '#94734D', diamond: '#94734D' },
};

/**
 * Servixa brand symbol: four focus brackets around a hollow diamond.
 * Purely graphical — no letters, initials, text or tagline.
 * Geometry matches public/branding/*.svg (single source of truth).
 */
export function BrandMark({ variant = 'primary', size = 40, className, title }: {
  variant?: BrandVariant; size?: number; className?: string; title?: string;
}) {
  const c = COLORS[variant];
  return (
    <svg
      width={size} height={size} viewBox="0 0 64 64" fill="none" className={className}
      role="img" aria-label={title || 'Servixa'} aria-hidden={title ? undefined : true}
      style={{ display: 'block', flex: 'none' }}
    >
      <g stroke={c.bracket} strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 26V15h11" />
        <path d="M38 15h11v11" />
        <path d="M49 38v11H38" />
        <path d="M26 49H15V38" />
      </g>
      <path fill={c.diamond} fillRule="evenodd" d="M32 19L45 32 32 45 19 32Z M32 26.5 37.5 32 32 37.5 26.5 32Z" />
    </svg>
  );
}
