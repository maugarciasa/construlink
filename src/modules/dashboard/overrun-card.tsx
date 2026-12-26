import { TrendingUp } from "lucide-react";
import { Badge, Card, NumericText } from "@/components/ui";
import { formatBRL } from "@/lib/format";
import type { CategoryForecast } from "./overrun";

/** Categorias que podem passar do previsto no ritmo atual, as três piores. */
export const criticalForecasts = (forecasts: CategoryForecast[] | null) =>
  (forecasts ?? []).filter((f) => f.risk === "over" || f.risk === "watch").slice(0, 3);

export function OverrunCard({ forecasts }: { forecasts: CategoryForecast[] | null }) {
  const critical = criticalForecasts(forecasts);
  if (critical.length === 0) return null;

  return (
    <Card aria-labelledby="overrun-title" className="grid gap-3" role="region">
      <div className="flex items-center gap-2">
        <TrendingUp aria-hidden="true" className="text-[var(--accent)]" size={18} />
        <h2 className="text-base font-bold" id="overrun-title">Previsão de orçamento</h2>
      </div>

      <OverrunList critical={critical} />
    </Card>
  );
}

/** A lista, para o cartão próprio ou dentro da Projeção. */
export function OverrunList({ critical }: { critical: CategoryForecast[] }) {
  return (
    <>
      <ul className="grid gap-2">
        {critical.map((item, index) => (
          <li className="flex flex-wrap items-baseline justify-between gap-2 text-sm border-b border-[var(--line)] pb-2 last:border-none last:pb-0" key={`${item.name}-${index}`}>
            <div className="flex items-center gap-2">
              <span className="font-semibold">{item.name}</span>
              <Badge variant={item.risk === "over" ? "danger" : "warning"}>
                {item.risk === "over" ? "Pode estourar" : "Atenção"}
              </Badge>
            </div>
            <span className="text-[var(--muted)]">
              Projeção <NumericText className="font-medium text-[var(--text)]">{formatBRL(item.projectedCents)}</NumericText>
              {item.overByCents > 0 ? (
                <> · <span className="alert-text-danger font-semibold"><NumericText>{formatBRL(item.overByCents)}</NumericText> acima</span></>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-[var(--muted)]">
        Estimativa calculada pelo ritmo médio dos últimos 3 meses fechados.
      </p>
    </>
  );
}
