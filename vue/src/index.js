import { mountVueIsland } from "./VueIsland.js";

const target = document.getElementById("root");
mountVueIsland(target, { backendOrigin: `http://localhost:${process.env.MF_BACKEND_PORT}` });
