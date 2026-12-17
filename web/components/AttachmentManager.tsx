"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { apiGet, apiPost, apiDelete, apiUpload, attachmentUrl } from "@/lib/api";
import type { Attachment } from "@/lib/types";

interface Props {
  nodeId: string;
  projectId: string;
}

const KIND_ICONS: Record<string, string> = {
  image: "🖼",
  pdf: "📄",
  text: "📝",
  file: "📎",
  link: "🔗",
};

const KIND_COLORS: Record<string, string> = {
  image: "#f472b6",
  pdf: "#f87171",
  text: "#22d3ee",
  file: "#8b8ba3",
  link: "#7c9bf5",
};

function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AttachmentManager({ nodeId, projectId }: Props) {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [showLinkInput, setShowLinkInput] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    apiGet<Attachment[]>(`/api/attachments/nodes/${nodeId}/attachments`)
      .then(setAttachments)
      .catch(() => setAttachments([]));
  }, [nodeId]);

  useEffect(() => {
    load();
  }, [load]);

  const uploadFiles = async (files: FileList | File[]) => {
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        await apiUpload(`/api/attachments/nodes/${nodeId}/attachments`, file);
      }
      load();
    } catch (e) {
      console.error("Upload failed:", e);
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      if (e.dataTransfer.files.length > 0) {
        uploadFiles(e.dataTransfer.files);
      }
    },
    [nodeId]
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  }, []);

  const handleDragLeave = useCallback(() => setDragOver(false), []);

  const addLink = async () => {
    const url = linkUrl.trim();
    if (!url) return;
    try {
      await apiPost("/api/attachments/links", {
        node_id: nodeId,
        project_id: projectId,
        url,
        title: linkTitle.trim() || url,
      });
      setLinkUrl("");
      setLinkTitle("");
      setShowLinkInput(false);
      load();
    } catch (e) {
      console.error("Add link failed:", e);
    }
  };

  const remove = async (att: Attachment) => {
    try {
      await apiDelete(`/api/attachments/${att.id}`);
      load();
    } catch (e) {
      console.error("Delete failed:", e);
    }
  };

  const files = attachments.filter((a) => a.kind !== "link");
  const links = attachments.filter((a) => a.kind === "link");

  return (
    <div className="space-y-2">
      {/* Drop zone */}
      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={() => fileInputRef.current?.click()}
        className={`relative cursor-pointer rounded-xl border-2 border-dashed p-3 text-center transition-colors ${
          dragOver
            ? "border-[#7c6cf0] bg-[#7c6cf0]/10"
            : "border-white/10 hover:border-white/20 hover:bg-white/[0.02]"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => e.target.files && uploadFiles(e.target.files)}
        />
        {uploading ? (
          <div className="flex items-center justify-center gap-2 text-[12px] text-[#8b8ba3]">
            <span className="shimmer h-3 w-3 rounded-full" />
            Uploading…
          </div>
        ) : (
          <div className="text-[12px] text-[#8b8ba3]">
            <span className="font-semibold text-[#a78bfa]">Drop files here</span> or click to browse
            <div className="mt-1 text-[10px] text-[#6b6b85]">
              Images, PDFs, text files, any file up to 50 MB
            </div>
          </div>
        )}
      </div>

      {/* Add link button */}
      {!showLinkInput ? (
        <button
          onClick={() => setShowLinkInput(true)}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-white/10 py-1.5 text-[11px] text-[#7c9bf5] hover:border-[#7c9bf5]/40 hover:bg-[#7c9bf5]/5 transition-colors"
        >
          + Add link
        </button>
      ) : (
        <div className="space-y-1.5 rounded-xl border border-white/[0.06] bg-white/[0.02] p-2">
          <input
            className="w-full rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[12px] text-white placeholder:text-[#6b6b85] outline-none focus:border-[#7c6cf0]/50"
            placeholder="https://…"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addLink()}
            autoFocus
          />
          <input
            className="w-full rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-white placeholder:text-[#6b6b85] outline-none focus:border-[#7c6cf0]/50"
            placeholder="Title (optional)"
            value={linkTitle}
            onChange={(e) => setLinkTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addLink()}
          />
          <div className="flex gap-1.5">
            <button className="btn flex-1 !py-1 text-[11px]" onClick={addLink}>
              Add
            </button>
            <button
              className="btn !py-1 text-[11px] text-[#8b8ba3]"
              onClick={() => {
                setShowLinkInput(false);
                setLinkUrl("");
                setLinkTitle("");
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* File attachments */}
      {files.length > 0 && (
        <div className="space-y-1">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8b8ba3]">
            Files ({files.length})
          </div>
          <AnimatePresence>
            {files.map((att) => (
              <motion.div
                key={att.id}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: -8 }}
                className="group flex items-center gap-2 rounded-lg border border-white/[0.05] bg-white/[0.02] px-2.5 py-2 hover:bg-white/[0.04]"
              >
                {/* Image preview */}
                {att.kind === "image" ? (
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-md border border-white/10">
                    <img
                      src={attachmentUrl(att.id)}
                      alt={att.filename}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  </div>
                ) : (
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[14px]"
                    style={{ background: `${KIND_COLORS[att.kind]}15`, color: KIND_COLORS[att.kind] }}
                  >
                    {KIND_ICONS[att.kind]}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <a
                    href={attachmentUrl(att.id)}
                    target="_blank"
                    rel="noreferrer"
                    className="block truncate text-[12px] font-medium text-[#e8e8f0] hover:text-white hover:underline"
                  >
                    {att.filename}
                  </a>
                  <div className="text-[10px] text-[#6b6b85]">
                    {humanSize(att.size_bytes)} · {att.mime_type.split("/").pop()?.toUpperCase() ?? att.kind}
                  </div>
                </div>
                <button
                  className="text-[#6b6b85] opacity-0 transition-opacity hover:text-red-400 group-hover:opacity-100"
                  onClick={() => remove(att)}
                  title="Remove"
                >
                  ✕
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Link attachments */}
      {links.length > 0 && (
        <div className="space-y-1">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8b8ba3]">
            Links ({links.length})
          </div>
          <AnimatePresence>
            {links.map((att) => (
              <motion.div
                key={att.id}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: -8 }}
                className="group flex items-center gap-2 rounded-lg border border-white/[0.05] bg-white/[0.02] px-2.5 py-2 hover:bg-white/[0.04]"
              >
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[14px]"
                  style={{ background: `${KIND_COLORS.link}15`, color: KIND_COLORS.link }}
                >
                  🔗
                </span>
                <div className="min-w-0 flex-1">
                  <a
                    href={att.url ?? "#"}
                    target="_blank"
                    rel="noreferrer"
                    className="block truncate text-[12px] text-[#7c9bf5] hover:underline"
                  >
                    {att.filename}
                  </a>
                </div>
                <button
                  className="text-[#6b6b85] opacity-0 transition-opacity hover:text-red-400 group-hover:opacity-100"
                  onClick={() => remove(att)}
                  title="Remove"
                >
                  ✕
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}

      {attachments.length === 0 && !uploading && (
        <div className="py-2 text-center text-[11px] text-[#6b6b85]">
          No attachments yet — drop files or add links above.
        </div>
      )}
    </div>
  );
}
