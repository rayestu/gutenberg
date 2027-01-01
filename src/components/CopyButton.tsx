"use client";

import { useState } from "react";

export function CopyButton({ text, label = "Salin", className = "btn btn-small" }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
      window.prompt("Salin teks berikut secara manual:", text);
    }
  }
  return (
    <span className="copy-row" style={{ display: "inline-flex", margin: 0 }}>
      <button type="button" className={className} onClick={copy}>
        {copied ? "Tersalin ✓" : label}
      </button>
      {copied ? <span className="copied">Tersalin ke papan klip</span> : null}
    </span>
  );
}
