import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App, setRouteMetadata } from "~/app";
import "~/globals.css";

// navigation is full-page loads only (plain <a href>), so setting route
// metadata once at boot is sound; revisit if client-side routing is added
setRouteMetadata(window.location.pathname);

const root = document.getElementById("root");
if (!root) throw new Error("missing #root element");

createRoot(root).render(
	<StrictMode>
		<App />
	</StrictMode>,
);
