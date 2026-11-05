import Link from "next/link";
import { useId } from "react";
import { Badge, NumericText } from "@/components/ui";
import { formatBRL, formatBRLCompact, formatMonthBR } from "@/lib/format";
import type { SCurveSummary } from "./s-curve";

export function SCurveChart({
  summary,
  workId,
}: {
  summary: SCurveSummary;
  workId?: string;
}) {
  const rawId = useId();
  const chartId = rawId.replace(/:/g, "");
  const { points, maxCents, status, variancePercent, hasBudget, hasExpectedEnd } = summary;

  // Dimensões do SVG
  const width = 640;
  const height = 240;
  const paddingLeft = 60;
  const paddingRight = 24;
  const paddingTop = 20;
  const paddingBottom = 38;

  const chartWidth = width - paddingLeft - paddingRight;
  const chartHeight = height - paddingTop - paddingBottom;

  const count = points.length;
  const getX = (index: number) => paddingLeft + (count > 1 ? (index / (count - 1)) * chartWidth : chartWidth / 2);
  const getY = (cents: number) => paddingTop + chartHeight - (Math.max(0, cents) / maxCents) * chartHeight;

  // Grid Y: 4 divisões (0%, 33%, 66%, 100%)
  const yDivisions = [0, 0.33, 0.66, 1];

  // Coordenadas da Curva Planejada (Previsto Acumulado)
  const plannedPointsCoords = points.map((p, i) => ({
    x: getX(i),
    y: getY(p.plannedCents),
  }));
  const plannedPathD = plannedPointsCoords.length > 0
    ? `M ${plannedPointsCoords.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" L ")}`
    : "";

  // Coordenadas da Curva Real (Gasto Real Acumulado) - apenas meses passados/atuais
  const pastPoints = points
    .map((p, i) => ({ ...p, index: i, x: getX(i), y: getY(p.actualCents ?? 0) }))
    .filter((p) => p.isPast && p.actualCents !== null);

  const realPathD = pastPoints.length > 0
    ? `M ${pastPoints.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" L ")}`
    : "";

  // Área preenchida sob a curva real
  const groundY = paddingTop + chartHeight;
  const realAreaD = pastPoints.length > 0
    ? `${realPathD} L ${pastPoints[pastPoints.length - 1].x.toFixed(1)},${groundY.toFixed(1)} L ${pastPoints[0].x.toFixed(1)},${groundY.toFixed(1)} Z`
    : "";

  // Lógica anti-colisão de rótulos no eixo X para obras longas
  const skipStep = count > 16 ? 3 : count > 8 ? 2 : 1;
  const currentIdx = points.findIndex((pt) => pt.isCurrent);

  return (
    <div className="grid min-w-0 gap-3">
      {/* Cabeçalho de Status e Legenda */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
            <span
              aria-hidden="true"
              className="inline-block h-0.5 w-4 rounded-full border-b border-dashed border-[var(--muted)]"
            />
            <span>Previsto acumulado</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text)]">
            <span
              aria-hidden="true"
              className="inline-block h-1 w-4 rounded-full bg-[var(--accent)]"
            />
            <span>Real acumulado</span>
          </div>
        </div>

        <div>
          {hasBudget ? (
            status === "behind" ? (
              <Badge variant="warning">
                +{variancePercent}% acima do previsto
              </Badge>
            ) : status === "ahead" ? (
              <Badge variant="info">
                {variancePercent}% abaixo do previsto
              </Badge>
            ) : (
              <Badge variant="success">
                No ritmo previsto
              </Badge>
            )
          ) : (
            workId ? (
              <Link
                className="inline-flex min-h-11 items-center text-xs font-semibold text-[var(--accent)] hover:underline"
                href={`/obras/${workId}/orcamento`}
              >
                Definir orçamento da obra →
              </Link>
            ) : (
              <Badge variant="neutral">Sem orçamento</Badge>
            )
          )}
        </div>
      </div>

      {/* Container SVG Responsivo com foco acessível (sem borda dupla, contorno gerenciado pelo card pai) */}
      <div
        aria-label={summary.summaryText}
        className="w-full overflow-hidden p-1 focus-visible:outline-2 focus-visible:outline-[var(--focus)]"
        role="img"
        tabIndex={0}
      >
        <svg
          aria-hidden="true"
          className="w-full h-auto block select-none"
          preserveAspectRatio="xMidYMid meet"
          viewBox={`0 0 ${width} ${height}`}
        >
          <defs>
            <linearGradient id={`${chartId}-real-gradient`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.18" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Linhas de Grade Horizontais */}
          {yDivisions.map((fraction, i) => {
            const y = paddingTop + chartHeight - fraction * chartHeight;
            const value = Math.round(fraction * maxCents);
            return (
              <g key={`grid-${i}`}>
                <line
                  stroke="var(--line)"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                  x1={paddingLeft}
                  x2={width - paddingRight}
                  y1={y}
                  y2={y}
                />
                <text
                  alignmentBaseline="middle"
                  className="tabular-nums"
                  fill="var(--muted)"
                  fontSize="11"
                  textAnchor="end"
                  x={paddingLeft - 8}
                  y={y}
                >
                  {formatBRLCompact(value)}
                </text>
              </g>
            );
          })}

          {/* Área Gradiente sob a Curva Real */}
          {realAreaD ? (
            <path d={realAreaD} fill={`url(#${chartId}-real-gradient)`} />
          ) : null}

          {/* Curva Planejada (Previsto Acumulado - Linha tracejada suave em var(--muted) com alto contraste) */}
          {hasBudget && plannedPathD ? (
            <path
              d={plannedPathD}
              fill="none"
              stroke="var(--muted)"
              strokeDasharray="5 4"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
            />
          ) : null}

          {/* Curva Real (Gasto Acumulado - Linha sólida em var(--accent) com contraste AA em ambos os temas) */}
          {realPathD ? (
            <path
              d={realPathD}
              fill="none"
              stroke="var(--accent)"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="3"
            />
          ) : null}

          {/* Marcadores / Pontos da Curva Real */}
          {pastPoints.map((pt) => {
            const isCurrentMonth = pt.isCurrent;
            return (
              <g key={pt.month}>
                <title>
                  {`${formatMonthBR(pt.month)}: Real ${formatBRL(pt.actualCents ?? 0)}${hasBudget ? ` · Previsto ${formatBRL(pt.plannedCents)}` : ""}`}
                </title>
                {isCurrentMonth ? (
                  <>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      fill="var(--accent)"
                      opacity="0.25"
                      r="9"
                    />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      fill="var(--surface)"
                      r="5.5"
                      stroke="var(--accent)"
                      strokeWidth="2.5"
                    />
                  </>
                ) : (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    fill="var(--surface)"
                    r="3.5"
                    stroke="var(--accent)"
                    strokeWidth="1.75"
                  />
                )}
              </g>
            );
          })}

          {/* Eixo X: Rótulos dos Meses com proteção anti-colisão */}
          {points.map((p, i) => {
            const isAdjacentToCurrent = currentIdx !== -1 && Math.abs(i - currentIdx) === 1;
            const shouldShowLabel = p.isCurrent || i === 0 || i === count - 1 || (i % skipStep === 0 && !isAdjacentToCurrent);
            if (!shouldShowLabel) return null;

            const x = getX(i);
            const y = height - 12;
            return (
              <text
                key={`label-${p.month}`}
                className="tabular-nums"
                fill={p.isCurrent ? "var(--accent)" : "var(--muted)"}
                fontSize={p.isCurrent ? "11.5" : "11"}
                fontWeight={p.isCurrent ? "700" : "500"}
                textAnchor="middle"
                x={x}
                y={y}
              >
                {p.label}
              </text>
            );
          })}
        </svg>
      </div>

      {!hasExpectedEnd && (
        <p className="text-xs text-[var(--muted)]">
          Dica: defina a previsão de término nos ajustes da obra para traçar a Curva S até a entrega final.
        </p>
      )}

      {/* Fallback acessível para leitores de tela */}
      <div className="sr-only">
        <table>
          <caption>Curva S de acompanhamento financeiro acumulado</caption>
          <thead>
            <tr>
              <th scope="col">Mês</th>
              <th scope="col">Previsto Acumulado</th>
              <th scope="col">Real Acumulado</th>
              <th scope="col">Variação</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => {
              const variance = p.actualCents !== null ? p.actualCents - p.plannedCents : null;
              return (
                <tr key={`sr-${p.month}`}>
                  <th scope="row">{formatMonthBR(p.month)}</th>
                  <td><NumericText>{formatBRL(p.plannedCents)}</NumericText></td>
                  <td>{p.actualCents !== null ? <NumericText>{formatBRL(p.actualCents)}</NumericText> : "—"}</td>
                  <td>
                    {variance !== null ? (
                      <NumericText>
                        {variance > 0 ? `+${formatBRL(variance)}` : formatBRL(variance)}
                      </NumericText>
                    ) : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
