import { designFrom, templateFrom } from "../lib/design";
import { currentPrint, useCollageStore } from "../store/useCollageStore";

// Only the layout editor owns frame rotation. Setting a crop is a separate edit.
export function turnLayoutFrame(index: number) {
  const state = useCollageStore.getState();
  const sheet = currentPrint(state);
  const design = designFrom(sheet);
  const slot = design.slots[index];
  slot.frameRotation = ((slot.frameRotation ?? 0) + 90) % 360;
  state.applyTemplate(templateFrom(sheet, design), design);
}
