import { Dialog } from "@blueprintjs/core";
import React from "react";
import { mountReact } from "../core/dom";
import type { Lifecycle } from "../core/lifecycle";
import type { ReviewController } from "../controller";
import { ErrorBoundary } from "./error-boundary";
import { ReviewView } from "./ReviewView";

export const COMPONENT_ID = "weekly-review";
let registration = 0;

/** Registers the dashboard as a main-window view (dialog on older Roam). Returns open(). */
export function mountView(controller: ReviewController, lifecycle: Lifecycle): () => void {
  const mainWindow = window.roamAlphaAPI?.ui.mainWindow;
  if (mainWindow?.registerComponent && mainWindow.openComponent) {
    const close = () => {
      if (mainWindow.closeComponent) mainWindow.closeComponent();
      else void mainWindow.openPage({ page: { title: window.roamAlphaAPI!.util.dateToPageTitle(new Date()) } });
    };
    const View = () => (
      <ErrorBoundary name="Weekly Review">
        <ReviewView controller={controller} close={close} />
      </ErrorBoundary>
    );
    mainWindow.registerComponent(COMPONENT_ID, View);
    const mine = ++registration;
    lifecycle.track("main-window component", () => {
      void Promise.resolve(mainWindow.getOpenView?.())
        .then((view) => {
          if (registration === mine && view?.type === "custom" && view.id === COMPONENT_ID) close();
        })
        .catch(() => undefined)
        .finally(() => {
          if (registration === mine) mainWindow.unregisterComponent?.(COMPONENT_ID);
        });
    });
    return () => void mainWindow.openComponent!(COMPONENT_ID);
  }
  let setOpen: (value: boolean) => void = () => undefined;
  const Host = () => {
    const [isOpen, set] = React.useState(false);
    setOpen = set;
    return (
      <Dialog isOpen={isOpen} onClose={() => set(false)} className="wrv-dialog">
        {isOpen && <ReviewView controller={controller} close={() => set(false)} />}
      </Dialog>
    );
  };
  mountReact(lifecycle, "dialog", document.body.appendChild(document.createElement("div")), <Host />, "data-wrv-root");
  return () => setOpen(true);
}
