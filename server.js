const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const publicDir = path.join(__dirname, "public");
const outputDir = path.join(__dirname, "output");

const mimeTypes = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "application/javascript",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

const sanitizeFilename = (name) => {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, "_").trim();
  if (!cleaned) {
    return null;
  }
  return cleaned.toLowerCase().endsWith(".md") ? cleaned : `${cleaned}.md`;
};

const makeDefaultFilename = () => {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `markdown-${stamp}.md`;
};

const server = http.createServer((req, res) => {
  const safeUrl = (req.url || "/").split("?")[0];
  if (req.method === "POST" && safeUrl === "/save") {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 5 * 1024 * 1024) {
        req.socket.destroy();
      }
    });
    req.on("end", () => {
      try {
        const payload = JSON.parse(body || "{}");
        const fileName =
          sanitizeFilename(payload.filename || "") || makeDefaultFilename();
        const content = String(payload.content || "");
        fs.mkdir(outputDir, { recursive: true }, (dirErr) => {
          if (dirErr) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: false, error: "mkdir_failed" }));
            return;
          }
          const filePath = path.join(outputDir, fileName);
          fs.writeFile(filePath, content, "utf8", (writeErr) => {
            if (writeErr) {
              res.writeHead(500, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ ok: false, error: "write_failed" }));
              return;
            }
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: true, file: fileName }));
          });
        });
      } catch (err) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "bad_request" }));
      }
    });
    return;
  }

  const requestedPath = safeUrl === "/" ? "/index.html" : safeUrl;
  const filePath = path.join(publicDir, decodeURIComponent(requestedPath));

  if (!filePath.startsWith(publicDir)) {
    res.writeHead(403, { "Content-Type": "text/plain" });
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = mimeTypes[ext] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": contentType });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
