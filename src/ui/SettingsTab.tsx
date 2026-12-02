import React from "react";
import { LANGUAGE_SETTINGS } from "../core/i18n";
import type { SettingsStore } from "../core/settings-store";
import { WEEK_STARTS, type Settings } from "../settings";
import type { Strings } from "../strings";
import { ErrorBoundary } from "./error-boundary";
import { SettingsPanel } from "./settings-panel";

export function SettingsTab({ store, t }: { store: SettingsStore<Settings>; t: () => Strings }) {
  return (
    <ErrorBoundary name="Weekly Review settings">
      <SettingsPanel
        store={store}
        prefix="wrv"
        intro={t().settingsIntro}
        fields={() => {
          const s = t();
          return [
            { kind: "select", name: "weekStart", label: s.weekStart, options: WEEK_STARTS.map((v) => ({ value: v, label: s[v] })) },
            { kind: "text", name: "titlePrefix", label: s.titlePrefix },
            { kind: "textarea", name: "prompts", label: s.prompts, rows: 4 },
            { kind: "text", name: "highlightTag", label: s.highlightTag },
            { kind: "text", name: "redactTags", label: s.redactTags },
            { kind: "select", name: "language", label: s.language, options: LANGUAGE_SETTINGS.map((v) => ({ value: v, label: v === "auto" ? s.langAuto : v === "en" ? "English" : "简体中文" })) },
          ];
        }}
      />
    </ErrorBoundary>
  );
}
