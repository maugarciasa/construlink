import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, it, expect, vi } from "vitest";
vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
vi.mock("@/modules/works/summary",()=>({loadWorkSummary:vi.fn()}));
vi.mock("@/modules/works/queries",()=>({loadWorkData:vi.fn()}));
vi.mock("@/modules/dashboard/month-chart",()=>({MonthChart:()=>null}));
import { loadWorkSummary } from "@/modules/works/summary";
import { loadWorkData } from "@/modules/works/queries";
import WorkSummaryPage from "@/app/(private)/obras/[workId]/page";
import StockPage from "@/app/(private)/obras/[workId]/estoque/page";
const work={id:"work",name:"Obra",status:"active",expected_end_on:null};
const success={ok:true,data:[]};
import { recentExpenseOptions } from "@/modules/stock/service";
import type { Db } from "@/modules/shared/result";
it("stock expense options preserve a failed query instead of empty options",async()=>{
 const query={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),order:vi.fn().mockReturnThis(),limit:vi.fn().mockResolvedValue({data:null,error:{message:"fail"}})};
 expect(await recentExpenseOptions({from:()=>query} as unknown as Db,"w")).toMatchObject({ok:false});
});
it("stock owner expense options failure is visible with no items",async()=>{
 vi.mocked(loadWorkData).mockResolvedValue({work,role:"owner",data:[success,success,{ok:false,error:"fail"}]} as never);
 const html=renderToStaticMarkup(await StockPage({params:Promise.resolve({workId:"work"})}));
 expect(html).toContain("Não foi possível carregar as despesas para vincular");
});
beforeEach(()=>vi.clearAllMocks());
it.each([[3,"pessoas com acesso"],[4,"convites"],[5,"links públicos"]])("summary section %i keeps failed load distinct from empty",async(index,label)=>{
 const data=[{data:[],error:null},{data:[],error:null},null,success,success,success];
 data[index]={ok:false,error:"Read failed"} as never;
 vi.mocked(loadWorkSummary).mockResolvedValue({db:{},work,role:"owner",data} as never);
 const html=renderToStaticMarkup(await WorkSummaryPage({params:Promise.resolve({workId:"work"}),searchParams:Promise.resolve({})}));
 expect(html).toContain("Não foi possível carregar "+label);
 if(index===3) expect(html).not.toContain("Ninguém além de você.");
 else expect(html).toContain("Ninguém além de você.");
 expect(html).toContain("Gerar link de convite");
});
it("viewer has no owner settings or owner failure notices",async()=>{
 vi.mocked(loadWorkSummary).mockResolvedValue({db:{},work,role:"viewer",data:[{data:[],error:null},{data:[],error:null},null,{ok:false,error:"fail"},{ok:false,error:"fail"},{ok:false,error:"fail"}]} as never);
 const html=renderToStaticMarkup(await WorkSummaryPage({params:Promise.resolve({workId:"work"}),searchParams:Promise.resolve({})}));
 expect(html).not.toContain("Ajustes da obra");
 expect(html).not.toContain("Não foi possível carregar pessoas");
});
it.each([[[]],[[{id:"item",name:"Cimento",unit:"un",minQty:0,balance:1}]]])("stock moves failure visible regardless of item count",async(items)=>{
 vi.mocked(loadWorkData).mockResolvedValue({work,role:"viewer",data:[{ok:true,data:items},{ok:false,error:"fail"},{ok:true,data:[]}]} as never);
 const html=renderToStaticMarkup(await StockPage({params:Promise.resolve({workId:"work"})}));
 expect(html).toContain("Não foi possível carregar as movimentações");
});

it("successful empty summary sharing loads contain no failure alerts", async () => {
  vi.mocked(loadWorkSummary).mockResolvedValue({ db: {}, work, role: "owner", data: [{ data: [], error: null }, { data: [], error: null }, { totalCents: 0, count: 0, overdueCount: 0, upcoming: [] }, success, success, success] } as never);
  const html = renderToStaticMarkup(await WorkSummaryPage({ params: Promise.resolve({ workId: "work" }), searchParams: Promise.resolve({}) }));
  expect(html).toContain("Ninguém além de você.");
  expect(html).not.toContain('role="alert"');
  expect(html).not.toContain("Não foi possível carregar");
});

it("failed members preserve nonempty successful invites and public links", async () => {
  const invite: import("@/modules/sharing/service").PendingInvite = { token: "pending-invite", expiresAt: "2026-10-20T12:00:00.000Z", inviteeEmail: null };
  const link: import("@/modules/transparency/service").PublicLink = { token: "family-public-link", title: "Resumo para a família", showTotals: true, showCategories: true, showBudget: false, showProgress: false, expiresAt: null };
  vi.mocked(loadWorkSummary).mockResolvedValue({ db: {}, work, role: "owner", data: [{ data: [], error: null }, { data: [], error: null }, { totalCents: 0, count: 0, overdueCount: 0, upcoming: [] }, { ok: false, error: "fail" }, { ok: true, data: [invite] }, { ok: true, data: [link] }] } as never);
  const html = renderToStaticMarkup(await WorkSummaryPage({ params: Promise.resolve({ workId: "work" }), searchParams: Promise.resolve({}) }));
  expect(html).toContain("Não foi possível carregar pessoas com acesso");
  expect(html).not.toContain("Ninguém além de você.");
  expect(html).toContain("Link não usado");
  expect(html).toContain('value="pending-invite"');
  expect(html).toContain("Resumo para a família");
  expect(html).toContain('value="family-public-link"');
  expect(html).toContain("Gerar link de convite");
  expect(html).not.toContain("Não foi possível carregar convites");
  expect(html).not.toContain("Não foi possível carregar links públicos");
  expect(html.match(/role="alert"/g)).toHaveLength(1);
});

it("populated owner stock preserves items and both movement and expense option failures", async () => {
  vi.mocked(loadWorkData).mockResolvedValue({ work, role: "owner", data: [{ ok: true, data: [{ id: "item", name: "Cimento", unit: "un", minQty: 0, balance: 1 }] }, { ok: false, error: "moves failed" }, { ok: false, error: "options failed" }] } as never);
  const html = renderToStaticMarkup(await StockPage({ params: Promise.resolve({ workId: "work" }) }));
  expect(html).toContain("Cimento");
  expect(html).toContain("Não foi possível carregar as movimentações");
  expect(html).toContain("Não foi possível carregar as despesas para vincular");
  expect(html).not.toContain("Nenhum item no estoque");
  expect(html.match(/role="alert"/g)).toHaveLength(2);
});

it("viewer stock includes movement failure but excludes owner expense options notice", async () => {
  vi.mocked(loadWorkData).mockResolvedValue({ work, role: "viewer", data: [success, { ok: false, error: "moves failed" }, { ok: false, error: "options failed" }] } as never);
  const html = renderToStaticMarkup(await StockPage({ params: Promise.resolve({ workId: "work" }) }));
  expect(html).toContain("Não foi possível carregar as movimentações");
  expect(html).not.toContain("Não foi possível carregar as despesas para vincular");
  expect(html).not.toContain("Novo item");
});
