"use client";

import { useRouter } from "next/navigation";

export function WorkSelector({
  selectedId,
  works,
}: {
  selectedId: string;
  works: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  return (
    <label className="grid max-w-md gap-1" htmlFor="selected-work">
      <span>Obra selecionada</span>
      <select
        className="rounded border px-3 py-2"
        id="selected-work"
        value={selectedId}
        onChange={(event) => router.push(`/configuracoes?workId=${encodeURIComponent(event.currentTarget.value)}`)}
      >
        {works.map((work) => <option key={work.id} value={work.id}>{work.name}</option>)}
      </select>
    </label>
  );
}
