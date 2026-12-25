import { GitBranch, Info, Mail } from "lucide-react";
import Link from "next/link";
import { APP_IDENTITY, DEVELOPER_IDENTITY } from "@/lib/constants/developer";
import { cn } from "@/lib/utils/format";

export function DeveloperFooter({
  compact = false,
  withMobileNavOffset = false,
}: {
  compact?: boolean;
  withMobileNavOffset?: boolean;
}) {
  return (
    <footer
      className={cn(
        "no-print border-t border-slate-200/80 bg-white/90 px-4 pt-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-400",
        withMobileNavOffset ? "pb-24 md:pb-4" : "pb-5",
      )}
    >
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-2.5 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 leading-relaxed">
          <span className="font-semibold text-slate-900 dark:text-slate-200">
            {APP_IDENTITY.name}
          </span>
          <span className="text-slate-400" aria-hidden="true">
            |
          </span>
          <span>{DEVELOPER_IDENTITY.attributionText}</span>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <a
            href={DEVELOPER_IDENTITY.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:text-sky-700 dark:text-slate-300 dark:hover:text-sky-400"
          >
            <GitBranch className="h-3.5 w-3.5 shrink-0" />
            <span>GitHub: {DEVELOPER_IDENTITY.githubUsername}</span>
          </a>

          <a
            href={DEVELOPER_IDENTITY.mailtoUrl}
            className="inline-flex items-center gap-1.5 break-all font-medium text-slate-700 hover:text-sky-700 dark:text-slate-300 dark:hover:text-sky-400"
          >
            <Mail className="h-3.5 w-3.5 shrink-0" />
            <span>Email: {DEVELOPER_IDENTITY.email}</span>
          </a>

          {!compact && (
            <Link
              href="/tentang"
              className="inline-flex items-center gap-1 font-medium text-sky-700 hover:underline dark:text-sky-400"
            >
              <Info className="h-3.5 w-3.5 shrink-0" />
              <span>Tentang Aplikasi</span>
            </Link>
          )}
        </div>
      </div>
    </footer>
  );
}
