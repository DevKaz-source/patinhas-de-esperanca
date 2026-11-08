"use client";
import Image from "next/image";
import { useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { ArrowLeft, ArrowRight, Expand, Images, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CampaignMedia } from "@/lib/types";
export function Gallery({ media }: { media: CampaignMedia[] }) {
  const [selected, setSelected] = useState<number | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  if (!media.length)
    return (
      <div className="flex min-h-52 flex-col items-center justify-center rounded-3xl border border-dashed border-[#cdd7c4] bg-[#f4f5ee] px-6 text-center">
        <Images size={28} strokeWidth={1.4} className="mb-4 text-[#7b916c]" />
        <p className="text-sm font-medium">Um espaço para os momentos reais.</p>
        <p className="mt-2 max-w-md text-xs leading-6 text-muted-foreground">
          As fotografias serão publicadas aqui após o envio e a autorização da
          responsável.
        </p>
      </div>
    );
  const current = selected === null ? null : media[selected];
  return (
    <>
      <div className="mb-4 flex justify-end gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="Fotos anteriores"
          onClick={() =>
            strip.current?.scrollBy({ left: -360, behavior: "smooth" })
          }
        >
          <ArrowLeft size={18} />
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label="Próximas fotos"
          onClick={() =>
            strip.current?.scrollBy({ left: 360, behavior: "smooth" })
          }
        >
          <ArrowRight size={18} />
        </Button>
      </div>
      <div
        ref={strip}
        className="flex snap-x snap-mandatory gap-5 overflow-x-auto pb-4"
      >
        {media.map((m, i) => (
          <button
            key={m.id}
            className="group relative w-[80%] shrink-0 snap-start overflow-hidden rounded-3xl text-left sm:w-[45%] lg:w-[31.5%]"
            onClick={() => setSelected(i)}
            aria-label={`Ampliar: ${m.alt || m.caption || "Fotografia da campanha"}`}
          >
            <div className="relative aspect-[4/3] bg-secondary">
              <Image
                src={`/api/media/${m.id}`}
                alt={m.alt || m.caption || "Fotografia autorizada da campanha"}
                fill
                unoptimized
                sizes="(max-width:640px) 80vw,33vw"
                className="object-cover transition-transform duration-300 group-hover:scale-105"
              />
            </div>
            <span className="absolute right-3 top-3 rounded-full bg-white/90 p-2">
              <Expand size={16} />
            </span>
            {m.caption && <p className="bg-white p-4 text-xs">{m.caption}</p>}
          </button>
        ))}
      </div>
      <Dialog.Root
        open={selected !== null}
        onOpenChange={(open) => !open && setSelected(null)}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[#122b22]/85 backdrop-blur-sm" />
          <Dialog.Content className="fixed inset-4 z-50 m-auto flex max-h-[90vh] max-w-5xl flex-col rounded-2xl bg-background p-4 outline-none md:p-6">
            <Dialog.Title className="pr-12 text-sm font-medium">
              {current?.caption || "Fotografias da campanha"}
            </Dialog.Title>
            <Dialog.Description className="sr-only">
              Visualização ampliada. Use os botões para navegar entre as
              fotografias.
            </Dialog.Description>
            <Dialog.Close
              className="absolute right-3 top-3 rounded-full p-3"
              aria-label="Fechar fotografia"
            >
              <X size={20} />
            </Dialog.Close>
            {current && (
              <div className="relative my-4 min-h-0 flex-1">
                <Image
                  src={`/api/media/${current.id}`}
                  alt={
                    current.alt || current.caption || "Fotografia da campanha"
                  }
                  fill
                  unoptimized
                  className="object-contain"
                  sizes="90vw"
                />
              </div>
            )}
            <div className="flex items-center justify-between">
              <Button
                variant="outline"
                size="icon"
                aria-label="Foto anterior"
                onClick={() =>
                  setSelected(
                    (i) => ((i ?? 0) - 1 + media.length) % media.length,
                  )
                }
              >
                <ArrowLeft size={18} />
              </Button>
              <span className="text-xs">
                {(selected ?? 0) + 1} / {media.length}
              </span>
              <Button
                variant="outline"
                size="icon"
                aria-label="Próxima foto"
                onClick={() =>
                  setSelected((i) => ((i ?? 0) + 1) % media.length)
                }
              >
                <ArrowRight size={18} />
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
