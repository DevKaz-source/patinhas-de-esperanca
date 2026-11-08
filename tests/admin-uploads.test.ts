import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { PDFDocument, PDFName } from "pdf-lib";
import {
  detectFileType,
  prepareUpload,
  MAX_DOCUMENT_BYTES,
} from "@/lib/admin/uploads";
describe("Upload validation and re-encoding", () => {
  it("rejects SVG, executables and disguised content", async () => {
    expect(detectFileType(Buffer.from('<svg onload="alert(1)"/>'))).toBe(null);
    await expect(
      prepareUpload(Buffer.from("MZarbitrary"), "image/jpeg"),
    ).rejects.toThrow("válido");
  });
  it("verifies magic bytes against declared MIME", async () => {
    const bytes = await sharp({
      create: { width: 5, height: 5, channels: 3, background: "#ffffff" },
    })
      .png()
      .toBuffer();
    await expect(prepareUpload(bytes, "image/jpeg")).rejects.toThrow("formato");
  });
  it("re-encodes actual pixels to WebP and strips metadata", async () => {
    const bytes = await sharp({
      create: { width: 20, height: 10, channels: 3, background: "#ffffff" },
    })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const result = await prepareUpload(bytes, "image/jpeg");
    const metadata = await sharp(result.bytes).metadata();
    expect(result.kind).toBe("image");
    expect(metadata.format).toBe("webp");
    expect(metadata.exif).toBeUndefined();
    expect(metadata.orientation).toBeUndefined();
    expect(metadata.width).toBe(10);
  });
  it("rejects oversized dimensions before resize", async () => {
    const bytes = await sharp({
      create: { width: 12001, height: 1, channels: 3, background: "#ffffff" },
    })
      .png()
      .toBuffer();
    await expect(prepareUpload(bytes, "image/png")).rejects.toThrow(
      "megapixels",
    );
  });
  it("accepts a plain valid PDF and removes identifying metadata", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    pdf.setAuthor("private person");
    const result = await prepareUpload(await pdf.save(), "application/pdf");
    const parsed = await PDFDocument.load(result.bytes);
    expect(result.kind).toBe("document");
    expect(parsed.getAuthor()).toBe("");
  });
  it("rejects active PDF actions, including parsed indirect dictionaries", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    pdf.catalog.set(
      PDFName.of("OpenAction"),
      pdf.context.obj({ S: PDFName.of("JavaScript"), JS: "app.alert(1)" }),
    );
    await expect(
      prepareUpload(await pdf.save(), "application/pdf"),
    ).rejects.toThrow("ações");
  });
  it("rejects encrypted/invalid and oversized PDFs", async () => {
    await expect(
      prepareUpload(
        Buffer.from("%PDF-this-is-not-a-real-pdf"),
        "application/pdf",
      ),
    ).rejects.toThrow("inválido");
    const large = Buffer.alloc(MAX_DOCUMENT_BYTES + 1);
    large.write("%PDF-");
    await expect(prepareUpload(large, "application/pdf")).rejects.toThrow(
      "4 MB",
    );
  });
});
