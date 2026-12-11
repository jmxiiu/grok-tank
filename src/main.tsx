import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AimApp } from "./components/aim-app";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AimApp />
  </StrictMode>,
);
