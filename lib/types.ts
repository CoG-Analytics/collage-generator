export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FrameStyle {
  /** A missing mask is a rectangular frame. */
  mask?: string;
  /** The user has explicitly sized this mask along its two axes. */
  stretched?: boolean;
  /** Rotation within the assigned area. A quarter turn fits inside it. */
  frameRotation?: number;
  /** Orientation already reflected in an explicitly moved or resized frame's dimensions. */
  maskRotation?: number;
}

/** Normalized position, size and mask in a photo-free layout. */
export interface FrameSpec extends Rect, FrameStyle {
  /** Stacking order is independent of photo and Autofill order. */
  layer?: number;
}

/** An actual frame on the print, measured in output pixels. Its placement
 * is independent of other frames even when they use the same original. */
export interface Frame extends FrameStyle {
  rect: Rect;
  layer: number;
  photo: PhotoPlacement | null;
}

export interface Layout {
  id: string;
  name: string;
  slots: FrameSpec[];
}

/** A reusable arrangement on the same normalized grid as the presets. Never includes photos. */
export interface FrameTemplate extends Layout {
  width: number;
  height: number;
  gap: number;
  border: number;
}

export interface Crop {
  fit: "cover" | "contain";
  zoom: number;
  // Fractions of the available travel, independent of display resolution.
  x: number;
  y: number;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
}

export interface LibraryPhoto {
  id: string;
  name: string;
  width: number;
  height: number;
  original: Blob | string;
  preview: Blob | string;
  thumbnail: Blob | string;
}

/** A use of a library original. Moving or copying it cannot change a frame. */
export interface PhotoPlacement {
  id: string;
  source: LibraryPhoto;
  crop: Crop;
}

/** Ephemeral render input. Stored placements and frame masks stay separate. */
export type FramedPhoto = PhotoPlacement & FrameStyle;

export interface Settings {
  layout: string;
  /** The print owns a snapshot even if a saved template is subsequently removed. */
  custom?: FrameTemplate;
  photoSize?: [number, number];
  width: number;
  height: number;
  // Hundredths of an inch.
  gap: number;
  border: number;
  background: string;
}

export interface PrintSheet extends Settings {
  id: string;
  /** Only the untouched blank supplied by a brand-new project. */
  starter?: true;
  /** Per-print mask edits, independent of the library and its placements. */
  frameStyles?: Record<number, FrameStyle>;
  /** The layout shows the first N slots. Later entries belong to this print
   * and reappear with their original edits when it has room again. */
  photos: (PhotoPlacement | null)[];
}

export interface Project {
  id: string;
  title: string;
  sample: boolean;
  /** Original images in import order. An image can have zero or more placements. */
  sources: LibraryPhoto[];
  prints: PrintSheet[];
}

export interface ProjectSummary {
  id: string;
  title: string;
  count: number;
  cover?: Blob | string;
  modified: number;
}
