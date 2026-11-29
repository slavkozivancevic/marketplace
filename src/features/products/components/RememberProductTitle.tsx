"use client";

import { useEffect } from "react";
import { rememberProductTitle } from "@/features/products/productDetailsHint";

/**
 * Records the product's title for the skeletons of the pages this one links
 * to (see `productTitleHint`). Renders nothing. In an effect, never during
 * render: a render also runs on the server, whose module map would then carry
 * one visitor's titles into another's request and into a hydration mismatch.
 */
export function RememberProductTitle({ id, title }: { id: string; title: string }) {
  useEffect(() => rememberProductTitle(id, title), [id, title]);
  return null;
}
