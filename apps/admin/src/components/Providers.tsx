"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import type { Locale } from "@velours/shared";
import { ApiError } from "@/lib/api";
import { LocaleProvider } from "@/lib/locale";
import { Shell } from "./Shell";
import { Toasts } from "./ui";

export function Providers({ locale, children }: { locale: Locale; children: ReactNode }) {
  const [qc] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            refetchOnWindowFocus: true,
            retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2,
          },
        },
      }),
  );
  return (
    <LocaleProvider value={locale}>
      <QueryClientProvider client={qc}>
        <Shell>{children}</Shell>
        <Toasts />
      </QueryClientProvider>
    </LocaleProvider>
  );
}
