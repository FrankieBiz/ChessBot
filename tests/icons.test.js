import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));

// Decodes an 8-bit, non-interlaced RGBA PNG and returns the bounding box of its non-transparent pixels.
function opaqueBounds(png) {
  let offset = 8;
  let width = 0;
  let height = 0;
  const data = [];
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.toString("latin1", offset + 4, offset + 8);
    const body = png.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      assert.deepEqual([body[8], body[9], body[12]], [8, 6, 0], "expected an 8-bit, non-interlaced RGBA PNG");
    }
    if (type === "IDAT") data.push(body);
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * 4;
  let previous = Buffer.alloc(stride);
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const row = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i += 1) {
      const a = i >= 4 ? row[i - 4] : 0;
      const b = previous[i];
      const c = i >= 4 ? previous[i - 4] : 0;
      const p = a + b - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      row[i] = (row[i] + [0, a, b, (a + b) >> 1, paeth][filter]) & 0xff;
    }
    for (let x = 0; x < width; x += 1) {
      if (row[x * 4 + 3] === 0) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    previous = row;
  }
  return { width, height, left, top, right: right + 1, bottom: bottom + 1 };
}

test("store icons keep the artwork at 96/128 of the canvas, centred with transparent padding", () => {
  for (const size of [16, 48, 96, 128]) {
    const padding = size / 8;
    assert.deepEqual(opaqueBounds(read(`icons/icon-${size}.png`)), {
      width: size,
      height: size,
      left: padding,
      top: padding,
      right: size - padding,
      bottom: size - padding,
    }, `icon-${size}.png`);
  }
});

test("the review and practice pages use the full-size brand mark, not the padded store icon", () => {
  for (const page of ["review.html", "practice.html"]) {
    const html = read(page).toString("utf8");
    assert.doesNotMatch(html, /icons\/icon\.svg/, `${page} still references icons/icon.svg`);
    assert.match(html, /<link rel="icon" type="image\/svg\+xml" href="\.\/icons\/brand-mark\.svg" \/>/, `${page} favicon`);
    assert.match(html, /<img src="\.\/icons\/brand-mark\.svg" alt="" class="brand-icon" \/>/, `${page} header icon`);
  }
});
