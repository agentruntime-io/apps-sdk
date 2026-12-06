import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@agentruntime-labs/apps-react/styles.css";
import "./headless.css";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
    <StrictMode>
        <App />
    </StrictMode>,
);
