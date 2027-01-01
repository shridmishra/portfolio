import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT_DIR = path.join(ROOT, "public", "og", "ui");
const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const COMPONENT_IDS = [
  "slide-into-2027",
  "thank-you-1000",
  "toy-flip-phone",
  "media-player",
  "color-palette-showcase",
  "stamp-collection",
  "itinerary-carousel",
  "liquid-drain-button",
  "firework-celebrate",
  "time-input",
];

const SETTLE_MS = {
  "slide-into-2027": 3500,
  "thank-you-1000": 2400,
  "toy-flip-phone": 1400,
  "liquid-drain-button": 2400,
  "firework-celebrate": 2600,
  "time-input": 2600,
  "wooden-matrix-clock": 2600,
  "color-palette-showcase": 2600,
  "media-player": 2200,
  "stamp-collection": 1400,
  default: 1200,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Retry until ready
    }
    await sleep(300);
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.ws.close();
  }
}

async function launchChrome() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "og-chrome-"));
  const proc = spawn(
    CHROME_PATH,
    [
      "--headless=new",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-gpu-sandbox",
      "--enable-webgl",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--ignore-gpu-blocklist",
      "--hide-scrollbars",
      "--mute-audio",
      "--remote-debugging-port=0",
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] }
  );

  const port = await new Promise((resolve, reject) => {
    let stderr = "";
    const onData = (chunk) => {
      const text = chunk.toString();
      stderr += text;
      const match = text.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
      if (match) {
        proc.stderr.off("data", onData);
        resolve(Number(match[1]));
      }
    };
    proc.stderr.on("data", onData);
    proc.once("exit", (code) => {
      reject(new Error(`Chrome exited early (${code}): ${stderr}`));
    });
  });

  return { proc, port, userDataDir };
}

async function main() {
  const requested = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const targets = requested.length > 0 ? requested : COMPONENT_IDS;
  const externalUrl = process.env.OG_BASE_URL;
  const port = Number(process.env.OG_PORT || 3147);
  const baseUrl = externalUrl || `http://127.0.0.1:${port}`;

  fs.mkdirSync(OUT_DIR, { recursive: true });

  let serverProc = null;
  if (!externalUrl) {
    serverProc = spawn(
      "npx",
      ["next", "start", "-p", String(port), "-H", "127.0.0.1"],
      { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] }
    );
    serverProc.stderr.on("data", () => {});
    serverProc.stdout.on("data", () => {});
    await waitForServer(`${baseUrl}/ui/og/${targets[0]}`);
  }

  let chrome;
  try {
    chrome = await launchChrome();
    const versionRes = await fetch(`http://127.0.0.1:${chrome.port}/json/new?about:blank`, {
      method: "PUT",
    });
    const tab = await versionRes.json();
    const cdp = new CDPClient(tab.webSocketDebuggerUrl);

    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 1200,
      height: 630,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: "light" }],
    });

    for (const id of targets) {
      const url = `${baseUrl}/ui/og/${id}`;
      console.log(`Rendering ${id}...`);
      await cdp.send("Page.navigate", { url });

      const waitExpr = `
        (async () => {
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          for (let i = 0; i < 80; i++) {
            const el = document.getElementById('og-canvas');
            if (el && el.getAttribute('data-og-ready') === 'true') break;
            await sleep(100);
          }

          document.documentElement.classList.remove('dark');
          document.documentElement.style.colorScheme = 'light';
          document.body.style.margin = '0';
          document.body.style.background = '#ffffff';
          document.querySelectorAll('nextjs-portal').forEach((n) => n.remove());

          await document.fonts.ready;

          const imgs = Array.from(document.querySelectorAll('img'));
          await Promise.all(
            imgs.map((img) =>
              img.complete
                ? Promise.resolve()
                : new Promise((res) => {
                    img.addEventListener('load', res, { once: true });
                    img.addEventListener('error', res, { once: true });
                  })
            )
          );

          const videos = Array.from(document.querySelectorAll('video'));
          await Promise.all(
            videos.map(async (v) => {
              if (v.readyState < 2) {
                await new Promise((res) => {
                  const done = () => res();
                  v.addEventListener('loadeddata', done, { once: true });
                  v.addEventListener('error', done, { once: true });
                  setTimeout(done, 4000);
                });
              }
              try {
                v.pause();
                v.currentTime = Math.min(1.5, Math.max(0.2, (v.duration || 2) * 0.25));
                await new Promise((res) => {
                  v.addEventListener('seeked', res, { once: true });
                  setTimeout(res, 1500);
                });
              } catch {}
            })
          );

          const iframes = Array.from(document.querySelectorAll('iframe'));
          await Promise.all(
            iframes.map(
              (f) =>
                new Promise((res) => {
                  const check = () => {
                    try {
                      if (f.contentDocument && f.contentDocument.querySelectorAll('.card').length > 0) {
                        res();
                        return true;
                      }
                    } catch {}
                    return false;
                  };
                  if (check()) return;
                  let count = 0;
                  const t = setInterval(() => {
                    count++;
                    if (check() || count > 40) {
                      clearInterval(t);
                      res();
                    }
                  }, 150);
                })
            )
          );

          return true;
        })()
      `;

      await cdp.send("Runtime.evaluate", {
        expression: waitExpr,
        awaitPromise: true,
        returnByValue: true,
      });

      // Reset pointer away from interactive components first
      await cdp.send("Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x: 10,
        y: 10,
      });

      // Fine-tune live composition for specific interactive previews
      if (id === "color-palette-showcase") {
        await cdp.send("Runtime.evaluate", {
          expression: `
            (() => {
              const f = document.querySelector('iframe');
              const doc = f && f.contentDocument;
              if (!doc) return;
              doc.body.style.alignItems = 'center';
              const c = doc.querySelector('.container');
              if (c) {
                c.style.marginTop = '-195px';
                c.style.marginLeft = '18px';
              }
            })()
          `,
          returnByValue: true,
        });
      }

      if (id === "stamp-collection") {
        // Move cursor over the stamp folder so it peeks open naturally
        await sleep(300);
        await cdp.send("Input.dispatchMouseEvent", {
          type: "mouseMoved",
          x: 820,
          y: 315,
        });
      }

      await sleep(SETTLE_MS[id] ?? SETTLE_MS.default);

      await cdp.send("Runtime.evaluate", {
        expression: `
          document.querySelectorAll('nextjs-portal').forEach((n) => n.remove());
          document.documentElement.classList.remove('dark');
        `,
        returnByValue: true,
      });

      const shot = await cdp.send("Page.captureScreenshot", {
        format: "png",
        clip: { x: 0, y: 0, width: 1200, height: 630, scale: 1 },
      });

      const outPath = path.join(OUT_DIR, `${id}.png`);
      const buf = Buffer.from(shot.data, "base64");
      fs.writeFileSync(outPath, buf);
      console.log(`  saved ${path.relative(ROOT, outPath)} (${Math.round(buf.length / 1024)} KB)`);
    }

    cdp.close();
  } finally {
    if (chrome) {
      await new Promise((resolve) => {
        chrome.proc.once("exit", resolve);
        chrome.proc.kill("SIGTERM");
        setTimeout(() => {
          try { chrome.proc.kill("SIGKILL"); } catch {}
          resolve();
        }, 1500);
      });
      try {
        fs.rmSync(chrome.userDataDir, {
          recursive: true,
          force: true,
          maxRetries: 5,
          retryDelay: 150,
        });
      } catch {
        // Best-effort temp cleanup
      }
    }
    if (serverProc) {
      serverProc.kill("SIGTERM");
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
