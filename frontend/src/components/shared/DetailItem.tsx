import type { ReactNode } from "react";

// One label and value inside a <dl>. A missing value reads "Not mentioned".
export function DetailItem({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const missing = children === null || children === undefined;
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={missing ? "text-muted-foreground" : "font-medium"}>
        {missing ? "Not mentioned" : children}
      </dd>
    </div>
  );
}
