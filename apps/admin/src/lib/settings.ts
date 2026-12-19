"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { LocalizedText, SettingKey, SettingValue } from "@velours/shared";
import { toast, useErrorText } from "@/components/ui";
import { api } from "./api";

export interface SettingsResponse {
  settings: { [K in SettingKey]?: SettingValue<K> };
  services: { payments: { key: string; label: LocalizedText }[]; email: boolean; sms: boolean; storage: string; jobs: string };
}

export function useSettings() {
  return useQuery({ queryKey: ["settings"], queryFn: () => api<SettingsResponse>("/admin/settings") });
}

export function useSaveSetting<K extends SettingKey>(key: K, done: string) {
  const qc = useQueryClient();
  const err = useErrorText();
  return useMutation({
    mutationFn: (value: SettingValue<K>) => api(`/admin/settings/${key}`, { method: "PUT", body: { value } }),
    onSuccess: () => {
      toast(done);
      void qc.invalidateQueries({ queryKey: ["settings"] });
      void qc.invalidateQueries({ queryKey: ["calendar"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e) => toast(err(e), true),
  });
}
