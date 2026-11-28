import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Horizontally scrollable table that stays usable on phones. */
export function AdminTable({ head, children, testId }: { head: string[]; children: ReactNode; testId?: string }) {
  return (
    <div className="-mx-1 overflow-x-auto px-1">
      <table className="w-full min-w-[720px] text-sm" data-testid={testId}>
        <thead>
          <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-silver-mute">
            {head.map((h, i) => (
              <th key={h} className={cn("py-3 font-medium", i === 0 ? "pr-3" : "px-3", i === head.length - 1 && "text-right")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Td({ children, className, first, last }: { children: ReactNode; className?: string; first?: boolean; last?: boolean }) {
  return <td className={cn("py-3 align-middle", first ? "pr-3" : "px-3", last && "text-right", className)}>{children}</td>;
}

export function Pager({ page, pages, href }: { page: number; pages: number; href: (p: number) => string }) {
  if (pages <= 1) return null;
  return (
    <div className="mt-5 flex items-center justify-between text-sm">
      <span className="text-silver-mute">
        Page {page} of {pages}
      </span>
      <div className="flex gap-2">
        {page > 1 && (
          <a href={href(page - 1)} className="rounded-lg border border-line-bright px-3 py-1.5 text-silver hover:border-volt/60">
            Previous
          </a>
        )}
        {page < pages && (
          <a href={href(page + 1)} className="rounded-lg border border-line-bright px-3 py-1.5 text-silver hover:border-volt/60">
            Next
          </a>
        )}
      </div>
    </div>
  );
}
