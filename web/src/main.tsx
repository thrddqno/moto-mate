import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import { Toaster } from "sonner";
import App from "./App";
import { isApp } from "./api";
import "./theme.css";
// Phone records are local, so being offline must not pause reads or saves.
const networkMode = isApp ? "always" : "online";
const client = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30000, networkMode },
    mutations: { retry: false, networkMode },
  },
});
if (isApp)
  void import("./local/app").then(({ startPhoneApp }) => startPhoneApp(client));
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <App />
        <Toaster
          position="top-right"
          mobileOffset={{ top: "calc(16px + var(--safe-top))" }}
          style={
            {
              "--normal-bg": "var(--popover)",
              "--normal-text": "var(--popover-foreground)",
              "--normal-border": "var(--border)",
              "--border-radius": "var(--radius)",
              fontFamily: "var(--font-sans)",
            } as React.CSSProperties
          }
        />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
