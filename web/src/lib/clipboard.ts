import { toast } from "sonner";

/** Copies and says how it went. The clipboard is missing on plain HTTP and can be refused. */
export async function copyText(text: string | undefined, name: string) {
  try {
    if (!text || !navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
    await navigator.clipboard.writeText(text);
    toast.success(`${name} copied`);
  } catch {
    toast.error(`Could not copy ${name.charAt(0).toLowerCase()}${name.slice(1)}`);
  }
}
