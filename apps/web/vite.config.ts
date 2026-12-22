import { defineConfig } from "vite";
export default defineConfig({
  publicDir: false,
  server: {
    proxy: Object.fromEntries(
      ["session", "login", "logout", "play", "health"].map((k) => [
        "/" + k,
        { target: "http://127.0.0.1:4173", ws: k === "play" },
      ]),
    ),
  },
});
