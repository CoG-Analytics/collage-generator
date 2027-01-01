"use client";

import { useState, type CSSProperties } from "react";
import { ZoomIn } from "lucide-react";
import { getFrame, getFrameOption } from "@/lib/frames";
import { composePrint } from "@/lib/layout";
import type { FramedPhoto, Rect } from "@/lib/types";
import { filledSlots } from "@/lib/photos";
import { withMask } from "@/lib/templates";
import { useCollageStore } from "@/store/useCollageStore";
import { Modal, Range } from "./Controls";
import { FrameLibrary, useFrameFavorites } from "./FrameLibrary";
import { Picture } from "./Print";
import { useCropGestures } from "./useCropGestures";

function FrameStage({ photo, rect, background, gestures }: {
  photo: FramedPhoto; rect: Rect; background: string; gestures: ReturnType<typeof useCropGestures>;
}) {
  return <div className="frame-stage" style={{ "--frame-ratio": rect.width / rect.height } as CSSProperties}>
    <div className="slot" style={{ backgroundColor: background }}
      role="group" tabIndex={0}
      aria-label={gestures ? "Position photo" : undefined} {...gestures}>
      <Picture photo={photo} rect={rect} />
    </div>
  </div>;
}

export function FramePicker({ index, close }: { index: number; close: () => void }) {
  const { project, page, setFrame } = useCollageStore();
  const sheet = project.prints[page];
  const frame = composePrint(sheet).frames[index];
  const photo = frame.photo!;
  const count = project.prints.reduce((sum, print) => sum + filledSlots(print).length, 0);
  const [current, setCurrent] = useState(getFrame(frame.mask));
  const [crop, setCrop] = useState(photo.crop);
  const preview = { ...photo, crop, ...withMask(frame,current?.id) };
  const gestures = useCropGestures(preview, frame.rect, patch => setCrop(value => ({ ...value, ...patch })));
  const [all, setAll] = useState(false);
  const { favorites, favoriteButton } = useFrameFavorites();
  const apply = () => {
    setFrame(index, current?.id, { all, crop });
    close();
  };

  return <Modal title="Change frame" className="frame-dialog" onClose={close}>
    <div className="frame-content">
      <div className="frame-preview">
        <FrameStage photo={preview} rect={frame.rect} background={sheet.background} gestures={gestures} />
        <div className="frame-caption">
          <strong aria-live="polite">{current?.name ?? "Rectangle"}</strong>
          {favoriteButton(current)}
          <ZoomIn aria-hidden="true" />
          <Range label="Frame zoom" min={1} max={5} step={0.01} value={crop.zoom}
            change={zoom => setCrop(value => ({ ...value, zoom }))} />
        </div>
      </div>
      <FrameLibrary initial={frame.mask} current={current} favorites={favorites} setCurrent={setCurrent} />
    </div>
    <div className="modal-footer">
      {count > 1 && (!current || getFrameOption(current.id)) && <label className="frame-all">
        <input type="checkbox" checked={all} onChange={event => setAll(event.target.checked)} />
        Apply to all {count} photos
      </label>}
      <button className="secondary" onClick={close}>Cancel</button>
      <button className="primary" onClick={apply}>Apply</button>
    </div>
  </Modal>;
}
