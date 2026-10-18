import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../../src/types/database.generated";
import { getLocalCredentials } from "../helpers/scenario";
import { deleteAccount } from "@/modules/account/service";

// Administrative credentials are used only by the existing loopback-only test
// harness for fixture creation/cleanup, never by account application code.
describe("account deletion with real Auth and Storage", () => {
  const password = `Account-${randomUUID()}aA1!`;
  const email = `account-${randomUUID()}@example.test`;
  const local = getLocalCredentials();
  const options = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };
  const admin = createClient<Database>(local.url, local.secretKey, options);
  const client = createClient<Database>(local.url, local.publishableKey, options);
  let userId: string;
  let path: string;

  beforeAll(async () => {
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (created.error) throw created.error;
    userId = created.data.user.id;
    const signed = await client.auth.signInWithPassword({ email, password });
    if (signed.error) throw signed.error;
    const work = await client.from("works").insert({ owner_id: userId, name: "Account cleanup" }).select("id").single();
    if (work.error) throw work.error;
    path = `${userId}/${work.data.id}/account.pdf`;
    const upload = await client.storage.from("work-files").upload(path, new TextEncoder().encode("%PDF-1.4\n%%EOF"), { contentType: "application/pdf" });
    if (upload.error) throw upload.error;
    const file = await client.from("work_files").insert({ owner_id: userId, work_id: work.data.id, kind: "document", doc_type: "outro", title: "Account", storage_path: path, mime_type: "application/pdf", size_bytes: 14 });
    if (file.error) throw file.error;
  });
  afterAll(async () => {
    if (path) await admin.storage.from("work-files").remove([path]);
    if (userId) await admin.auth.admin.deleteUser(userId);
  });

  it("direct RPC cannot skip Storage even with fresh password AMR", async () => {
    const result = await client.rpc("delete_my_account");
    expect(result.error?.code).toBe("42501");
    expect((await client.from("work_files").select("storage_path")).data).toEqual([{ storage_path: path }]);
  });

  it("password reauthentication cleans work-files and nested orphan thumbnails then deletes account without an admin client", async () => {
    const orphanPath = `${userId}/orphan/nested/photo.jpg.thumb.webp`;
    const orphan = await client.storage.from("receipts").upload(orphanPath, new Uint8Array([1]), { contentType: "image/webp" });
    if (orphan.error) throw orphan.error;
    expect(await deleteAccount(client, userId, email, password)).toEqual({ ok: true, data: undefined });
    expect((await admin.storage.from("work-files").list(path.substring(0, path.lastIndexOf("/")))).data).toEqual([]);
    expect((await admin.storage.from("receipts").list(`${userId}/orphan/nested`)).data).toEqual([]);
    expect((await admin.auth.admin.getUserById(userId)).error).not.toBeNull();
  });
});
