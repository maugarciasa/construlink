import "server-only";

import type { Db } from "@/modules/shared/result";
import { listMembers, listPendingInvites } from "@/modules/sharing/service";
import { listPublicLinks } from "@/modules/transparency/service";
import { WorkSettings } from "./work-settings";

/** Only rendered after the page validates owner access; settings cannot delay financial content. */
export async function WorkSettingsSection({ db, work }: {
  db: Db;
  work: { id: string; name: string; status: string; expected_end_on: string | null };
}) {
  const [members, invites, publicLinks] = await Promise.all([
    listMembers(db, work.id),
    listPendingInvites(db, work.id),
    listPublicLinks(db, work.id),
  ]);
  return (
    <WorkSettings
      archived={work.status === "archived"}
      expectedEndOn={work.expected_end_on}
      invites={invites.ok ? invites.data : []}
      members={members.ok ? members.data : []}
      name={work.name}
      publicLinks={publicLinks.ok ? publicLinks.data : []}
      workId={work.id}
    />
  );
}
