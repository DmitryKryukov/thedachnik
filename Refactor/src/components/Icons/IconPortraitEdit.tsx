import type { SVGProps } from 'react';

// Источник — Figma, «Icon Edit Button» (узел 540-15348, замена портрета).
export function IconPortraitEdit(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <circle cx="10" cy="10" r="10" fill="currentColor" />
      <path
        d="M11.4375 5.58979C12.1494 4.8779 13.3036 4.8779 14.0155 5.58979L14.4099 5.98425C15.1218 6.69615 15.1218 7.85035 14.4099 8.56225L13.5393 9.43286L10.5669 6.46041L11.4375 5.58979Z"
        fill="var(--assignee-action-ink, #000000)"
      />
      <path
        d="M12.8028 10.1694L9.29068 13.6815C9.07162 13.9006 8.80035 14.0602 8.50248 14.1453L5.78681 14.9212C5.35463 15.0447 4.95506 14.6451 5.07854 14.2129L5.85445 11.4973C5.93956 11.1994 6.09917 10.9281 6.31823 10.7091L9.83032 7.19697L12.8028 10.1694Z"
        fill="var(--assignee-action-ink, #000000)"
      />
    </svg>
  );
}
