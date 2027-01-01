import { DPI } from "./constants";

// Canvas encoders normally tag output at 96 dpi. Change only the density
// metadata to match the actual pixel dimensions, without re-encoding the image.
export function setPrintDensity(data: Uint8Array<ArrayBuffer>, type: "jpg" | "png") {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (type === "jpg") {
    let offset = 2;
    while (offset + 18 <= data.length && data[offset] === 0xff) {
      if (data[offset + 1] === 0xda) break;
      if (data[offset + 1] === 0xe0 && view.getUint32(offset + 4) === 0x4a464946) {
        data[offset + 11] = 1;
        view.setUint16(offset + 12, DPI);
        view.setUint16(offset + 14, DPI);
        return data;
      }
      offset += 2 + view.getUint16(offset + 2);
    }
    const result = new Uint8Array(data.length + 18);
    result.set([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1, 1, 1, DPI >> 8, DPI & 255, DPI >> 8, DPI & 255, 0, 0]);
    result.set(data.subarray(2), 20);
    return result;
  }
  const chunk = new Uint8Array(21);
  const values = new DataView(chunk.buffer);
  values.setUint32(0, 9);
  values.setUint32(4, 0x70485973); // pHYs
  values.setUint32(8, Math.round(DPI / 0.0254));
  values.setUint32(12, Math.round(DPI / 0.0254));
  chunk[16] = 1;
  let crc = 0xffffffff;
  for (const byte of chunk.subarray(4, 17)) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  values.setUint32(17, crc ^ 0xffffffff);
  for (let i = 8; i + 12 <= data.length; i += view.getUint32(i) + 12) {
    if (view.getUint32(i + 4) === 0x70485973) {
      data.set(chunk, i);
      return data;
    }
    if (view.getUint32(i + 4) === 0x49444154) break;
  }
  const result = new Uint8Array(data.length + chunk.length);
  result.set(data.subarray(0, 33));
  result.set(chunk, 33);
  result.set(data.subarray(33), 33 + chunk.length);
  return result;
}
