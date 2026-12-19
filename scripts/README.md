Browser checks. They need `puppeteer-core` and `@sparticuz/chromium`
(install them outside the app with `npm i --no-save puppeteer-core @sparticuz/chromium`).

- `node scripts/shot.mjs <url> out.png 1440 1043 [dpr] [waitMs]`: screenshot (WebGL via SwiftShader).
- `node scripts/flow.mjs <url> [width] [height]`: clicks through the controls and fails on page errors.
- `node scripts/measure.mjs <url>`: prints element boxes, used to line the panels up with the design.
