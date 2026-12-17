import { T } from "gt-react";
import { RotateCwIcon } from "lucide-react";
import { Button } from "../ui/button";

export function TaskFolderRetry({ retry }: { retry: () => void }) {
  return (
    <Button size="xs" variant="ghost" onClick={() => retry()}>
      <RotateCwIcon aria-hidden />
      <T>Retry workspace check</T>
    </Button>
  );
}
