import type { HTMLAttributes, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from "react";

export function Table({
  caption,
  className = "",
  children,
  ...props
}: HTMLAttributes<HTMLTableElement> & { caption: string; children: ReactNode }) {
  return (
    <div className="data-table-wrap" role="region" tabIndex={0} aria-label={`${caption}. Tabela com rolagem horizontal.`}>
      <table className={`data-table ${className}`.trim()} {...props}>
        <caption className="data-table-caption">{caption}</caption>
        {children}
      </table>
    </div>
  );
}

export function TableHead(props: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead {...props} />;
}

export function TableBody(props: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody {...props} />;
}

export function TableRow(props: HTMLAttributes<HTMLTableRowElement>) {
  return <tr {...props} />;
}

export function TableHeader({ numeric = false, ...props }: ThHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean }) {
  return <th data-numeric={numeric || undefined} scope="col" {...props} />;
}

// `label` repete o cabeçalho da coluna: no celular a tabela vira cartões e o <thead> some.
// `wide` ocupa a linha inteira do cartão nas tabelas `data-table-stack`.
export function TableCell({ numeric = false, label, wide = false, ...props }: TdHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean; label?: string; wide?: boolean }) {
  return <td data-label={label} data-numeric={numeric || undefined} data-wide={wide || undefined} {...props} />;
}

export function NumericText({ className = "", ...props }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={`tabular-nums ${className}`.trim()} {...props} />;
}
