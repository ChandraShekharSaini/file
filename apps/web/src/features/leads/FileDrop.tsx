import { FileText, Trash2, UploadCloud } from "lucide-react";
import { useId, useState } from "react";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import type { LeadFile } from "../../types/api";

export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const MAX_FILES = 5;
const ACCEPT = "application/pdf,image/jpeg,image/png";

export const uploadDrawing = async (leadId: string, file: File) =>
  (await api.post<{ data: LeadFile }>(`/leads/${leadId}/files`, file,
    { params: { filename: file.name }, headers: { "Content-Type": file.type || "application/octet-stream" } })).data.data;

export const fileSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** Click or drag-and-drop for project drawings. Files that are too big or the wrong type are refused here with a reason. */
export function FileDrop({ onFiles, room, busy }: { onFiles(files: File[]): void; room: number; busy?: boolean }) {
  const uid = useId();
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const take = (list: FileList | null) => {
    const all = [...(list ?? [])];
    const ok = all.filter((f) => ACCEPT.split(",").includes(f.type) && f.size <= MAX_FILE_BYTES);
    setError(ok.length < all.length ? "Only PDF, JPG or PNG up to 4 MB. For anything else, share a link."
      : ok.length > room ? `You can attach ${MAX_FILES} files at most.` : "");
    if (ok.length) onFiles(ok.slice(0, room));
  };
  const full = room <= 0;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={uid} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!full && !busy) take(e.dataTransfer.files); }}
        className={cn("flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed p-4 text-center transition-colors focus-within:border-brand",
          over ? "border-brand bg-tint" : "border-line bg-ground hover:border-field", (full || busy) && "cursor-not-allowed opacity-60")}>
        <UploadCloud className="size-5 text-muted-foreground" aria-hidden />
        <span className="text-sm font-medium">{busy ? "Uploading…" : "Upload or drop project drawings"}</span>
        <span className="text-xs text-muted-foreground">PDF, JPG or PNG, up to 4 MB each</span>
        <input id={uid} type="file" multiple accept={ACCEPT} disabled={full || busy} className="sr-only"
          onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
      </label>
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
    </div>
  );
}

export const FileRow = ({ name, size, href, onRemove }: { name: string; size: number; href?: string; onRemove?(): void }) => (
  <li className="flex items-center gap-3 rounded-xl border border-line bg-card px-3 py-2 text-sm">
    <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    {href ? <a className="link min-w-0 flex-1 truncate" href={href} download={name}>{name}</a> : <span className="min-w-0 flex-1 truncate">{name}</span>}
    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{fileSize(size)}</span>
    {onRemove && <button type="button" onClick={onRemove} aria-label={`Remove ${name}`} className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-ground hover:text-danger"><Trash2 className="size-4" aria-hidden /></button>}
  </li>
);
