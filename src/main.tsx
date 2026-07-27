import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App, setRouteMetadata } from "~/app";
import "~/globals.css";

setRouteMetadata(window.location.pathname);

const root = document.getElementById("root");
if (!root) throw new Error("missing #root element");

createRoot(root).render(
	<StrictMode>
		<App />
	</StrictMode>,
);
