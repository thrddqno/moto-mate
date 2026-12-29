import {
  useEffect,
  useState,
  useRef,
  Children,
  isValidElement,
  type ReactNode,
  type ReactElement,
  type SelectHTMLAttributes,
} from "react";
import { Drawer } from "vaul";
import { AlertTriangle, Clock, CheckCircle, PauseCircle } from "lucide-react";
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
export function Empty({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-3 p-5 text-center">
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
      className="flex items-center justify-between gap-3 rounded border border-destructive/40 p-4"
    >
      <p>{error.message}</p>
      <Button variant="outline" onClick={retry}>
        Retry
      </Button>
    </div>
  );
}
export function Loading() {
  return (
    <div role="status" aria-label="Loading" className="grid gap-3 p-4">
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
    </div>
  );
}
export function Overlay({
  title,
  close,
  children,
  side = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  side?: boolean;
}) {
  const [mobile, setMobile] = useState(
    matchMedia("(max-width: 767px)").matches,
  );
  const focus = useRef(document.activeElement as HTMLElement | null);
  useEffect(() => {
    const m = matchMedia("(max-width: 767px)");
    const f = () => setMobile(m.matches);
    m.addEventListener("change", f);
    const original = focus.current;
    return () => {
      m.removeEventListener("change", f);
      original?.focus();
    };
  }, []);
  if (mobile)
    return (
      <Drawer.Root open onOpenChange={(v) => !v && close()}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-foreground/30" />
          {/* Scrolls inside, because the drawer pads itself with a tall filler that must not be scrollable. */}
          <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 flex max-h-[calc(100dvh-24px-var(--safe-area-inset-top,env(safe-area-inset-top)))] flex-col rounded-t-xl border bg-card">
            <div className="min-h-0 overflow-y-auto p-5 pb-[max(20px,var(--safe-area-inset-bottom,env(safe-area-inset-bottom)))]">
              <div className="mb-4 flex items-center justify-between">
                <Drawer.Title className="text-lg font-semibold">
                  {title}
                </Drawer.Title>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Close"
                  onClick={close}
                >
                  ×
                </Button>
              </div>
              <Drawer.Description className="sr-only">
                {title} form
              </Drawer.Description>
              {children}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    );
  if (side)
    return (
      <Sheet open onOpenChange={(v) => !v && close()}>
        <SheetContent className="overflow-y-auto p-5">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription className="sr-only">{title} form</SheetDescription>
          {children}
        </SheetContent>
      </Sheet>
    );
  return (
    <Dialog open onOpenChange={(v) => !v && close()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto border bg-card shadow-none sm:max-w-lg">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="sr-only">{title} form</DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}
export function Confirm({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  pending = false,
  error,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description: string;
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
          <Button type="button" disabled={pending} onClick={onConfirm}>
            {pending ? "Saving…" : "Confirm"}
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
