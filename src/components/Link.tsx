import type { AnchorHTMLAttributes } from "react";

/**
 * A plain link. next/link fetches every visible link ahead of time (up to 46
 * extra requests on /katalog) and loads pages in a form that cannot be reused
 * between visitors. Free hosting has neither requests nor CPU to spare.
 */
export default function Link(props: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return <a {...props} />;
}
