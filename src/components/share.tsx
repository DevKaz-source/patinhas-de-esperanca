"use client";
import { useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
export function Share({ title, url }: { title: string; url: string }) {
  const [copied, setCopied] = useState(false);
  const getUrl = () => url || window.location.origin;
  async function copy() {
    try {
      await navigator.clipboard.writeText(getUrl());
      setCopied(true);
      toast.success("Link copiado. Obrigado por compartilhar!");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error("Não foi possível copiar. Copie o endereço do navegador.");
    }
  }
  async function nativeShare() {
    if (!navigator.share) return copy();
    try {
      await navigator.share({ title, text: title, url: getUrl() });
    } catch (e) {
      if (e instanceof Error && e.name !== "AbortError")
        toast.error("Não foi possível compartilhar.");
    }
  }
  function social(network: string) {
    const u = encodeURIComponent(getUrl()),
      t = encodeURIComponent(title);
    const urls: Record<string, string> = {
      whatsapp: `https://wa.me/?text=${t}%20${u}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${u}`,
      telegram: `https://t.me/share/url?url=${u}&text=${t}`,
    };
    window.open(urls[network], "_blank", "noopener,noreferrer");
  }
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <Button variant="outline" onClick={() => social("whatsapp")}>
        WhatsApp
      </Button>
      <Button variant="outline" onClick={() => social("facebook")}>
        Facebook
      </Button>
      <Button variant="outline" onClick={() => social("telegram")}>
        Telegram
      </Button>
      <Button variant="outline" onClick={copy}>
        {copied ? <Check size={16} /> : <Copy size={16} />} Copiar link
      </Button>
      <Button variant="secondary" onClick={nativeShare}>
        <Share2 size={16} /> Compartilhar
      </Button>
    </div>
  );
}
