import { MeetingWorkspace } from "@/features/meeting-analysis/components/MeetingWorkspace";
import { getMaxTranscriptLength } from "@/lib/server/config";

// Демо-страница использует те же компоненты, но не запускает реальные AI-запросы.
export const dynamic = "force-dynamic";

export default function DemoPage() {
  const maxTranscriptLength = getMaxTranscriptLength();

  return <MeetingWorkspace maxTranscriptLength={maxTranscriptLength} mode="demo" />;
}
