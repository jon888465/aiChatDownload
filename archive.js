// The exporter writes a flat, unencrypted ZIP. Validate the directory first,
// then cap actual streamed output even if the directory lies about its size.
const MiB = 1024 * 1024;
const decode = (b) => new TextDecoder("utf-8", { fatal: true }).decode(b);
const table = Uint32Array.from({ length: 256 }, (_, v) => {
  for (let i = 0; i < 8; i++) v = (v >>> 1) ^ (v & 1 ? 0xedb88320 : 0);
  return v;
});
function crc(data) {
  let c = -1;
  for (const b of data) c = table[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function check(ok) {
  if (!ok) throw Error("ZIP 損壞、路徑不安全、超過限制或格式不支援");
}
export async function* unpack(file, limits) {
  check(file.size <= 128 * MiB);
  if (!/\.zip$/i.test(file.name)) {
    check(
      file.size <= 32 * MiB &&
        (limits.size += file.size) <= 192 * MiB &&
        ++limits.count <= 5000,
    );
    yield [file.name, decode(await file.arrayBuffer())];
    return;
  }
  const buf = await file.arrayBuffer(),
    v = new DataView(buf);
  const u16 = (p) => v.getUint16(p, true),
    u32 = (p) => v.getUint32(p, true);
  const end = buf.byteLength - 22;
  check(
    end >= 0 &&
      u32(end) === 0x06054b50 &&
      !u32(end + 4) &&
      u16(end + 8) === u16(end + 10),
  );
  const count = u16(end + 10);
  let pos = u32(end + 16);
  check(
    count > 0 && (limits.count += count) <= 5000 && pos + u32(end + 12) === end,
  );
  const directory = pos,
    entries = [],
    seen = new Set();
  for (let i = 0; i < count; i++) {
    check(pos + 46 <= end && u32(pos) === 0x02014b50);
    const len = u16(pos + 28),
      name = decode(new Uint8Array(buf, pos + 46, len)),
      method = u16(pos + 10),
      size = u32(pos + 24),
      packed = u32(pos + 20),
      offset = u32(pos + 42);
    check(
      len <= 1024 &&
        !/[\\/:\x00-\x1f]/.test(name) &&
        !seen.has(name) &&
        /\.md$/i.test(name),
    );
    seen.add(name);
    check(
      !(u16(pos + 8) & 1) &&
        [0, 8].includes(method) &&
        size <= 32 * MiB &&
        (limits.size += size) <= 192 * MiB,
    );
    check(
      offset + 30 <= directory &&
        u32(offset) === 0x04034b50 &&
        u16(offset + 8) === method &&
        u16(offset + 26) === len &&
        decode(new Uint8Array(buf, offset + 30, len)) === name,
    );
    const start = offset + 30 + len + u16(offset + 28);
    check(start + packed <= directory && (!method ? size === packed : true));
    entries.push({ name, start, size, packed, method, sum: u32(pos + 16) });
    pos += 46 + len + u16(pos + 30) + u16(pos + 32);
  }
  check(pos === end);
  for (const { name, start, size, packed, method, sum } of entries) {
    const bytes = new Uint8Array(size);
    let n = 0;
    const stream = new Blob([new Uint8Array(buf, start, packed)]).stream();
    for await (const chunk of method
      ? stream.pipeThrough(new DecompressionStream("deflate-raw"))
      : stream) {
      check(n + chunk.length <= size);
      bytes.set(chunk, n);
      n += chunk.length;
    }
    check(n === size && crc(bytes) === sum);
    yield [name, decode(bytes)];
  }
}
