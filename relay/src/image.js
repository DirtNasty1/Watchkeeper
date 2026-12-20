// SPDX-License-Identifier: GPL-3.0-or-later
// Screenshot check. The relay never decodes an image: it walks the JPEG's
// segment headers only, which is cheap and bounded. Watchkeeper re-encodes
// every screenshot as a plain baseline JPEG with a JFIF header and nothing
// else, so anything carrying metadata (Exif, XMP, IPTC, comments, ICC
// profiles) or another format is refused rather than posted.
import { Rejected } from './zip.js';

const fail = code => { throw new Rejected(code); };
const MIN_SIDE = 16;

export function checkJpeg(b, cfg) {
  const n = b.length;
  if (n < 128) fail('image-format');
  if (b[0] !== 0xff || b[1] !== 0xd8) fail('image-format');                      // SOI
  if (b[n - 2] !== 0xff || b[n - 1] !== 0xd9) fail('image-format');              // EOI at the very end
  let p = 2, size = null, jfif = false, tables = 0;
  for (let segments = 0; ; segments++) {
    if (segments > 64 || p + 4 > n) fail('image-format');
    if (b[p] !== 0xff) fail('image-format');
    let m = b[p + 1];
    while (m === 0xff && p + 2 < n) { p++; m = b[p + 1]; }                       // Fill bytes.
    const len = (b[p + 2] << 8) | b[p + 3];
    if (len < 2 || p + 2 + len > n) fail('image-format');
    const body = p + 4;
    if (m === 0xe0) {                                                             // APP0: JFIF only.
      if (len < 16 || String.fromCharCode(b[body], b[body + 1], b[body + 2], b[body + 3], b[body + 4]) !== 'JFIF\0') fail('image-metadata');
      jfif = true;
    } else if (m >= 0xe1 && m <= 0xef) fail('image-metadata');                    // APP1-APP15: Exif, XMP, ICC, IPTC...
    else if (m === 0xfe) fail('image-metadata');                                  // COM: comment.
    else if (m === 0xdb || m === 0xc4 || m === 0xdd) tables++;                    // DQT, DHT, DRI.
    else if (m === 0xc0) {                                                        // SOF0: baseline only.
      if (len < 11 || b[body] !== 8) fail('image-format');
      const height = (b[body + 1] << 8) | b[body + 2], width = (b[body + 3] << 8) | b[body + 4];
      const comps = b[body + 5];
      if (comps !== 3 && comps !== 1) fail('image-format');
      size = { width, height };
    } else if (m === 0xda) {                                                      // SOS: image data follows.
      if (!jfif || !size || tables < 2) fail('image-format');
      break;
    } else fail('image-format');                                                  // Progressive, arithmetic, JPEG-LS...
    p += 2 + len;
  }
  const { width, height } = size;
  if (Math.min(width, height) < MIN_SIDE) fail('image-dimensions');
  if (Math.max(width, height) > cfg.IMAGE_MAX_SIDE) fail('image-dimensions');
  return size;
}
