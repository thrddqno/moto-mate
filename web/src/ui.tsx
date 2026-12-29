import {
  useEffect,
  useRef,
  useState,
  Children,
  isValidElement,
  type ReactNode,
  type ReactElement,
  type SelectHTMLAttributes,
} from "react";
import { Drawer } from "vaul";
import {
  AlertTriangle,
  Clock,
  CheckCircle,
  PauseCircle,
  X,
  type LucideIcon,
} from "lucide-react";
import { usePhone } from "./use-phone";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "./components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from "./components/ui/sheet";
import { Button } from "./components/ui/button";
import { Badge } from "./components/ui/badge";
import { Skeleton } from "./components/ui/skeleton";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  SelectGroup,
  SelectLabel,
} from "./components/ui/select";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "./components/ui/alert-dialog";
export function Status({ value }: { value: string }) {
  const [Icon, label, color] =
    value === "OVERDUE"
      ? [AlertTriangle, "Overdue", "text-overdue"]
      : value === "DUE_SOON"
        ? [Clock, "Due soon", "text-soon"]
        : value === "UPCOMING"
          ? [CheckCircle, "On track", "text-track"]
          : [PauseCircle, "Paused", "text-paused"];
  return (
    <Badge
      variant="outline"
      className={
        "gap-1 border-transparent px-0 text-[13px] font-medium " + color
      }
    >
      <Icon size={14} />
      {label}
    </Badge>
  );
}
/** A titled part of a phone page or of the settings. */
export function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mt-7 min-w-0">
      <div className="mb-2 flex min-h-11 items-center justify-between gap-2 px-1">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
/** Rows that read as one block: round outside, nearly square between. */
export const Rows = ({ children }: { children: ReactNode }) => (
  <ul className="grid grid-cols-1 gap-0.5 overflow-hidden rounded-3xl *:overflow-hidden *:rounded-md">
    {children}
  </ul>
);
export function Empty({
  icon: Icon,
  children,
  action,
}: {
  /** Shown on phones. */
  icon?: LucideIcon;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-3 p-5 text-center max-md:flex-col">
      {Icon && (
        <span className="flex size-14 items-center justify-center rounded-full bg-secondary text-primary md:hidden">
          <Icon className="size-6" />
        </span>
      )}
      <p>{children}</p>
      {action}
    </div>
  );
}
export function ErrorState({
  error,
  retry,
}: {
  error: Error;
  retry: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 p-4 max-md:rounded-3xl"
    >
      <p>{error.message}</p>
      {/* Inside a form, a button without a type would also submit it. */}
      <Button type="button" variant="outline" onClick={retry}>
        Retry
      </Button>
    </div>
  );
}
export function Loading() {
  return (
    <div role="status" aria-label="Loading" className="grid gap-3 md:p-4">
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
    </div>
  );
}
const sheetExit = 300;
export function Overlay({
  title,
  close,
  children,
  side = false,
}: {
  title: string;
  close: () => void;
  /** Receives the way to close it, which on phones first slides the sheet out. */
  children: (close: () => void) => ReactNode;
  side?: boolean;
}) {
  const mobile = usePhone();
  const [leaving, leave] = useState(false);
  const closed = useRef(close);
  useEffect(() => {
    closed.current = close;
  });
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => closed.current(), sheetExit);
    return () => clearTimeout(timer);
  }, [leaving]);
  const focus = useRef(document.activeElement as HTMLElement | null);
  useEffect(() => {
    const original = focus.current;
    return () => original?.focus();
  }, []);
  if (mobile) {
    const slideOut = () => leave(true);
    return (
      <Drawer.Root open={!leaving} onOpenChange={(v) => !v && slideOut()}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-black/60" />
          {/* Scrolls inside, because the drawer pads itself with a tall filler that must not be scrollable. */}
          <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 flex max-h-[calc(100dvh-24px-var(--safe-top))] flex-col rounded-t-4xl bg-card outline-none">
            <Drawer.Handle className="mt-3 shrink-0 bg-input!" />
            <div className="min-h-0 overflow-y-auto px-5 pt-3 pb-[calc(20px+var(--safe-bottom))]">
              <div className="mb-4 flex items-center justify-between">
                <Drawer.Title className="text-2xl font-semibold">
                  {title}
                </Drawer.Title>
                <Button
                  variant="ghost"
                  size="icon"
                  className="-mr-3 size-12"
                  aria-label="Close"
                  onClick={slideOut}
                >
                  <X className="size-6" />
                </Button>
              </div>
              <Drawer.Description className="sr-only">
                {title} form
              </Drawer.Description>
              {children(slideOut)}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    );
  }
  if (side)
    return (
      <Sheet open onOpenChange={(v) => !v && close()}>
        <SheetContent className="overflow-y-auto p-5">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription className="sr-only">{title} form</SheetDescription>
          {children(close)}
        </SheetContent>
      </Sheet>
    );
  return (
    <Dialog open onOpenChange={(v) => !v && close()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto border bg-card shadow-none sm:max-w-lg">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="sr-only">{title} form</DialogDescription>
        {children(close)}
      </DialogContent>
    </Dialog>
  );
}
export function Confirm({
  open,
  onOpenChange,
  title,
  description,
  action,
  destructive = false,
  onConfirm,
  pending = false,
  error,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description: string;
  /** What confirming does, for its button. */
  action: string;
  destructive?: boolean;
  onConfirm: () => void;
  pending?: boolean;
  error?: Error | null;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="bg-card shadow-none">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p role="alert" className="text-destructive">
            {error.message}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button
            type="button"
            className={
              destructive
                ? "bg-destructive text-background hover:bg-destructive/90"
                : ""
            }
            disabled={pending}
            onClick={onConfirm}
          >
            {pending ? "Saving…" : action}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
type OptionProps = { value?: string; children?: ReactNode; label?: string };
export function FormSelect({
  children,
  value,
  defaultValue,
  onChange,
  name,
  required,
  "aria-label": ariaLabel,
}: SelectHTMLAttributes<HTMLSelectElement>) {
  const render = (nodes: ReactNode): ReactNode =>
    Children.map(nodes, (node) => {
      if (!isValidElement(node)) return null;
      const el = node as ReactElement<OptionProps>;
      if (el.type === "optgroup")
        return (
          <SelectGroup>
            <SelectLabel>{el.props.label}</SelectLabel>
            {render(el.props.children)}
          </SelectGroup>
        );
      const val = el.props.value ?? String(el.props.children);
      return (
        <SelectItem value={val || "__empty"}>{el.props.children}</SelectItem>
      );
    });
  return (
    <Select
      name={name}
      required={required}
      value={value === "" ? "__empty" : (value as string | undefined)}
      defaultValue={
        defaultValue === "" ? "__empty" : (defaultValue as string | undefined)
      }
      onValueChange={(v) =>
        onChange?.({
          target: { value: v === "__empty" ? "" : v },
        } as React.ChangeEvent<HTMLSelectElement>)
      }
    >
      <SelectTrigger aria-label={ariaLabel} className="w-full min-w-32 bg-card">
        <SelectValue placeholder="Choose…" />
      </SelectTrigger>
      <SelectContent>{render(children)}</SelectContent>
    </Select>
  );
}
