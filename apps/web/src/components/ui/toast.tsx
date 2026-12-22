import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { Alert } from "./alert";

interface T { id: number; kind: "success" | "error"; text: string }
const Ctx = createContext<{ success(t: string): void; error(t: string): void }>(null!);
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<T[]>([]);
  const dismiss = (id: number) => setItems((x) => x.filter((i) => i.id !== id));
  const push = useCallback((kind: T["kind"], text: string) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, kind, text }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 5000);
  }, []);
  return (
    <Ctx.Provider value={{ success: (t) => push("success", t), error: (t) => push("error", t) }}>
      {children}
      {/* Top-centre on phones (clear of the thumb), bottom-right from 768px. */}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-60 flex flex-col items-center gap-2 px-3 md:inset-x-auto md:top-auto md:right-4 md:bottom-4 md:items-end" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="toast-in pointer-events-auto w-[min(24rem,100vw-1.5rem)] rounded-xl bg-card shadow-lg">
            <Alert tone={t.kind} onDismiss={() => dismiss(t.id)}>{t.text}</Alert>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
