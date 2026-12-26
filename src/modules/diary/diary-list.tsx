import { Badge, Card, CardContent } from "@/components/ui";
import { formatDateBR } from "@/lib/format";
import { thumbnailPath } from "@/modules/expenses/receipt-thumbnail";
import { EditDiaryEntry } from "./edit-diary-entry";
import { DeleteDiaryEntry } from "./delete-diary-entry";
import type { DiaryEntry } from "./service";

const WEATHER: Record<string, string> = { sol: "Sol", nublado: "Nublado", chuva: "Chuva", outro: "Outro" };

/** Server Component: `urls` vem de signedWorkFileUrls, pedido só para os caminhos que a RLS deixou o usuário ler. */
export function DiaryList({ workId, entries, urls, today, canManage }: { workId: string; entries: DiaryEntry[]; urls: Record<string, string>; today: string; canManage: boolean }) {
  return (
    <ul className="grid gap-3">
      {entries.map((entry) => {
        const date = formatDateBR(entry.entryOn);
        const short = date.slice(0, 5);
        return (
          <li key={entry.id}>
            <Card>
              <CardContent>
                <div className="flex items-start justify-between gap-3">
                  <div className="grid gap-1.5">
                    <h2 className="ui-card-title">{date}</h2>
                    <div className="flex flex-wrap gap-1.5">
                      {entry.weather ? <Badge variant="outline">{WEATHER[entry.weather] ?? entry.weather}</Badge> : null}
                      {entry.workers !== null ? <Badge variant="outline">{entry.workers} {entry.workers === 1 ? "pessoa" : "pessoas"}</Badge> : null}
                      {entry.progressPct !== null ? <Badge variant="outline">Andamento {entry.progressPct}%</Badge> : null}
                    </div>
                  </div>
                  {canManage ? <DeleteDiaryEntry date={date} id={entry.id} workId={workId} /> : null}
                </div>
                <p className="mt-2 whitespace-pre-wrap break-words text-base">{entry.note}</p>
                {entry.photos.length ? (
                  <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {entry.photos.map((photo) => urls[photo.path] ? (
                      <li key={photo.id}>
                        <a aria-label={`Foto do diário de ${short} (abre em nova aba)`} href={urls[photo.path]} rel="noreferrer" target="_blank">
                          {/* URL assinada e de curta duração: next/image não otimiza */}
                          {/* eslint-disable-next-line @next/next/no-img-element -- URL assinada privada e temporária; o otimizador do Next não serve */}
                          <img alt={`Foto do diário de ${short}`} className="aspect-square w-full rounded-lg object-cover" loading="lazy" src={urls[thumbnailPath(photo.path)] ?? urls[photo.path]} />
                        </a>
                      </li>
                    ) : null)}
                  </ul>
                ) : null}
                {canManage ? <EditDiaryEntry date={date} entry={entry} today={today} workId={workId} /> : null}
              </CardContent>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
