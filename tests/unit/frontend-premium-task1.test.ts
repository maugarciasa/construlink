import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect, vi } from "vitest";
import { createQuote, addOffer } from "@/modules/quotes/service";
import { createMeasurement } from "@/modules/measurements/service";
import { saveExpense } from "@/modules/expenses/service";
import { Table, TableHead, TableRow, TableHeader, TableBody, TableCell } from "@/components/ui/table";
import type { Db } from "@/modules/shared/result";
const id = "11111111-1111-4111-8111-111111111111";
describe("task 1 validation metadata", () => {
  const db = { from: vi.fn(() => { throw new Error("invalid data must not query"); }) } as unknown as Db;
  it.each([
    ["quote", () => createQuote(db, id, {workId:id,item:"",quantity:1,unit:"un"}), "item"],
    ["offer", () => addOffer(db,id,{workId:id,quoteId:id,supplier:"Loja",totalCents:0,deliveryDays:null,note:""}), "totalCents"],
    ["measurement", () => createMeasurement(db,id,{workId:id,agreementId:id,measuredOn:"2026-10-12",percentCumulative:101,note:""}), "percentCumulative"],
    ["expense", () => saveExpense(db,id,{workId:id,categoryId:id,occurredOn:"2026-10-12",amountCents:0,description:"Material",paid:true}), "amountCents"],
  ] as const)("%s associates validation to its path", async (_name, run, field) => {
    expect(await run()).toMatchObject({ok:false,fieldErrors:{[field]:expect.any(String)}});
  });
});
it("retains explicit table roles when responsive CSS changes display", () => {
 const tableProps: React.ComponentProps<typeof Table> = { caption: "Materiais", className: "data-table-stack", children: undefined };
 const html=renderToStaticMarkup(React.createElement(Table,tableProps,[
 React.createElement(TableHead,{key:"head"},React.createElement(TableRow,null,React.createElement(TableHeader,null,"Item"))),
 React.createElement(TableBody,{key:"body"},React.createElement(TableRow,null,React.createElement(TableCell,{label:"Item"},"Cimento"))) ]));
 for(const role of ["table","rowgroup","row","columnheader","cell"]) expect(html).toContain('role="'+role+'"');
 expect(html).toContain('scope="col"');
});
