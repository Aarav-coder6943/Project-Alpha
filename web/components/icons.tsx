import { NODE_TYPE_COLORS } from "@/lib/types";

const paths: Record<string, React.ReactNode> = {
  Task: <path d="M4 6.5 6.5 9 11 4" />,
  Idea: <path d="M9 17a4 4 0 0 0 6 0" />,
  Research: <circle cx="10.5" cy="10.5" r="4.5" />,
  Question: <circle cx="12" cy="12" r="8" />,
  Decision: <path d="M5 7c4-2 8-2 13 1M5 17c4-2 8-2 13 1" />,
  Image: <path d="M4 6v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2Zm4 1.5h.01M6.5 14.5l3-3 2.5 2.5 4-4" />,
  Document: <path d="M6 3h7l5 5v13H6zM13 3v5h5" />,
  Code: <path d="m8 8-4 4 4 4M16 8l4 4-4 4" />,
  Website: <circle cx="12" cy="12" r="8" />,
  "GitHub Repo": <path d="M5 8h14M9 8V5.5a2.5 2.5 0 0 1 2.5-2.5h1a2.5 2.5 0 0 1 2.5 2.5V8M5 8.5V18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5" />,
  Checklist: <path d="M6 4v4M9 2v4M4 2h4M3 5c0 1-.5 1.7-1 2M4 20v-5l-1.5-1M4 20l1.5-1.5" />,
  Goal: <circle cx="12" cy="12" r="7" />,
  Milestone: <path d="M6 3v18M6 3h9l-2 3 2 3H6" />,
  Risk: <path d="M12 3 2.5 20h19zM12 10v4M12 17.5h.01" />,
  Bug: <path d="M5 9h14M7 6.5 6 5M17 6.5 18 5M7.5 12H4.5M19.5 12h-3M12 5V3.5M12 5a4 4 0 0 1 4 4v4a4 4 0 0 1-8 0V9a4 4 0 0 1 4-4Z" />,
  Feature: <path d="M12 3.5 13.5 8 18 9.5 13.5 11 12 15.5 10.5 11 6 9.5 10.5 8zM18.5 14l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />,
  Prompt: <path d="M4 5h16M4 9h9M6 17l3 3 3-3M12 13H4" />,
  Agent: <path d="M12 3a2.5 2.5 0 0 0-2.5 2.5V7H7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2.5V5.5A2.5 2.5 0 0 0 12 3Zm-2.5 9.5h.01M14.5 12.5h.01M9.5 14.5a4 4 0 0 1 5 0" />,
};

export default function NodeIcon({ type, size = 16 }: { type: string; size?: number }) {
  const color = NODE_TYPE_COLORS[type] ?? "#8b8ba3";
  const body = paths[type] ?? paths.Task;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {body}
    </svg>
  );
}