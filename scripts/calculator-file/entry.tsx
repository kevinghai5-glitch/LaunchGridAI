// Entry point of public/calculator-file.html — see scripts/build-calculator-file.ts.
import React from "react";
import { createRoot } from "react-dom/client";
import CalculatorPage from "../../src/app/(present)/library/[id]/calculator/page";

createRoot(document.getElementById("root")!).render(<CalculatorPage />);
