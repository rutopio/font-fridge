import { StartClient } from "@tanstack/react-start/client";
import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { preloadPanel } from "./routes/$tab.$fontId/-components/lazy-panels";

// Hydration skips the route loader. Hydrating before the open tab's chunk
// arrives would suspend and blank the server-rendered panel, so wait for it.
preloadPanel(window.location.pathname.split("/")[1])
  .catch(() => {})
  .then(() => {
    startTransition(() => {
      hydrateRoot(
        document,
        <StrictMode>
          <StartClient />
        </StrictMode>
      );
    });
  });
