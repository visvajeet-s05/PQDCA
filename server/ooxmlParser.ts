import zlib from 'node:zlib';

interface ZipEntry {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  localHeaderOffset: number;
}

const OOXML_MIMES = new Set([
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

export function isOoxmlMime(mimeType: string): boolean {
  return OOXML_MIMES.has(mimeType);
}

function parseZipEntries(buf: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  // Locate End of Central Directory (0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid Office Open XML archive (missing EOCD header).');
  }

  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const cdEnd = Math.min(buf.length, cdOffset + cdSize);

  const entries: ZipEntry[] = [];
  let cursor = cdOffset;
  while (cursor + 46 <= cdEnd) {
    if (buf.readUInt32LE(cursor) !== 0x02014b50) break;
    const compressionMethod = buf.readUInt16LE(cursor + 10);
    const compressedSize = buf.readUInt32LE(cursor + 20);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localHeaderOffset = buf.readUInt32LE(cursor + 42);
    const name = buf
      .subarray(cursor + 46, cursor + 46 + nameLen)
      .toString('utf8');
    entries.push({ name, compressionMethod, compressedSize, localHeaderOffset });
    cursor += 46 + nameLen + extraLen + commentLen;
  }

  for (const entry of entries) {
    if (entry.localHeaderOffset + 30 > buf.length) continue;
    if (buf.readUInt32LE(entry.localHeaderOffset) !== 0x04034b50) continue;
    const localNameLen = buf.readUInt16LE(entry.localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(entry.localHeaderOffset + 28);
    const dataStart = entry.localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + entry.compressedSize;
    if (dataEnd > buf.length) continue;
    const slice = buf.subarray(dataStart, dataEnd);
    if (entry.compressionMethod === 0) {
      files.set(entry.name, slice);
    } else if (entry.compressionMethod === 8) {
      files.set(entry.name, zlib.inflateRawSync(slice));
    }
  }

  return files;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) =>
      String.fromCodePoint(parseInt(h, 16))
    );
}

function extractTagsText(xml: string, blockTagPattern: RegExp, textTagPattern: RegExp): string {
  const blocks: string[] = [];
  const blockMatches = xml.match(blockTagPattern);
  if (!blockMatches) {
    const plain = xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return decodeXmlEntities(plain);
  }
  for (const block of blockMatches) {
    const parts: string[] = [];
    let m: RegExpExecArray | null;
    const re = new RegExp(textTagPattern.source, textTagPattern.flags);
    while ((m = re.exec(block)) !== null) {
      if (m[1]) parts.push(decodeXmlEntities(m[1]));
    }
    const line = parts.join(' ').replace(/\s+/g, ' ').trim();
    if (line) blocks.push(line);
  }
  return blocks.join('\n');
}

export function extractOoxmlText(buffer: Buffer, mimeType: string, fileName: string): string {
  const entries = parseZipEntries(buffer);

  if (
    mimeType ===
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const docXml = entries.get('word/document.xml')?.toString('utf8');
    if (!docXml) {
      throw new Error('Could not locate word/document.xml inside DOCX file.');
    }
    const bodyText = extractTagsText(
      docXml,
      /<w:p[\s>][\s\S]*?<\/w:p>/g,
      /<w:t[^>]*>([\s\S]*?)<\/w:t>/g
    );
    const headerNotes: string[] = [];
    for (const [key, val] of entries.entries()) {
      if (/^word\/(header|footer|footnotes)\d*\.xml$/.test(key)) {
        const txt = extractTagsText(
          val.toString('utf8'),
          /<w:p[\s>][\s\S]*?<\/w:p>/g,
          /<w:t[^>]*>([\s\S]*?)<\/w:t>/g
        );
        if (txt) headerNotes.push(`[${key}]\n${txt}`);
      }
    }
    return [
      `Document: ${fileName} (DOCX)`,
      bodyText,
      ...headerNotes,
    ]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 120000);
  }

  if (
    mimeType ===
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    const sharedStringsXml = entries.get('xl/sharedStrings.xml')?.toString('utf8');
    const sharedStrings: string[] = [];
    if (sharedStringsXml) {
      const siMatches = sharedStringsXml.match(/<si[\s>][\s\S]*?<\/si>/g) ?? [];
      for (const si of siMatches) {
        const pieces: string[] = [];
        const re = /<t[^>]*>([\s\S]*?)<\/t>/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(si)) !== null) {
          pieces.push(decodeXmlEntities(m[1]));
        }
        sharedStrings.push(pieces.join(''));
      }
    }

    const sheetKeys = Array.from(entries.keys())
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    if (sheetKeys.length === 0) {
      throw new Error('Could not locate worksheet XML inside XLSX file.');
    }

    const sheetSections: string[] = [`Spreadsheet: ${fileName} (XLSX)`];
    for (const key of sheetKeys) {
      const xml = entries.get(key)!.toString('utf8');
      const rows: string[] = [];
      const rowMatches = xml.match(/<row[\s>][\s\S]*?<\/row>/g) ?? [];
      for (const rowXml of rowMatches.slice(0, 400)) {
        const cellVals: string[] = [];
        const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
        let cm: RegExpExecArray | null;
        while ((cm = cellRe.exec(rowXml)) !== null) {
          const attrs = cm[1] ?? '';
          const inner = cm[2] ?? '';
          const typeMatch = /\bt="([^"]+)"/.exec(attrs);
          const cellType = typeMatch?.[1] ?? '';
          const vMatch = /<v[^>]*>([\s\S]*?)<\/v>/.exec(inner);
          const isMatch = /<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>[\s\S]*?<\/is>/.exec(inner);
          let val = '';
          if (cellType === 's' && vMatch) {
            const idx = Number(vMatch[1]);
            val = sharedStrings[idx] ?? vMatch[1];
          } else if (cellType === 'inlineStr' && isMatch) {
            val = decodeXmlEntities(isMatch[1]);
          } else if (vMatch) {
            val = decodeXmlEntities(vMatch[1]);
          }
          if (val !== '') {
            cellVals.push(val);
          }
        }
        if (cellVals.length > 0) {
          rows.push(cellVals.join(' | '));
        }
      }
      sheetSections.push(`### ${key}\n${rows.join('\n')}`);
    }

    return sheetSections.join('\n\n').slice(0, 120000);
  }

  if (
    mimeType ===
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ) {
    const slideKeys = Array.from(entries.keys())
      .filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    if (slideKeys.length === 0) {
      throw new Error('Could not locate slides inside PPTX file.');
    }

    const slidesText: string[] = [`Presentation: ${fileName} (PPTX)`];
    for (const key of slideKeys) {
      const xml = entries.get(key)!.toString('utf8');
      const txt = extractTagsText(
        xml,
        /<a:p[\s>][\s\S]*?<\/a:p>/g,
        /<a:t[^>]*>([\s\S]*?)<\/a:t>/g
      );
      if (txt) {
        slidesText.push(`### ${key}\n${txt}`);
      }
    }
    return slidesText.join('\n\n').slice(0, 120000);
  }

  throw new Error(`Unsupported OOXML MIME type: ${mimeType}`);
}
