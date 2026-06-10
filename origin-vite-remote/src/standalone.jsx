import React from "react";
import { createRoot } from "react-dom/client";
import RemotePanel from "./RemotePanel.jsx";

createRoot(document.getElementById("root")).render(<RemotePanel backendUrl="http://localhost:8541" />);
