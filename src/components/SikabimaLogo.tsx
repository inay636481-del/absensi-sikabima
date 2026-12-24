import { useId } from 'react';

interface SikabimaLogoProps {
  size?: number;
  showText?: boolean;
  className?: string;
}

const LOGO_SRC = '/assets/aistudio/images__1__267346e5.jpg';

// Exact shield silhouette of the attached 512×512 logo (inset ~3px so zero white corners show on dark surfaces)
const SHIELD_CLIP_PATH =
  'M 254 4 L 274 12 L 314 36 L 346 68 L 376 100 L 400 132 L 420 164 L 440 196 L 452 228 L 464 260 L 476 292 L 480 324 L 488 356 L 492 388 L 492 420 L 492 452 L 488 475 L 464 489 L 418 501 L 254 509 L 90 501 L 44 489 L 20 475 L 16 452 L 16 420 L 16 388 L 20 356 L 28 324 L 32 292 L 44 260 L 56 228 L 68 196 L 88 164 L 108 132 L 132 100 L 162 68 L 194 36 L 234 12 Z';

export function SikabimaLogo({ size = 56, showText = true, className = '' }: SikabimaLogoProps) {
  const clipId = `sikabima-shield-${useId().replace(/:/g, '')}`;

  return (
    <div className={`inline-flex flex-col items-center select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 512 512"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Logo SIKABIMA"
        className="shrink-0 drop-shadow-[0_4px_12px_rgba(212,175,55,0.22)]"
      >
        <defs>
          <clipPath id={clipId}>
            <path d={SHIELD_CLIP_PATH} />
          </clipPath>
        </defs>
        <image
          href={LOGO_SRC}
          x="0"
          y="0"
          width="512"
          height="512"
          preserveAspectRatio="xMidYMid meet"
          clipPath={`url(#${clipId})`}
        />
      </svg>
      {showText && (
        <span className="mt-1 font-display text-[11px] font-bold tracking-[0.22em] gold-text-gradient whitespace-nowrap">
          SIKABIMA
        </span>
      )}
    </div>
  );
}
