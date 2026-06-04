import { mountVanillaIsland } from "./VanillaIsland.js";

const backendPort = process.env.MF_BACKEND_PORT;
const root = document.getElementById("root");

mountVanillaIsland(root, { backendOrigin: `http://localhost:${backendPort}` });
