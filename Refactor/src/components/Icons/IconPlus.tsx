import type { SVGProps } from 'react';

export function IconPlus(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <g opacity="0.38" filter="url(#filter0_f_8_9)">
        <path
          d="M16 4L19.3941 12.6059L28 16L19.3941 19.3941L16 28L12.6059 19.3941L4 16L12.6059 12.6059L16 4Z"
          style={{ fill: 'var(--accent-primary)' }}
        />
      </g>
      <path
        d="M15 17V26H17V17H26V15H17V6H15V15H6V17H15Z"
        style={{ fill: 'var(--accent-primary)' }}
      />
      <defs>
        <filter
          id="filter0_f_8_9"
          x="0"
          y="0"
          width="32"
          height="32"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feFlood floodOpacity="0" result="BackgroundImageFix" />
          <feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape" />
          <feGaussianBlur stdDeviation="2" result="effect1_foregroundBlur_8_9" />
        </filter>
      </defs>
    </svg>
  );
}