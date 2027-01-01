"use client";

import { createContext, type RefObject } from "react";

// WebKit can hide custom drag types over a drop target. Keep the source local
// to this editor so a drop never has to infer a photo from a URL or filename.
export const PhotoDrag = createContext<RefObject<string | null> | null>(null);
