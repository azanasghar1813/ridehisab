import { CheckCircle2, AlertCircle } from "lucide-react";

export interface ToastState {
  id: number;
  message: string;
  tone?: "success" | "error";
}

export function ToastBanner({ toast }: { toast: ToastState | null }) {
  if (!toast) return null;
  const isErr = toast.tone === "error";
  return (
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 lg:bottom-6 animate-[fadeIn_0.18s_ease-out]"
    >
      <div
        className={`flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-extrabold shadow-lg ${
          isErr ? "bg-[var(--loss)] text-white" : "bg-[var(--text)] text-[var(--surface)]"
        }`}
      >
        {isErr ? <AlertCircle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--hero-lime)]" />}
        <span className="whitespace-nowrap">{toast.message}</span>
      </div>
    </div>
  );
}
