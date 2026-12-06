import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// No package stylesheet: this page draws everything itself.
import "./fully-headless.css";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
    <StrictMode>
        <App />
    </StrictMode>,
);
