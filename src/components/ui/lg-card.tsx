import * as React from "react";
import { cn } from "@/lib/utils";

interface LgCardProps extends React.HTMLAttributes<HTMLDivElement> {
  padded?: boolean;
}

export const LgCard = React.forwardRef<HTMLDivElement, LgCardProps>(
  ({ padded = true, className, style, children, ...rest }, ref) => {
    return (
      <div
        ref={ref}
        {...rest}
        className={cn("surface", className)}
        style={{ padding: padded ? 24 : 0, ...style }}
      >
        {children}
      </div>
    );
  }
);
LgCard.displayName = "LgCard";
