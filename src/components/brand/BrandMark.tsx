import { cn } from "@/lib/shared/cn";

/** Небольшой собственный знак MeetingBrief: лист-протокол с отметкой о выполнении. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      aria-hidden="true"
      focusable="false"
      className={cn("h-10 w-10 shrink-0", className)}
    >
      <rect x="1" y="1" width="34" height="34" rx="9" fill="#1c4a38" />
      <path d="M9.5 12.5h17M9.5 17.5h11" stroke="#f3efe5" strokeWidth="2.2" strokeLinecap="round" />
      <path
        d="M15.5 23.4l3 3 6-6.6"
        stroke="#cfe0d5"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}
