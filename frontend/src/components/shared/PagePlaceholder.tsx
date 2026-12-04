export function PagePlaceholder({ title }: { title: string }) {
  return (
    <div className="mx-auto max-w-6xl px-10 py-8">
      <h1 className="text-[26px] font-semibold tracking-tight">{title}</h1>
    </div>
  );
}
