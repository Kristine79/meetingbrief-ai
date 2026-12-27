import { MeetingWorkspace } from "@/features/meeting-analysis/components/MeetingWorkspace";
import { getMaxTranscriptLength } from "@/lib/server/config";

// Страница читает MAX_TRANSCRIPT_LENGTH на сервере при каждом запросе,
// чтобы лимит из окружения совпадал с проверкой в API Route.
export const dynamic = "force-dynamic";

export default function HomePage() {
  const maxTranscriptLength = getMaxTranscriptLength();

  return <MeetingWorkspace maxTranscriptLength={maxTranscriptLength} mode="live" />;
}
