import { z } from "zod";
export const copyLabels = {
  story_title: "Título da seção História",
  story_intro: "Introdução da história",
  gallery_title: "Título da galeria",
  gallery_intro: "Introdução da galeria",
  donation_title: "Título da seção de doações",
  donation_intro: "Introdução das doações",
  updates_title: "Título das atualizações",
  updates_intro: "Introdução das atualizações",
  transparency_title: "Título da transparência",
  share_title: "Título do compartilhamento",
  share_intro: "Introdução do compartilhamento",
} as const;
export type PageCopy = Partial<Record<keyof typeof copyLabels, string>>;
export const pageCopySchema = z
  .object(
    Object.fromEntries(
      Object.keys(copyLabels).map((key) => [
        key,
        z
          .string()
          .trim()
          .max(key.endsWith("_title") ? 160 : 800)
          .optional(),
      ]),
    ) as Record<keyof typeof copyLabels, z.ZodOptional<z.ZodString>>,
  )
  .strict();
export function readPageCopy(value: unknown): PageCopy {
  const result = pageCopySchema.safeParse(value);
  return result.success ? result.data : {};
}
