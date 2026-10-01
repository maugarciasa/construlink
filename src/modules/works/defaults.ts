export const initialEnvironmentNames = [
  "Jardim/recuo frontal",
  "Garagem para dois carros",
  "Suíte master frontal com closet",
  "Escritório",
  "Sala de estar e jantar integradas à cozinha",
  "Quarto adicional",
  "Banheiro social",
  "Suíte secundária",
  "Área gourmet nos fundos",
  "Lavanderia",
] as const;

export const initialStages = ["Preparação", "Estrutura", "Instalações", "Acabamentos"] as const;

export const initialCategories = [
  { name: "Materiais", domain: "construction" },
  { name: "Mão de obra", domain: "construction" },
  { name: "Serviços", domain: "construction" },
  { name: "Terreno", domain: "land" },
  { name: "Documentação", domain: "documentation" },
  { name: "Financiamento", domain: "financing" },
  { name: "Outros", domain: "other" },
] as const;

export const initialFeatures = {
  frontGarden: true,
  twoCarGarage: true,
  masterSuiteFrontWithCloset: true,
  office: true,
  integratedLivingDiningKitchen: true,
  extraBedroom: true,
  socialBathroom: true,
  secondarySuite: true,
  rearGourmetArea: true,
  laundry: true,
  pool: false,
  solarEnergy: false,
  rainwater: false,
  evCharger: false,
  automation: false,
  acInfra: false,
} as const;

export type WorkFeature = keyof typeof initialFeatures;

export const featureLabels: Record<WorkFeature, string> = {
  frontGarden: "Jardim/recuo frontal",
  twoCarGarage: "Garagem para dois carros",
  masterSuiteFrontWithCloset: "Suíte master frontal com closet",
  office: "Escritório",
  integratedLivingDiningKitchen: "Sala de estar e jantar integradas à cozinha",
  extraBedroom: "Quarto adicional",
  socialBathroom: "Banheiro social",
  secondarySuite: "Suíte secundária",
  rearGourmetArea: "Área gourmet nos fundos",
  laundry: "Lavanderia",
  pool: "Piscina privativa",
  solarEnergy: "Energia Solar Fotovoltaica",
  rainwater: "Cisterna / Reúso pluvial",
  evCharger: "Tomada para veículo elétrico",
  automation: "Infraestrutura de Automação",
  acInfra: "Tubulação de Ar-Condicionado em todos os cômodos",
};
