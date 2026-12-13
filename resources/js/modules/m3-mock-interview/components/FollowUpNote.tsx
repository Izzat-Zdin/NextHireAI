import { CornerDownRight } from "lucide-react"
import { cn } from "@/lib/utils"

/** The interviewer's follow-up question and the candidate's answer to it, shown under the main answer. */
export function FollowUpNote({ label, question, answer, className }: { label: string; question: string; answer: string; className?: string }) {
  return (
    <div className={cn("flex gap-2.5 rounded-xl border-l-2 border-primary/50 bg-muted/40 px-3.5 py-3 text-sm", className)}>
      <CornerDownRight className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className="text-xs font-semibold text-primary">{label}</p>
        <p className="mt-0.5 font-medium">{question}</p>
        <p className="mt-1.5 leading-relaxed">{answer}</p>
      </div>
    </div>
  )
}
