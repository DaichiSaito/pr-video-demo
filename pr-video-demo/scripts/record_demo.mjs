#!/usr/bin/env node

/**
 * PR Video Demo Recorder
 *
 * Playwrightでブラウザ操作を録画し、アノテーションオーバーレイ付きのMP4動画を生成する。
 * JSONシナリオファイルに基づいて操作を実行する。
 *
 * Usage:
 *   node record_demo.mjs --scenario scenario.json --base-url http://localhost:3000
 *
 * Options:
 *   --scenario     JSONシナリオファイルのパス (required)
 *   --base-url     ベースURL (default: http://localhost:3000)
 *   --output       出力MP4ファイルパス (default: ./pr-demo.mp4)
 *   --width        ビューポート幅 (default: 1280)
 *   --height       ビューポート高さ (default: 800)
 *   --keep-raw     変換前のwebmファイルを保持する
 */

import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

// --- CLI Args ---
const { values: args } = parseArgs({
  options: {
    scenario: { type: "string" },
    "base-url": { type: "string", default: "http://localhost:3000" },
    output: { type: "string", default: "./pr-demo.mp4" },
    width: { type: "string", default: "1280" },
    height: { type: "string", default: "800" },
    "keep-raw": { type: "boolean", default: false },
    "project-dir": { type: "string", default: process.cwd() },
  },
});

if (!args.scenario) {
  console.error("Error: --scenario is required");
  process.exit(1);
}

const BASE_URL = args["base-url"];
const OUTPUT = path.resolve(args.output);
const WIDTH = parseInt(args.width, 10);
const HEIGHT = parseInt(args.height, 10);
const KEEP_RAW = args["keep-raw"];

// --- Resolve Playwright ---
const require = createRequire(
  path.join(args["project-dir"], "package.json")
);
let playwright;
try {
  playwright = require("playwright");
} catch {
  // fallback: global playwright
  playwright = await import("playwright");
}

// --- Load Scenario ---
const scenarioPath = path.resolve(args.scenario);
const scenarioText = await fs.readFile(scenarioPath, "utf-8");
const scenario = JSON.parse(scenarioText);

// --- Annotation CSS ---
const ANNOTATION_STYLES = `
  #pr-demo-annotation {
    position: fixed;
    bottom: 24px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2147483647;
    background: rgba(0, 0, 0, 0.82);
    color: #fff;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 16px;
    line-height: 1.5;
    padding: 12px 24px;
    border-radius: 10px;
    max-width: 80%;
    text-align: center;
    pointer-events: none;
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    box-shadow: 0 4px 24px rgba(0,0,0,0.3);
    transition: opacity 0.3s ease;
  }
  #pr-demo-annotation .annotation-title {
    font-weight: 700;
    font-size: 14px;
    color: #60a5fa;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-bottom: 4px;
  }
  #pr-demo-annotation .annotation-body {
    font-size: 15px;
    color: #f0f0f0;
  }
  #pr-demo-highlight {
    position: absolute;
    z-index: 2147483646;
    border: 3px solid #60a5fa;
    border-radius: 6px;
    background: rgba(96, 165, 250, 0.1);
    pointer-events: none;
    transition: all 0.3s ease;
    box-shadow: 0 0 12px rgba(96, 165, 250, 0.4);
  }
`;

// --- Helper Functions ---

async function injectAnnotationSystem(page) {
  await page.evaluate((css) => {
    if (document.getElementById("pr-demo-style")) return;
    const style = document.createElement("style");
    style.id = "pr-demo-style";
    style.textContent = css;
    document.head.appendChild(style);
  }, ANNOTATION_STYLES);
}

async function showAnnotation(page, title, body, durationMs = 3000) {
  await page.evaluate(
    ({ title, body }) => {
      let el = document.getElementById("pr-demo-annotation");
      if (!el) {
        el = document.createElement("div");
        el.id = "pr-demo-annotation";
        document.body.appendChild(el);
      }
      el.style.opacity = "1";
      el.innerHTML = `
        ${title ? `<div class="annotation-title">${title}</div>` : ""}
        <div class="annotation-body">${body}</div>
      `;
    },
    { title, body }
  );
  await page.waitForTimeout(durationMs);
}

async function hideAnnotation(page) {
  await page.evaluate(() => {
    const el = document.getElementById("pr-demo-annotation");
    if (el) el.style.opacity = "0";
  });
  await page.waitForTimeout(300);
}

async function highlightElement(page, selector) {
  await page.evaluate((sel) => {
    const target = document.querySelector(sel);
    if (!target) return;
    let hl = document.getElementById("pr-demo-highlight");
    if (!hl) {
      hl = document.createElement("div");
      hl.id = "pr-demo-highlight";
      document.body.appendChild(hl);
    }
    const rect = target.getBoundingClientRect();
    hl.style.display = "block";
    hl.style.left = `${rect.left + window.scrollX - 4}px`;
    hl.style.top = `${rect.top + window.scrollY - 4}px`;
    hl.style.width = `${rect.width + 8}px`;
    hl.style.height = `${rect.height + 8}px`;
  }, selector);
}

async function hideHighlight(page) {
  await page.evaluate(() => {
    const hl = document.getElementById("pr-demo-highlight");
    if (hl) hl.style.display = "none";
  });
}

// --- Step Executors ---

async function executeStep(page, step) {
  const { action, annotation, selector, value, url, duration, key, deltaX, deltaY, steps: scrollSteps } = step;
  const annotationDuration = step.annotationDuration || 2500;

  // Show annotation if present
  if (annotation) {
    await showAnnotation(page, annotation.title || null, annotation.body, annotationDuration);
  }

  // Highlight target element if selector provided
  if (selector && action !== "wait") {
    await highlightElement(page, selector);
    await page.waitForTimeout(500);
  }

  switch (action) {
    case "navigate":
      await page.goto(url.startsWith("http") ? url : `${BASE_URL}${url}`, {
        waitUntil: "networkidle",
      });
      await injectAnnotationSystem(page);
      break;

    case "click":
      await page.click(selector);
      await page.waitForTimeout(500);
      break;

    case "fill":
    case "type":
      await page.fill(selector, value);
      await page.waitForTimeout(300);
      break;

    case "select":
      await page.selectOption(selector, value);
      await page.waitForTimeout(300);
      break;

    case "hover":
      await page.hover(selector);
      await page.waitForTimeout(500);
      break;

    case "press":
      await page.keyboard.press(key || value);
      await page.waitForTimeout(300);
      break;

    case "scroll":
      await page.mouse.wheel(deltaX || 0, deltaY || 300);
      await page.waitForTimeout(500);
      break;

    case "scroll-to-bottom": {
      const stepsCount = scrollSteps || 10;
      const stepPx = step.stepPx || 200;
      const stepDelay = step.stepDelay || 150;
      for (let i = 0; i < stepsCount; i++) {
        await page.mouse.wheel(0, stepPx);
        await page.waitForTimeout(stepDelay);
      }
      break;
    }

    case "scroll-to-element":
      await page.evaluate((sel) => {
        document.querySelector(sel)?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, selector);
      await page.waitForTimeout(800);
      break;

    case "wait":
      await page.waitForTimeout(duration || 1000);
      break;

    case "screenshot":
      // Just a pause to show the current state
      await page.waitForTimeout(duration || 2000);
      break;

    case "evaluate":
      await page.evaluate(value);
      await page.waitForTimeout(300);
      break;

    default:
      console.warn(`Unknown action: ${action}`);
  }

  // Hide highlight after action
  if (selector) {
    await hideHighlight(page);
  }

  // Post-action pause
  if (annotation) {
    await page.waitForTimeout(500);
    await hideAnnotation(page);
  }
}

// --- Main Recording ---

async function main() {
  const rawDir = path.join(path.dirname(OUTPUT), ".pr-demo-raw");
  await fs.mkdir(rawDir, { recursive: true });

  console.log(`Recording: ${scenario.title || "PR Demo"}`);
  console.log(`Viewport: ${WIDTH}x${HEIGHT}`);
  console.log(`Steps: ${scenario.steps.length}`);

  const browser = await playwright.chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    recordVideo: { dir: rawDir, size: { width: WIDTH, height: HEIGHT } },
  });
  const page = await context.newPage();

  // Inject annotation system on every navigation
  page.on("load", async () => {
    try {
      await injectAnnotationSystem(page);
    } catch {
      // ignore if page context is destroyed
    }
  });

  try {
    // Show title card if scenario has a title
    if (scenario.title) {
      // Navigate to first URL or blank page for title card
      const firstNav = scenario.steps.find((s) => s.action === "navigate");
      if (firstNav) {
        const navUrl = firstNav.url.startsWith("http")
          ? firstNav.url
          : `${BASE_URL}${firstNav.url}`;
        await page.goto(navUrl, { waitUntil: "networkidle" });
      } else {
        await page.goto(BASE_URL, { waitUntil: "networkidle" });
      }
      await injectAnnotationSystem(page);
      await showAnnotation(
        page,
        scenario.title,
        scenario.description || "",
        3000
      );
      await hideAnnotation(page);
    }

    // Execute each step
    for (let i = 0; i < scenario.steps.length; i++) {
      const step = scenario.steps[i];
      console.log(`  [${i + 1}/${scenario.steps.length}] ${step.action}: ${step.annotation?.body || step.url || step.selector || ""}`);
      await executeStep(page, step);
    }

    // Final hold
    await page.waitForTimeout(1500);
  } finally {
    await context.close();
    await browser.close();
  }

  // Find the recorded webm
  const files = await fs.readdir(rawDir);
  const webmFiles = files
    .filter((f) => f.endsWith(".webm"))
    .map((f) => path.join(rawDir, f));

  if (webmFiles.length === 0) {
    console.error("No video file found");
    process.exit(1);
  }

  // Sort by mtime, take latest
  const stats = await Promise.all(
    webmFiles.map(async (f) => ({ path: f, mtime: (await fs.stat(f)).mtimeMs }))
  );
  stats.sort((a, b) => b.mtime - a.mtime);
  const rawVideo = stats[0].path;

  // Convert to MP4 with ffmpeg
  console.log("Converting to MP4...");
  try {
    execSync(
      `ffmpeg -y -i "${rawVideo}" -c:v libx264 -preset fast -crf 23 -pix_fmt yuv420p -movflags +faststart "${OUTPUT}"`,
      { stdio: "pipe" }
    );
  } catch (err) {
    console.error("ffmpeg conversion failed. Trying with default codec...");
    execSync(
      `ffmpeg -y -i "${rawVideo}" -pix_fmt yuv420p -movflags +faststart "${OUTPUT}"`,
      { stdio: "pipe" }
    );
  }

  // Cleanup
  if (!KEEP_RAW) {
    await fs.rm(rawDir, { recursive: true, force: true });
  }

  console.log(`\nVideo saved: ${OUTPUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});