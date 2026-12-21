"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * A link that fetches the whole page as soon as the pointer, a finger or the keyboard focus reaches
 * it. By the time it is pressed the page is usually there, and a product's cake can travel straight
 * to it. The shop's own links are all of this kind.
 */
export function CardLink(props: ComponentProps<typeof Link>) {
  const [near, setNear] = useState(false);
  const arrive = () => setNear(true);
  return <Link {...props} prefetch={near ? true : null} onPointerEnter={arrive} onFocus={arrive} />;
}
