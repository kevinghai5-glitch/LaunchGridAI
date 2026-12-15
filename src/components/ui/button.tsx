import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center whitespace-nowrap gap-1.5 rounded text-sm font-medium transition-colors active:scale-[.98] disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "bg-lg-accent text-lg-accent-text hover:bg-lg-accent-hover",
        destructive:
          "bg-destructive text-destructive-foreground hover:brightness-110",
        outline:
          "border border-lg-line bg-transparent text-lg-text-3 hover:border-lg-line-bright hover:text-lg-text",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[var(--soft-hover)]",
        ghost: "text-lg-text-3 hover:text-lg-text",
        link: "text-primary underline-offset-4 hover:underline",
        blue: "bg-lg-accent text-lg-accent-text hover:bg-lg-accent-hover",
        // `blue`/`blue-outline` are legacy NAMES; they are the primary and outline
        // buttons. Call sites still use them.
        "blue-outline":
          "border border-lg-line text-lg-text-3 hover:border-lg-line-bright hover:text-lg-text",
      },
      size: {
        default: "h-8 px-2.5",
        sm: "h-7 px-2",
        lg: "h-10 px-4",
        xl: "h-10 px-5",
        icon: "h-8 w-8",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
