import type { ReactNode } from "react";

export interface IconProps {
  size?: number;
  title?: string;
  className?: string;
}

function Svg({
  size = 16,
  title,
  className,
  children,
}: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="square"
      strokeLinejoin="miter"
      className={className}
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  );
}

export const Grid = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="3" width="7" height="7" />
    <rect x="14" y="3" width="7" height="7" />
    <rect x="3" y="14" width="7" height="7" />
    <rect x="14" y="14" width="7" height="7" />
  </Svg>
);

export const Layers = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3l9 5-9 5-9-5 9-5z" />
    <path d="M3 13l9 5 9-5" />
    <path d="M3 18l9 5 9-5" />
  </Svg>
);

export const Wallet = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 7h15a3 3 0 013 3v7a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
    <path d="M3 7V5a2 2 0 012-2h11" />
    <path d="M17 13h2" />
  </Svg>
);

export const Sliders = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 6h16M4 12h16M4 18h16" />
    <rect x="7" y="4" width="2" height="4" fill="currentColor" stroke="none" />
    <rect x="15" y="10" width="2" height="4" fill="currentColor" stroke="none" />
    <rect x="9" y="16" width="2" height="4" fill="currentColor" stroke="none" />
  </Svg>
);

export const ArrowLeftRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7 4L3 8l4 4" />
    <path d="M3 8h14" />
    <path d="M17 20l4-4-4-4" />
    <path d="M21 16H7" />
  </Svg>
);

export const RefreshCw = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 11a8 8 0 10-2.3 5.7" />
    <path d="M20 4v7h-7" />
  </Svg>
);

export const Pause = (p: IconProps) => (
  <Svg {...p}>
    <rect x="7" y="5" width="3" height="14" fill="currentColor" stroke="none" />
    <rect x="14" y="5" width="3" height="14" fill="currentColor" stroke="none" />
  </Svg>
);

export const Play = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7 4l13 8-13 8V4z" fill="currentColor" stroke="none" />
  </Svg>
);

export const X = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 5l14 14M19 5L5 19" />
  </Svg>
);

export const MoreHorizontal = (p: IconProps) => (
  <Svg {...p}>
    <rect x="4" y="10" width="3" height="3" fill="currentColor" stroke="none" />
    <rect x="10.5" y="10" width="3" height="3" fill="currentColor" stroke="none" />
    <rect x="17" y="10" width="3" height="3" fill="currentColor" stroke="none" />
  </Svg>
);

export const Copy = (p: IconProps) => (
  <Svg {...p}>
    <rect x="9" y="9" width="11" height="11" />
    <path d="M5 15V5a2 2 0 012-2h8" />
  </Svg>
);

export const Plus = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);

export const Lock = (p: IconProps) => (
  <Svg {...p}>
    <rect x="5" y="11" width="14" height="9" />
    <path d="M8 11V8a4 4 0 018 0v3" />
  </Svg>
);

export const AlertTriangle = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3l9 17H3l9-17z" />
    <path d="M12 10v4" />
    <rect x="11.25" y="16.5" width="1.5" height="1.5" fill="currentColor" stroke="none" />
  </Svg>
);

export const Power = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3v9" />
    <path d="M6.5 6.5a8 8 0 1011 0" />
  </Svg>
);

export const Stop = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 2h8l6 6v8l-6 6H8l-6-6V8z" />
    <path d="M9 9l6 6M15 9l-6 6" />
  </Svg>
);

export const TrendingUp = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 17l6-6 4 4 8-8" />
    <path d="M21 7h-5M21 7v5" />
  </Svg>
);

export const ChevronDown = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 9l6 6 6-6" />
  </Svg>
);

export const ChevronRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 6l6 6-6 6" />
  </Svg>
);

export const Check = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 12l5 5L20 6" />
  </Svg>
);

export const Info = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5" />
    <rect x="11.25" y="7.5" width="1.5" height="1.5" fill="currentColor" stroke="none" />
  </Svg>
);

export const ExternalLink = (p: IconProps) => (
  <Svg {...p}>
    <path d="M14 4h6v6" />
    <path d="M20 4l-8 8" />
    <path d="M18 14v4a2 2 0 01-2 2H6a2 2 0 01-2-2V8a2 2 0 012-2h4" />
  </Svg>
);

export const Star = (p: IconProps) => (
  <Svg {...p}>
    <path
      d="M12 3.5l2.65 5.37 5.93.86-4.29 4.18 1.01 5.9L12 17.03l-5.3 2.78 1.01-5.9-4.29-4.18 5.93-.86L12 3.5z"
      fill="currentColor"
      stroke="none"
    />
  </Svg>
);

/* Status marks: shape conveys state, never color. */
export const SquareFilled = (p: IconProps) => (
  <Svg {...p}>
    <rect x="5" y="5" width="14" height="14" fill="currentColor" stroke="none" />
  </Svg>
);

export const SquareOutline = (p: IconProps) => (
  <Svg {...p}>
    <rect x="5" y="5" width="14" height="14" />
  </Svg>
);

export const CircleOutline = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="7" />
  </Svg>
);

export function StatusMark({ status, size = 9 }: { status: string; size?: number }) {
  if (status === "active") return <SquareFilled size={size} />;
  if (status === "paused") return <SquareOutline size={size} />;
  return <CircleOutline size={size} />;
}
