import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// The package stylesheet first, your overrides after it: equal-specificity rules then go to yours.
import "@agentruntime-labs/apps-react/styles.css";
import "./tailwind.css";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
    <StrictMode>
        <App />
    </StrictMode>,
);
