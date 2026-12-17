"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

export interface MenuItem {
  label: string;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  /** keep the menu open after click (e.g. submenu navigation like "Add card…") */
  keepOpen?: boolean;
  onClick: (e: React.MouseEvent) => void;
}

export interface MenuSection {
  title?: string;
  items: MenuItem[];
}

interface Props {
  x: number;
  y: number;
  sections: MenuSection[];
  onClose: () => void;
}

export default function ContextMenu({ x, y, sections, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { innerWidth, innerHeight } = window;
    const rect = el.getBoundingClientRect();
    setPos({
      x: Math.min(x, innerWidth - rect.width - 12),
      y: Math.min(y, innerHeight - rect.height - 12),
    });
  }, [x, y]);

  useEffect(() => {
    const close = () => onClose();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", close);
    window.addEventListener("blur", close);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("blur", close);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      className="glass-strong fixed z-[110] min-w-[200px] rounded-xl p-1.5 shadow-2xl"
      style={{ left: pos.x, top: pos.y }}
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {sections.map((sec, si) => (
        <div key={si}>
          {si > 0 && <div className="mx-2 my-1 border-t border-white/[0.08]" />}
          {sec.title && (
            <div className="px-2 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#8b8ba3]">
              {sec.title}
            </div>
          )}
          {sec.items.map((item, ii) => (
            <button
              key={`${si}-${ii}`}
              disabled={item.disabled}
              onClick={(e) => {
                e.stopPropagation();
                if (!item.keepOpen) onClose();
                item.onClick(e);
              }}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                item.disabled
                  ? "cursor-not-allowed text-[#5a5a72]"
                  : item.danger
                    ? "text-red-300 hover:bg-red-500/15"
                    : "text-[#d5d5e8] hover:bg-white/[0.08]"
              }`}
            >
              <span className="flex-1">{item.label}</span>
              {item.hint && <span className="text-[10px] text-[#6b6b85]">{item.hint}</span>}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}