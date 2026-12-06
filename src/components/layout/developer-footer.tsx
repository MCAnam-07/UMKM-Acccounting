import { GitBranch, Info, Mail } from "lucide-react";
import Link from "next/link";
import { APP_IDENTITY, DEVELOPER_IDENTITY } from "@/lib/constants/developer";

export function DeveloperFooter({ compact = false }: { compact?: boolean }) {
  return (
    <footer className="no-print border-t border-slate-200/80 bg-white/80 px-4 py-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <span className="font-semibold text-slate-900 dark:text-slate-200">
            {APP_IDENTITY.name}
          </span>{" "}
          <span className="text-slate-400">|</span>{" "}
          <span>{DEVELOPER_IDENTITY.attributionText}</span>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <a
            href={DEVELOPER_IDENTITY.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:text-sky-700 dark:text-slate-300 dark:hover:text-sky-400"
          >
            <GitBranch className="h-3.5 w-3.5" />
            <span>GitHub: {DEVELOPER_IDENTITY.githubUsername}</span>
          </a>

          <a
            href={DEVELOPER_IDENTITY.mailtoUrl}
            className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:text-sky-700 dark:text-slate-300 dark:hover:text-sky-400"
          >
            <Mail className="h-3.5 w-3.5" />
            <span>Email: {DEVELOPER_IDENTITY.email}</span>
          </a>

          {!compact && (
            <Link
              href="/tentang"
              className="inline-flex items-center gap-1 font-medium text-sky-700 hover:underline dark:text-sky-400"
            >
              <Info className="h-3.5 w-3.5" />
              <span>Tentang Aplikasi</span>
            </Link>
          )}
        </div>
      </div>
    </footer>
  );
}
