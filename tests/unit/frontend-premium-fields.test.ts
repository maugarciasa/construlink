import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
const harness=vi.hoisted(()=>({state:{error:"Dados inválidos",fieldErrors:{}} as {error:string;fieldErrors:Record<string,string>}}));
vi.mock("react",async()=>({...await vi.importActual<typeof import("react")>("react"),useActionState:()=>[harness.state,vi.fn(),false]}));
vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
import { MeasurementForm, ReleaseForm } from "@/modules/measurements/measurement-form";
import { QuoteForm, OfferForm, LaunchForm } from "@/modules/quotes/quote-form";
import { PaymentFields } from "@/modules/expenses/payment-fields";
import { CategoryManager } from "@/modules/expenses/category-manager";
import { CategoryPicker } from "@/modules/expenses/category-picker";
it.each([
 [MeasurementForm,{workId:"w",agreementId:"a",name:"Pintura",lastPct:0,today:"2026-10-12"},"percentCumulative","measurement-error-a"],
 [ReleaseForm,{workId:"w",measurementId:"m",label:"Pintura",categories:[],today:"2026-10-12"},"dueOn","release-error-m"],
 [QuoteForm,{workId:"w"},"quantity","quote-error"],
 [OfferForm,{workId:"w",quoteId:"q",item:"Cimento"},"totalCents","offer-error-q"],
 [LaunchForm,{workId:"w",quoteId:"q",item:"Cimento",categories:[],today:"2026-10-12"},"categoryId","launch-error-q"],
] as const)("associates validation only with targeted field",(Form,props,field,errorId)=>{
 harness.state.fieldErrors={[field]:"Dados inválidos"};
 const html=renderToStaticMarkup(React.createElement(Form as React.ComponentType<Record<string,unknown>>,props));
 expect(html.match(/aria-invalid="true"/g)).toHaveLength(1);
 expect(html).toContain('aria-describedby="'+errorId+'-'+field+'"');
 expect(html).toContain('id="'+errorId+'-'+field+'"');
 harness.state.fieldErrors={};
 expect(renderToStaticMarkup(React.createElement(Form as React.ComponentType<Record<string,unknown>>,props))).not.toContain('aria-invalid="true"');
});
it("multiple quote errors describe their own message rather than the summary", () => {
 harness.state = {error: "Informe o item", fieldErrors: {item: "Informe o item", quantity: "Quantidade inválida"}};
 const html=renderToStaticMarkup(React.createElement(QuoteForm,{workId:"w"}));
 expect(html).toContain('id="quote-error-item">Informe o item</p>');
 expect(html).toContain('id="quote-error-quantity">Quantidade inválida</p>');
 expect(html).toContain('aria-describedby="quote-error-quantity"');
});
it("expense payment association preserves installment hint",()=>{
 const html=renderToStaticMarkup(React.createElement(PaymentFields,{paid:false,onPaidChange:vi.fn(),dueOn:"",onDueOnChange:vi.fn(),installments:"25",onInstallmentsChange:vi.fn(),amount:"10",editing:false,state:{error:"Parcelas inválidas",fieldErrors:{installments:"Parcelas inválidas"}}} as never));
 expect(html).toContain('aria-describedby="installments-summary expense-error-installments"');
 expect(html.match(/aria-invalid="true"/g)).toHaveLength(1);
});
it("category create and edit retain general errors without invalidating controls", () => {
 harness.state={error:"Categoria já existe",fieldErrors:{}};
 const html=renderToStaticMarkup(React.createElement(CategoryManager,{workId:"w",categories:[{id:"c",name:"Material",kind:"material"}]}));
 expect(html).not.toContain('aria-invalid="true"');
});
it("category create and edit describe both validation messages independently", () => {
 harness.state={error:"Nome inválido",fieldErrors:{name:"Nome inválido",kind:"Tipo inválido"}};
 const html=renderToStaticMarkup(React.createElement(CategoryManager,{workId:"w",categories:[{id:"c",name:"Material",kind:"material"}]}));
 expect(html.match(/aria-invalid="true"/g)).toHaveLength(4);
 for(const id of ["category-error-c", "new-category-error"]) {
 expect(html).toContain('id="'+id+'-name">Nome inválido</p>');
 expect(html).toContain('id="'+id+'-kind">Tipo inválido</p>');
 }
});
it("expense category radios associate validation with category",()=>{
 const html=renderToStaticMarkup(React.createElement(CategoryPicker,{categories:[{id:"c",name:"Material",kind:"material"}],value:"",onChange:vi.fn(),state:{error:"Categoria inválida",fieldErrors:{categoryId:"Categoria inválida"}}} as never));
 expect(html).toContain('aria-invalid="true"');
 expect(html).toContain('aria-describedby="expense-error-categoryId"');
});
