import type { ReactNode } from "react";
import Link from "next/link";
import "@getaster/elements/styles/lamplight.css";
import "@getaster/elements/styles/base.css";
import "@getaster/elements/styles/elements.css";
import "./style.css";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <nav aria-label="Views"><Link href="/">Issues</Link> <Link href="/about">About</Link></nav>
        {children}
      </body>
    </html>
  );
}
