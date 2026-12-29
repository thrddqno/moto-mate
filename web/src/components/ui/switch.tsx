import * as React from "react";
import { cn } from "cn";
import { Switch as SwitchPrimitive } from "radix-ui";

function Switch({
  className,
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "peer inline-flex h-8 w-13 shrink-0 items-center rounded-full border-2 border-input bg-secondary p-0.5 transition-colors data-[state=checked]:border-brand data-[state=checked]:bg-brand disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="block size-5 rounded-full bg-muted-foreground transition-[translate,scale,background-color] duration-200 data-[state=checked]:translate-x-5.5 data-[state=checked]:scale-115 data-[state=checked]:bg-brand-foreground"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
