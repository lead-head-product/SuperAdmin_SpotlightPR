export function StatusBadge({ status }: { status: string }) {
  const cls =
    status === "published" ? "badge-published" : status === "ready" ? "badge-ready" : "badge-draft";
  return <span className={`badge ${cls}`}>{status}</span>;
}
