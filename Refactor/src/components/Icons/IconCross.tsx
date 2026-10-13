import type { SVGProps } from 'react';

export function IconCross(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <path
        d="M8.58576 10L2.2218 16.364L3.63602 17.7782L9.99998 11.4142L16.3639 17.7782L17.7782 16.364L11.4142 10L17.7782 3.63605L16.3639 2.22183L9.99998 8.58579L3.63602 2.22183L2.2218 3.63605L8.58576 10Z"
        style={{ fill: 'var(--foreground-muted)' }}
      />
    </svg>
  );
}