import React from "react";
import { createRoot } from "react-dom/client";
import RemotePanel from "./RemotePanel.jsx";

const backendPort = process.env.MF_BACKEND_PORT;
const backendOrigin = `http://localhost:${backendPort}`;

createRoot(document.getElementById("root")).render(<RemotePanel backendOrigin={backendOrigin} />);
