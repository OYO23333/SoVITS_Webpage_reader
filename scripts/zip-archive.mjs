/**
 * 纯 JS ZIP 读取器：只依赖 node:fs / node:zlib，不调用 unzip / tar 等外部二进制。
 *
 * 为什么不用系统工具：
 *   - Windows 的 PATH 里常先命中 GNU tar（Git for Windows），它把 `C:\path` 当远程主机，
 *     报 `tar: Cannot connect to C: resolve failed`；加 `--force-local` 又只有 GNU 认，bsdtar 不认。
 *   - `unzip -p` 走 child_process 时默认 maxBuffer 1 MB，pdf.worker.min.mjs 有 1.27 MB，
 *     会以 ENOBUFS 失败并触发回退分支。
 * 因此改为在进程内解析中央目录，三平台行为一致，也不再受 maxBuffer 限制。
 *
 * 支持：store(0) / deflate(8)、ZIP64 扩展字段、UTF-8 文件名标志位、逐条目 CRC32 校验。
 * 不支持：加密 ZIP、分卷 ZIP（发布包不会出现这两种）。
 */
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

const SIG_EOCD = 0x06054b50;
const SIG_ZIP64_LOCATOR = 0x07064b50;
const SIG_ZIP64_EOCD = 0x06064b50;
const SIG_CENTRAL_HEADER = 0x02014b50;
const SIG_LOCAL_HEADER = 0x04034b50;
const EOCD_MIN_SIZE = 22;
const EOCD_MAX_COMMENT = 0xffff;

let crcTable = null;
function getCrcTable() {
  if (crcTable) return crcTable;
  crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  return crcTable;
}

function crc32(buffer) {
  const table = getCrcTable();
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) crc = table[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function findEndOfCentralDirectory(buffer) {
  const stop = Math.max(0, buffer.length - EOCD_MIN_SIZE - EOCD_MAX_COMMENT);
  for (let offset = buffer.length - EOCD_MIN_SIZE; offset >= stop; offset -= 1) {
    if (buffer.readUInt32LE(offset) === SIG_EOCD) return offset;
  }
  throw new Error("不是合法的 ZIP：找不到中央目录结束记录（EOCD）");
}

function readUInt64LE(buffer, offset) {
  const value = buffer.readBigUInt64LE(offset);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("ZIP64 字段超出安全整数范围");
  return Number(value);
}

/** 解析 EOCD（含 ZIP64 覆盖值），返回中央目录的条目数与区间。 */
function readDirectoryInfo(buffer, eocdOffset) {
  let totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  let directorySize = buffer.readUInt32LE(eocdOffset + 12);
  let directoryOffset = buffer.readUInt32LE(eocdOffset + 16);

  const needsZip64 =
    totalEntries === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff;
  if (needsZip64) {
    const locatorOffset = eocdOffset - 20;
    if (locatorOffset < 0 || buffer.readUInt32LE(locatorOffset) !== SIG_ZIP64_LOCATOR) {
      throw new Error("ZIP64 标记存在但找不到 ZIP64 目录定位记录");
    }
    const zip64Offset = readUInt64LE(buffer, locatorOffset + 8);
    if (buffer.readUInt32LE(zip64Offset) !== SIG_ZIP64_EOCD) {
      throw new Error("ZIP64 目录记录签名不匹配");
    }
    totalEntries = readUInt64LE(buffer, zip64Offset + 32);
    directorySize = readUInt64LE(buffer, zip64Offset + 40);
    directoryOffset = readUInt64LE(buffer, zip64Offset + 48);
  }

  if (directoryOffset + directorySize > buffer.length) {
    throw new Error("ZIP 中央目录越界，文件可能被截断");
  }
  return { totalEntries, directorySize, directoryOffset };
}

/** 解析中央目录，拿到每个条目的元数据。 */
function readCentralDirectory(buffer, { totalEntries, directoryOffset, directorySize }) {
  const entries = [];
  let offset = directoryOffset;
  const end = directoryOffset + directorySize;

  for (let index = 0; index < totalEntries; index += 1) {
    if (offset + 46 > end || buffer.readUInt32LE(offset) !== SIG_CENTRAL_HEADER) {
      throw new Error(`ZIP 中央目录第 ${index} 条记录损坏`);
    }
    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const crc = buffer.readUInt32LE(offset + 16);
    let compressedSize = buffer.readUInt32LE(offset + 20);
    let uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    let localHeaderOffset = buffer.readUInt32LE(offset + 42);

    // UTF-8 文件名标志位（bit 11）未置位时理论上可能是 CP437；发布包内文件名全为 ASCII。
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString("utf8");

    // ZIP64 扩展字段 0x0001：只包含被置为 0xFFFFFFFF 的那几个字段，顺序固定。
    let extraOffset = offset + 46 + nameLength;
    const extraEnd = extraOffset + extraLength;
    while (extraOffset + 4 <= extraEnd) {
      const headerId = buffer.readUInt16LE(extraOffset);
      const dataSize = buffer.readUInt16LE(extraOffset + 2);
      const dataStart = extraOffset + 4;
      if (headerId === 0x0001) {
        let cursor = dataStart;
        if (uncompressedSize === 0xffffffff) {
          uncompressedSize = readUInt64LE(buffer, cursor);
          cursor += 8;
        }
        if (compressedSize === 0xffffffff) {
          compressedSize = readUInt64LE(buffer, cursor);
          cursor += 8;
        }
        if (localHeaderOffset === 0xffffffff) {
          localHeaderOffset = readUInt64LE(buffer, cursor);
        }
      }
      extraOffset = dataStart + dataSize;
    }

    entries.push({
      name,
      method,
      flags,
      crc32: crc,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
      isDirectory: name.endsWith("/"),
    });
    offset += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
}

/**
 * 打开 ZIP 并建立条目索引。文件一次读入内存：发布包量级（几 MB）下最省事，
 * 也避免为 200 多个条目反复打开文件。
 */
export function openZip(filePath) {
  const buffer = readFileSync(filePath);
  const directoryInfo = readDirectoryInfo(buffer, findEndOfCentralDirectory(buffer));
  const entries = readCentralDirectory(buffer, directoryInfo);
  const byName = new Map(entries.map((entry) => [entry.name, entry]));

  function read(name, { verifyCrc = true } = {}) {
    const entry = byName.get(name);
    if (!entry) throw new Error(`ZIP 内不存在条目: ${name}`);
    if (entry.isDirectory) return Buffer.alloc(0);

    const headerOffset = entry.localHeaderOffset;
    if (
      headerOffset + 30 > buffer.length ||
      buffer.readUInt32LE(headerOffset) !== SIG_LOCAL_HEADER
    ) {
      throw new Error(`条目 ${name} 的本地文件头损坏`);
    }
    // 本地文件头的 name/extra 长度可能和中央目录不同，必须按本地头计算数据起点。
    const nameLength = buffer.readUInt16LE(headerOffset + 26);
    const extraLength = buffer.readUInt16LE(headerOffset + 28);
    const dataStart = headerOffset + 30 + nameLength + extraLength;
    const dataEnd = dataStart + entry.compressedSize;
    if (dataEnd > buffer.length) throw new Error(`条目 ${name} 的数据越界，文件可能被截断`);

    const compressed = buffer.subarray(dataStart, dataEnd);
    let content;
    if (entry.method === 0) content = Buffer.from(compressed);
    else if (entry.method === 8) content = inflateRawSync(compressed);
    else throw new Error(`条目 ${name} 使用了不支持的压缩方式 ${entry.method}`);

    if (content.length !== entry.uncompressedSize) {
      throw new Error(
        `条目 ${name} 解压后大小不符：期望 ${entry.uncompressedSize}，实际 ${content.length}`,
      );
    }
    if (verifyCrc && crc32(content) !== entry.crc32) {
      throw new Error(`条目 ${name} 的 CRC32 校验失败，ZIP 可能已损坏`);
    }
    return content;
  }

  return {
    path: filePath,
    entries,
    names: entries.map((entry) => entry.name),
    has: (name) => byName.has(name),
    read,
    readText: (name) => read(name).toString("utf8"),
  };
}
