import { ViewTransition, type ReactNode } from "react";

/** Moving between pages: the old page dims, the new one rises in, and a pressed cake travels across. */
export default function Template({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter="page" exit="page" default="none">
      {children}
    </ViewTransition>
  );
}
