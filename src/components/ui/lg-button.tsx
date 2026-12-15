"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import {
  ChevronRight,
  ArrowLeft,
  Search,
  Sparkles,
  Plus,
  Check,
  ChevronDown,
  Eye,
  FileText,
  Mail,
  Copy,
  Download,
  Link as LinkIcon,
  Filter,
  Trash2,
  Edit3,
  Bell,
  Settings,
  Bookmark,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  arrow: ChevronRight,
  arrowLeft: ArrowLeft,
  search: Search,
  sparkles: Sparkles,
  plus: Plus,
  check: Check,
  chevronDown: ChevronDown,
  eye: Eye,
  file: FileText,
  mail: Mail,
  copy: Copy,
  download: Download,
  link: LinkIcon,
  filter: Filter,
  trash: Trash2,
  edit: Edit3,
  bell: Bell,
  settings: Settings,
  bookmark: Bookmark,
};

export type LgIconName = keyof typeof ICONS;

type Variant = "primary" | "secondary" | "outline" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

interface LgButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  variant?: Variant;
  size?: Size;
  icon?: LgIconName;
  iconRight?: LgIconName;
  children?: React.ReactNode;
}

const sizeClass: Record<Size, string> = {
  sm: "h-7 px-2",
  md: "",
  lg: "h-10 px-4",
};

// The look lives in globals.css (.lg-btn), so a plain <a> or <button> elsewhere
// can wear exactly the same thing.
export const LgButton = React.forwardRef<HTMLButtonElement, LgButtonProps>(
  ({ variant = "primary", size = "md", icon, iconRight, children, className, ...rest }, ref) => {
    const IconL = icon ? ICONS[icon] : null;
    const IconR = iconRight ? ICONS[iconRight] : null;
    return (
      <button ref={ref} {...rest} className={cn("lg-btn", `lg-btn-${variant}`, sizeClass[size], className)}>
        {IconL && <IconL size={14} strokeWidth={1.75} />}
        {children}
        {IconR && <IconR size={14} strokeWidth={1.75} />}
      </button>
    );
  }
);
LgButton.displayName = "LgButton";
