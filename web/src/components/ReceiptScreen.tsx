import { useState, type ChangeEvent } from "react";

interface ReceiptScreenProps {
  receipt: Record<string, unknown> | null;
}

function sortKeysDeep(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(sortKeysDeep);
  if (val !== null && typeof val === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(val as Record<string, unknown>).sort()) {
      out[k] = sortKeysDeep((val as Record<string, unknown>)[k]);
    }
    return out;
  }
  return val;
}

function canonicalString(obj: Record<string, unknown>): string {
  const withoutSig: Record<string, unknown> = {};
  for (const k of Object.keys(obj)) {
    if (k !== "signature") withoutSig[k] = obj[k];
  }
  return JSON.stringify(sortKeysDeep(withoutSig));
}

export function ReceiptScreen({ receipt }: ReceiptScreenProps) {
  const [displayed, setDisplayed] = useState<Record<string, unknown> | null>(null);
  const [verifyMsg, setVerifyMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const active = displayed ?? receipt;

  function handleDownload() {
    if (!active) return;
    const blob = new Blob([JSON.stringify(active, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${String(active.run_id ?? "biaslens")}.audit.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      setDisplayed(parsed);
      setVerifyMsg({ ok: true, text: "Loaded uploaded receipt. Click Verify signature." });
    } catch {
      setVerifyMsg({ ok: false, text: "Uploaded file is not valid JSON." });
    }
  }

  async function handleVerify() {
    if (!active) return;
    const sig = active.signature as { alg?: string; public_key?: string; value?: string } | undefined;
    if (!sig?.public_key || !sig.value) {
      setVerifyMsg({ ok: false, text: "Receipt has no Ed25519 signature block." });
      return;
    }
    try {
      const pubBytes = Uint8Array.from(
        (sig.public_key.match(/.{1,2}/g) ?? []).map((b) => parseInt(b, 16))
      );
      const sigBytes = Uint8Array.from(
        (sig.value.match(/.{1,2}/g) ?? []).map((b) => parseInt(b, 16))
      );
      const key = await crypto.subtle.importKey("raw", pubBytes, "Ed25519", false, ["verify"]);
      const data = new TextEncoder().encode(canonicalString(active));
      const ok = await crypto.subtle.verify("Ed25519", key, sigBytes, data);
      setVerifyMsg({
        ok,
        text: ok
          ? "✓ Signature matches. Run biaslens verify offline to also recompute statistics."
          : "✕ Signature verification failed. Receipt was modified after signing.",
      });
    } catch {
      setVerifyMsg({
        ok: false,
        text: "Browser WebCrypto Ed25519 unavailable; run `biaslens verify` in CLI.",
      });
    }
  }

  return (
    <section aria-labelledby="rec-h1">
      <h1 id="rec-h1" className="text-3xl font-bold mb-1">
        Signed receipt
      </h1>
      <p className="mb-3">
        A signature proves the file was not changed after signing, not that the model behaved that
        way on live reruns.
      </p>

      <div className="flex flex-wrap gap-3 items-center my-3">
        <button
          type="button"
          disabled={!active}
          onClick={() => void handleVerify()}
          className="bg-[#2743d6] border border-[#2743d6] text-white font-bold px-4 py-1.5 rounded-[3px] disabled:opacity-50"
        >
          Verify signature
        </button>
        <button
          type="button"
          disabled={!active}
          onClick={handleDownload}
          className="bg-white border border-[#14213d] px-4 py-1.5 rounded-[3px] disabled:opacity-50"
        >
          Download receipt
        </button>
        <label className="bg-white border border-[#14213d] px-4 py-1.5 rounded-[3px] cursor-pointer">
          Upload receipt to verify
          <input type="file" accept="application/json" onChange={handleUpload} className="sr-only" />
        </label>
      </div>

      {verifyMsg && (
        <p
          aria-live="polite"
          className={`font-bold mb-3 ${verifyMsg.ok ? "text-[#1c6a43]" : "text-[#a8231b]"}`}
        >
          {verifyMsg.text}
        </p>
      )}

      {active ? (
        <pre
          tabIndex={0}
          className="mono text-xs bg-white border border-[#c5cdda] p-4 overflow-auto max-h-[340px] rounded-[3px]"
        >
          {JSON.stringify(active, null, 2)}
        </pre>
      ) : (
        <p className="text-[#4d5a75]">No receipt loaded yet.</p>
      )}
    </section>
  );
}
