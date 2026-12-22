import { readFileSync, writeFileSync } from "node:fs";
import { offlineVerifier } from "../apps/server/admin.ts";
const root = "apps/web/dist/";
const read = (p) => readFileSync(root + p, "utf8");
let html = read("index.html");
html = html.replace(
  /<script [^>]+src="\/([^"]+)"><\/script>/,
  (_, path) =>
    '<script type="module">' +
    read(path).replaceAll("</script>", "<\\/script>") +
    "</script>",
);
html = html.replace(
  /<link rel="stylesheet" [^>]+href="\/([^"]+)">/,
  (_, path) => "<style>" + read(path) + "</style>",
);
html = html.replace(
  "</head>",
  '<meta name="arena-static" content="1"></head>',
);
if (
  !html.includes("<style>") ||
  !html.includes('<script type="module">') ||
  !html.includes('name="arena-static"') ||
  html.includes("/assets/")
)
  throw Error("打包失败");
// Never embed a host's verifier in the public download.
writeFileSync("play.html", html);
if (offlineVerifier) {
  if (!/^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(offlineVerifier))
    throw Error("admin.local 中的单机校验数据格式错误");
  html = html.replace(
    "</head>",
    '<meta name="offline-verify" content="' + offlineVerifier + '"></head>',
  );
}
writeFileSync("折返火线-单机版.html", html);
