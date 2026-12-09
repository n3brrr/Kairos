import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import "./ui.css";

type Tone = "ok" | "error";
interface Item {
  id: number;
  message: string;
  tone: Tone;
  leaving: boolean;
}

const SHOW_MS = 3200;
const LEAVE_MS = 200;

const Context = createContext<{ show(message: string, tone: Tone): void }>({
  show: () => undefined,
});

/** Say what just happened, after the server confirmed it. Without a provider it says nothing. */
export const useToast = () => useContext(Context);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const next = useRef(0);

  const show = useCallback((message: string, tone: Tone) => {
    next.current += 1;
    const id = next.current;
    setItems((current) => [...current, { id, message, tone, leaving: false }]);
    setTimeout(() => {
      setItems((current) =>
        current.map((item) => (item.id === id ? { ...item, leaving: true } : item)),
      );
      setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), LEAVE_MS);
    }, SHOW_MS);
  }, []);

  const value = useMemo(() => ({ show }), [show]);
  return (
    <Context.Provider value={value}>
      {children}
      {/* Mounted before anything is said: a live region made together with its text is not read. */}
      <div className="toasts" role="status">
        {items.map((item) => (
          <div key={item.id} className={item.leaving ? "toast out" : "toast"}>
            <span className={`sd toast-${item.tone}`} aria-hidden="true" />
            {item.message}
          </div>
        ))}
      </div>
    </Context.Provider>
  );
}
