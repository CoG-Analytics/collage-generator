"use client";

import { useId, type ReactNode } from "react";
import { ImagePlus } from "lucide-react";
import { framePath } from "@/lib/frames";
import { maskGeometry, slotStyle } from "@/lib/layout";
import type { FrameStyle, Rect } from "@/lib/types";

export function Masked({ box, rect, children }: {
  box: ReturnType<typeof maskGeometry>; rect: Rect; children: ReactNode;
}) {
  const clip = useId();
  const { frame, bounds, angle, maskRatio } = box;
  if (!frame && angle % 180 === 0) return children;
  return <>
    {frame && <svg aria-hidden="true" className="clip-defs" width="0" height="0">
      <defs>
        <clipPath id={clip} clipPathUnits="objectBoundingBox">
          <path d={framePath(frame, maskRatio)} transform={"scale(.01) rotate(" + angle + " 50 50)"} clipRule="evenodd" />
        </clipPath>
      </defs>
    </svg>}
    <span className="photo-mask" style={{
      ...slotStyle(bounds, rect.width, rect.height), clipPath: frame ? "url(#" + clip + ")" : undefined
    }}>{children}</span>
  </>;
}

export function EmptyFrame({ frame, small, editing }: {
  frame: FrameStyle & { rect: Rect }; small?: boolean; editing?: boolean;
}) {
  return <Masked box={maskGeometry(frame, frame.rect)} rect={frame.rect}>
    <span className="placeholder">{!small && !editing && <ImagePlus />}</span>
  </Masked>;
}
