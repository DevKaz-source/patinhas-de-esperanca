import sharp from "sharp";
import { PDFDocument, PDFName } from "pdf-lib";

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
export function detectFileType(
  bytes: Uint8Array,
): "jpeg" | "png" | "webp" | "pdf" | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return "jpeg";
  if (
    Buffer.from(bytes.subarray(0, 8)).equals(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    )
  )
    return "png";
  if (
    Buffer.from(bytes.subarray(0, 4)).toString() === "RIFF" &&
    Buffer.from(bytes.subarray(8, 12)).toString() === "WEBP"
  )
    return "webp";
  if (Buffer.from(bytes.subarray(0, 5)).toString() === "%PDF-") return "pdf";
  return null;
}
export async function prepareUpload(bytes: Uint8Array, declaredType: string) {
  const type = detectFileType(bytes);
  if (!type)
    throw new Error(
      "Envie uma imagem JPEG, PNG, WebP ou um documento PDF válido.",
    );
  const expected = {
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    pdf: "application/pdf",
  }[type];
  if (declaredType !== expected)
    throw new Error(
      "O conteúdo do arquivo não corresponde ao formato informado.",
    );
  if (type === "pdf") {
    if (bytes.byteLength > MAX_DOCUMENT_BYTES)
      throw new Error("O documento deve ter no máximo 4 MB.");
    let document: PDFDocument;
    try {
      document = await PDFDocument.load(bytes, {
        ignoreEncryption: false,
        updateMetadata: false,
      });
    } catch {
      throw new Error("O PDF é inválido ou está protegido por senha.");
    }
    if (document.getPageCount() > 50)
      throw new Error("O PDF deve ter no máximo 50 páginas.");
    const forbidden = new Set([
      "JavaScript",
      "JS",
      "AA",
      "OpenAction",
      "Launch",
      "RichMedia",
      "EmbeddedFiles",
      "EmbeddedFile",
      "XFA",
      "SubmitForm",
      "ImportData",
      "GoToR",
      "URI",
    ]);
    const visit = (object: unknown, seen = new Set<unknown>()): void => {
      if (!object || typeof object !== "object" || seen.has(object)) return;
      seen.add(object);
      if (object instanceof PDFName && forbidden.has(object.decodeText()))
        throw new Error(
          "O PDF contém ações, anexos ou links ativos. Exporte uma cópia simples e tente novamente.",
        );
      if ("entries" in object && typeof object.entries === "function")
        for (const pair of object.entries()) {
          visit(pair[0], seen);
          visit(pair[1], seen);
        }
      if ("asArray" in object && typeof object.asArray === "function")
        for (const item of object.asArray()) visit(item, seen);
      if ("dict" in object) visit(object.dict, seen);
    };
    for (const [, object] of document.context.enumerateIndirectObjects())
      visit(object);
    document.setTitle("Documento da campanha");
    document.setAuthor("");
    document.setSubject("");
    document.setKeywords([]);
    document.setCreator("");
    document.setProducer("");
    return {
      bytes: Buffer.from(await document.save()),
      mime: "application/pdf",
      extension: "pdf",
      kind: "document" as const,
    };
  }
  if (bytes.byteLength > MAX_IMAGE_BYTES)
    throw new Error("A imagem deve ter no máximo 4 MB.");
  try {
    const pipeline = sharp(bytes, {
      limitInputPixels: 40_000_000,
      animated: false,
      failOn: "error",
    });
    const metadata = await pipeline.metadata();
    if (
      !metadata.width ||
      !metadata.height ||
      metadata.width > 12000 ||
      metadata.height > 12000 ||
      (metadata.pages ?? 1) > 1
    )
      throw new Error("Dimensões inválidas.");
    const output = await pipeline
      .rotate()
      .resize({
        width: 2000,
        height: 2000,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 84, effort: 4 })
      .toBuffer();
    return {
      bytes: output,
      mime: "image/webp",
      extension: "webp",
      kind: "image" as const,
    };
  } catch {
    throw new Error(
      "Não foi possível ler esta imagem. Use uma foto válida, sem animação, de até 40 megapixels.",
    );
  }
}
