import type { ReactNode } from "react";

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line-bright px-6 py-12 text-center">
      {icon && <div className="mb-3 grid size-12 place-items-center rounded-2xl border border-volt/30 bg-volt/10 text-volt-bright">{icon}</div>}
      <p className="font-display font-semibold text-silver-bright">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-silver-dim">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
