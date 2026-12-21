// Builds docs/clearance-guide.pdf from docs/guide/index.html, drawing every Mermaid diagram first.
//
//   node docs/guide/build.mjs            # the PDF
//   node docs/guide/build.mjs --shots    # retake the website screenshots first (needs `npm run dev` on port 4317)
//   node docs/guide/build.mjs --pages    # also write each page as a PNG to /tmp/clearance-guide-pages, for checking
//
// It needs a Chromium-based browser (Chrome, Brave, Edge, or Chromium) and two packages kept outside the project:
//
//   mkdir -p ~/.cache/clearance-guide && cd ~/.cache/clearance-guide && npm init -y && npm i playwright-core@1 mermaid@11
//
// CLEARANCE_GUIDE_TOOLS points at another folder for those packages, and BROWSER_PATH picks the browser.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const output = join(here, "..", "clearance-guide.pdf");
const tools = process.env.CLEARANCE_GUIDE_TOOLS ?? join(homedir(), ".cache", "clearance-guide");
const require = createRequire(join(tools, "package.json"));
const { chromium } = require("playwright-core");
const mermaidScript = require.resolve("mermaid/dist/mermaid.min.js");

const executablePath = [
  process.env.BROWSER_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
].find((path) => path && existsSync(path));
if (!executablePath) throw new Error("No Chromium-based browser found. Set BROWSER_PATH to one.");

const FOOTER = `
  <div style="width:100%;padding:0 17mm;font-family:'Avenir Next','Helvetica Neue',Arial,sans-serif;font-size:7.5px;color:#6b6458;display:flex;justify-content:space-between;">
    <span>Clearance · the complete guide</span>
    <span><span class="pageNumber"></span> / <span class="totalPages"></span></span>
  </div>`;

const browser = await chromium.launch({ executablePath, headless: true });
try {
  if (process.argv.includes("--shots")) await screenshots(browser);
  const page = await browser.newPage({ viewport: { width: 1100, height: 1400 } });
  await page.goto(pathToFileURL(join(here, "index.html")).href, { waitUntil: "load" });
  await page.addScriptTag({ path: mermaidScript });
  const problems = await page.evaluate(drawDiagrams);
  if (problems.length > 0) throw new Error(`Diagrams that did not draw:\n${problems.join("\n")}`);
  await page.evaluate(() => document.fonts.ready);
  await page.emulateMedia({ media: "print" });
  await page.pdf({
    path: output,
    format: "A4",
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: true,
    headerTemplate: "<span></span>",
    footerTemplate: FOOTER,
  });
  console.log(`Wrote ${output}`);
  if (process.argv.includes("--pages")) writePages(output);
} finally {
  await browser.close();
}

/** Runs in the page. Draws each `pre.mermaid` and returns the ones that failed, by their `data-name`. */
async function drawDiagrams() {
  const mermaid = window.mermaid;
  mermaid.initialize({
    startOnLoad: false,
    theme: "base",
    securityLevel: "loose",
    fontFamily: "'Avenir Next', 'Helvetica Neue', Arial, sans-serif",
    themeVariables: {
      fontFamily: "'Avenir Next', 'Helvetica Neue', Arial, sans-serif",
      fontSize: "14px",
      primaryColor: "#fbf8f1",
      primaryBorderColor: "#1c3d5a",
      primaryTextColor: "#1c1915",
      secondaryColor: "#e7e0d2",
      tertiaryColor: "#f4f0e6",
      lineColor: "#4a453e",
      clusterBkg: "#f7f3ea",
      clusterBorder: "#c9bfae",
      edgeLabelBackground: "#ffffff",
      actorBkg: "#fbf8f1",
      actorBorder: "#1c3d5a",
      actorTextColor: "#1c1915",
      signalColor: "#4a453e",
      signalTextColor: "#1c1915",
      labelBoxBkgColor: "#e7e0d2",
      labelBoxBorderColor: "#c9bfae",
      noteBkgColor: "#fff6db",
      noteBorderColor: "#c9a54a",
      activationBkgColor: "#e7e0d2",
      activationBorderColor: "#1c3d5a",
    },
    flowchart: { curve: "basis", useMaxWidth: true, padding: 10, nodeSpacing: 30, rankSpacing: 36 },
    sequence: {
      useMaxWidth: true,
      mirrorActors: false,
      showSequenceNumbers: true,
      wrap: true,
      width: 150,
      actorMargin: 46,
      messageMargin: 26,
      boxMargin: 8,
      actorFontSize: 15,
      messageFontSize: 15,
      noteFontSize: 14,
    },
  });
  const problems = [];
  const nodes = [...document.querySelectorAll("pre.mermaid")];
  for (const [index, node] of nodes.entries()) {
    const name = node.dataset.name ?? `diagram ${index + 1}`;
    const code = node.textContent ?? "";
    try {
      await mermaid.parse(code);
      const { svg } = await mermaid.render(`diagram-${index}`, code);
      const holder = document.createElement("div");
      holder.className = "diagram";
      holder.innerHTML = svg;
      node.replaceWith(holder);
    } catch (error) {
      problems.push(`${name}: ${error?.message ?? error}`);
    }
  }
  return problems;
}

/** The website screenshots the guide shows. They come from the running sample site, so the guide shows what the site shows. */
async function screenshots(browser) {
  const shots = join(here, "img");
  mkdirSync(shots, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  const site = process.env.SITE_URL ?? "http://localhost:4317";
  for (const [name, path] of [
    ["landing", "/"],
    ["desk", "/desk"],
    ["docs", "/docs"],
  ]) {
    await page.goto(`${site}${path}`, { waitUntil: "networkidle" });
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
    await page.waitForTimeout(1500); // the hero's entrance and the desk's chat settle first
    await page.screenshot({ path: join(shots, `${name}.png`) });
    console.log(`Took ${name}.png`);
  }
  await page.close();
}

/** Each page of the PDF as a PNG, through macOS PDFKit, so the layout can be checked without opening a viewer. */
function writePages(pdf) {
  const folder = join(tmpdir(), "clearance-guide-pages");
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const script = join(folder, "pages.swift");
  writeFileSync(
    script,
    `import PDFKit
import AppKit
let doc = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1]))!
for index in 0..<doc.pageCount {
  let page = doc.page(at: index)!
  let image = page.thumbnail(of: NSSize(width: 1000, height: 1414), for: .mediaBox)
  let data = NSBitmapImageRep(data: image.tiffRepresentation!)!.representation(using: .png, properties: [:])!
  try! data.write(to: URL(fileURLWithPath: CommandLine.arguments[2] + "/page-" + String(format: "%02d", index + 1) + ".png"))
}
print(doc.pageCount)
`,
  );
  const count = execFileSync("swift", [script, pdf, folder], { encoding: "utf8" }).trim();
  console.log(`Wrote ${count} page images to ${folder}`);
}
