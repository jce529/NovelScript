"use client"

import { Switch as SwitchPrimitive } from "@base-ui/react/switch"

import { cn } from "@/lib/utils"

/**
 * Base UI Switch(role="switch" + aria-checked). 시각 트랙은 48x28px, 루트는 44px 높이 히트 영역을 확보한다.
 */
function Switch({
  className,
  ...props
}: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "group/switch relative inline-flex h-11 w-12 shrink-0 cursor-pointer items-center rounded-full outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-disabled:cursor-not-allowed data-disabled:opacity-50",
        className
      )}
      {...props}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-1/2 h-7 -translate-y-1/2 rounded-full border border-border bg-input transition-colors motion-reduce:transition-none group-data-checked/switch:border-transparent group-data-checked/switch:bg-primary"
      />
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none relative ml-1 block size-5 rounded-full bg-background shadow-sm transition-transform motion-reduce:transition-none data-checked:translate-x-5"
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
