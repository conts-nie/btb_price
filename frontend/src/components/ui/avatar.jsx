import { cn } from "@/lib/utils";

export function Avatar({ className, ...props }) {
  return (
    <span
      className={cn(
        "relative flex h-16 w-16 shrink-0 overflow-hidden rounded-full border border-zinc-200 bg-zinc-100",
        className
      )}
      {...props}
    />
  );
}

export function AvatarImage({ className, alt = "", ...props }) {
  return (
    <img
      alt={alt}
      className={cn("aspect-square h-full w-full object-cover", className)}
      {...props}
    />
  );
}

export function AvatarFallback({ className, ...props }) {
  return (
    <span
      className={cn(
        "flex h-full w-full items-center justify-center rounded-full bg-zinc-100 text-lg font-semibold uppercase text-zinc-700",
        className
      )}
      {...props}
    />
  );
}
