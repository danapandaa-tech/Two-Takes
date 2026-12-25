import { chromium } from "playwright";
import { puppet, IDS } from "./puppets.mjs";
const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1280, height: 1080 } });
const poses = [{}, { open: 0.9, brow: 0.7, tilt: 3 }, { open: 0.4, wide: 1, blink: 1, tilt: -3, brow: -0.8 }];
await pg.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(3,426px);gap:2px}iframe,img{width:426px;height:240px;display:block}</style>` +
  IDS.flatMap((i) => poses.map((p) => `<img src="data:image/svg+xml,${encodeURIComponent(puppet(i, p))}">`)).join(""));
await pg.waitForTimeout(300); await pg.screenshot({ path: "/tmp/sheet.png" }); await b.close();
