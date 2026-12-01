import { z } from "zod"
import { ApisunatPreparationError, roundIgvBaseCents, type BoletaBodyMapper } from "./apisunat-document"

const ruc = z.string().regex(/^\d{11}$/).refine(value => {
  const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]
  const sum = weights.reduce((total, weight, i) => total + Number(value[i]) * weight, 0)
  return (11 - sum % 11) % 10 === Number(value[10])
})
const textField = z.string().trim().min(1).max(250).regex(/[^\s-]/).regex(/^[^\u0000-\u001f\u007f]+$/)
const fiscalBuyer = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("anonymous"), identificationRequested: z.literal(false) }),
  z.object({ kind: z.literal("dni"), number: z.string().regex(/^(?!00000000)\d{8}$/), name: textField, address: textField.optional() }),
  z.object({ kind: z.literal("ruc"), number: ruc, name: textField, address: textField.optional() }),
])
const fiscalContext = z.object({
  issuedAt: z.string().datetime({ offset: true }),
  issuer: z.object({
    ruc, legalName: textField, address: textField,
    establishmentCode: z.string().regex(/^\d{4}$/),
  }),
  customer: fiscalBuyer,
  products: z.array(z.object({
    productId: textField, code: textField, description: textField,
    unit: z.literal("NIU"), taxAffectation: z.literal("10"),
  })).min(1).max(100),
})

const lima = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
})
const node = (value: string | number, attributes?: Record<string, string>) =>
  attributes ? { _attributes: attributes, _text: value } : { _text: value }
const money = (cents: number) => node(cents / 100, { currencyID: "PEN" })
const igvScheme = { "cbc:ID": node("1000"), "cbc:Name": node("IGV"), "cbc:TaxTypeCode": node("VAT") }

function taxTotal(base: number, tax: number, line = false) {
  return {
    "cbc:TaxAmount": money(tax),
    "cac:TaxSubtotal": [{
      "cbc:TaxableAmount": money(base), "cbc:TaxAmount": money(tax),
      "cac:TaxCategory": {
        ...(line ? { "cbc:Percent": node(18), "cbc:TaxExemptionReasonCode": node("10") } : {}),
        "cac:TaxScheme": igvScheme,
      },
    }],
  }
}

function wholeSoles(value: number): string {
  const small = ["CERO", "UN", "DOS", "TRES", "CUATRO", "CINCO", "SEIS", "SIETE", "OCHO", "NUEVE",
    "DIEZ", "ONCE", "DOCE", "TRECE", "CATORCE", "QUINCE", "DIECISÉIS", "DIECISIETE", "DIECIOCHO", "DIECINUEVE",
    "VEINTE", "VEINTIÚN", "VEINTIDÓS", "VEINTITRÉS", "VEINTICUATRO", "VEINTICINCO", "VEINTISÉIS",
    "VEINTISIETE", "VEINTIOCHO", "VEINTINUEVE"]
  if (value < 30) return small[value]
  const group = (divisor: number, prefix: string) => {
    const remainder = value % divisor
    return remainder ? `${prefix} ${wholeSoles(remainder)}` : prefix
  }
  if (value < 100) {
    const tens = ["", "", "", "TREINTA", "CUARENTA", "CINCUENTA", "SESENTA", "SETENTA", "OCHENTA", "NOVENTA"]
    const remainder = value % 10
    return tens[Math.floor(value / 10)] + (remainder ? ` Y ${small[remainder]}` : "")
  }
  if (value === 100) return "CIEN"
  if (value < 1000) {
    const hundreds = ["", "CIENTO", "DOSCIENTOS", "TRESCIENTOS", "CUATROCIENTOS", "QUINIENTOS",
      "SEISCIENTOS", "SETECIENTOS", "OCHOCIENTOS", "NOVECIENTOS"]
    return group(100, hundreds[Math.floor(value / 100)])
  }
  if (value < 1_000_000) return group(1000, value < 2000 ? "MIL" : `${wholeSoles(Math.floor(value / 1000))} MIL`)
  return group(1_000_000, value < 2_000_000 ? "UN MILLÓN" : `${wholeSoles(Math.floor(value / 1_000_000))} MILLONES`)
}

// Los metadatos fiscales deben provenir de registros autorizados del backend.
export function prepareBoletaFiscalContext(input: unknown) {
  const parsed = fiscalContext.safeParse(input)
  if (!parsed.success) throw new ApisunatPreparationError("INVALID_FISCAL_DATA")
  const { issuer, customer, issuedAt, products } = parsed.data
  const catalog = new Map(products.map(product => [product.productId, product]))
  if (catalog.size !== products.length) throw new ApisunatPreparationError("INVALID_FISCAL_DATA")

  const mapBody: BoletaBodyMapper = (sale, number) => {
    const issue = new Date(issuedAt)
    if (issuer.ruc !== number.ruc || issue.getTime() < Date.parse(sale.createdAt)
        || issue.getTime() > Date.now() || sale.totalCents === 0
        || (customer.kind === "anonymous" && sale.totalCents > 70_000)) {
      throw new ApisunatPreparationError("INVALID_FISCAL_DATA")
    }
    const date = Object.fromEntries(lima.formatToParts(issue).map(part => [part.type, part.value]))
    let lineBase = 0
    let lineTax = 0
    const lines = sale.items.map((item, index) => {
      const product = catalog.get(item.productId)
      if (!product || item.unitPriceCents === 0) throw new ApisunatPreparationError("INVALID_FISCAL_DATA")
      const base = Number(roundIgvBaseCents(BigInt(item.subtotalCents)))
      const tax = item.subtotalCents - base
      lineBase += base
      lineTax += tax
      // Valor unitario neto con hasta diez decimales; los importes se expresan en céntimos.
      const netUnit = Number((BigInt(item.unitPriceCents) * 10_000_000_000n + 59n) / 118n) / 10_000_000_000
      return {
        "cbc:ID": node(index + 1), "cbc:InvoicedQuantity": node(item.quantity, { unitCode: product.unit }),
        "cbc:LineExtensionAmount": money(base),
        "cac:PricingReference": { "cac:AlternativeConditionPrice": {
          "cbc:PriceAmount": money(item.unitPriceCents), "cbc:PriceTypeCode": node("01"),
        } },
        "cac:TaxTotal": taxTotal(base, tax, true),
        "cac:Item": { "cbc:Description": node(product.description),
          "cac:SellersItemIdentification": { "cbc:ID": node(product.code) } },
        "cac:Price": { "cbc:PriceAmount": node(netUnit, { currencyID: "PEN" }) },
      }
    })
    // Candidato futuro: reparto de céntimos por mayor resto, con desempate
    // por saleItemId. Requiere verificar cada línea UBL antes de aplicarlo.
    if (lineBase !== sale.tax.baseCents || lineTax !== sale.tax.igvCents) {
      throw new ApisunatPreparationError("TAX_ROUNDING_MISMATCH")
    }
    const identified = customer.kind !== "anonymous"
    const amountText = `${wholeSoles(Math.floor(sale.totalCents / 100))} CON ${String(sale.totalCents % 100).padStart(2, "0")}/100 SOLES`
    return {
      "cbc:UBLVersionID": node("2.1"), "cbc:CustomizationID": node("2.0"),
      "cbc:ID": node(`${number.series}-${number.number}`),
      "cbc:IssueDate": node(`${date.year}-${date.month}-${date.day}`),
      "cbc:IssueTime": node(`${date.hour}:${date.minute}:${date.second}`),
      "cbc:InvoiceTypeCode": node("03", { listID: "0101" }),
      "cbc:Note": [node(amountText, { languageLocaleID: "1000" })],
      "cbc:DocumentCurrencyCode": node("PEN"),
      "cac:AccountingSupplierParty": { "cac:Party": {
        "cac:PartyIdentification": { "cbc:ID": node(issuer.ruc, { schemeID: "6" }) },
        "cac:PartyLegalEntity": {
          "cbc:RegistrationName": node(issuer.legalName),
          "cac:RegistrationAddress": {
            "cbc:AddressTypeCode": node(issuer.establishmentCode),
            "cac:AddressLine": { "cbc:Line": node(issuer.address) },
          },
        },
      } },
      "cac:AccountingCustomerParty": { "cac:Party": {
        "cac:PartyIdentification": { "cbc:ID": node(identified ? customer.number : "00000000",
          { schemeID: customer.kind === "ruc" ? "6" : "1" }) },
        "cac:PartyLegalEntity": { "cbc:RegistrationName": node(identified ? customer.name : "---") },
      } },
      "cac:TaxTotal": taxTotal(sale.tax.baseCents, sale.tax.igvCents),
      "cac:LegalMonetaryTotal": {
        "cbc:LineExtensionAmount": money(sale.tax.baseCents),
        "cbc:TaxInclusiveAmount": money(sale.totalCents), "cbc:PayableAmount": money(sale.totalCents),
      },
      "cac:InvoiceLine": lines,
    }
  }
  // La boleta de este flujo no utiliza domicilio del adquiriente.
  const buyer = customer.kind === "anonymous" ? customer : { kind: customer.kind, number: customer.number, name: customer.name }
  return { mapBody, issuedAt, issuer, buyer }
}

export function createBoletaBodyMapper(input: unknown): BoletaBodyMapper {
  return prepareBoletaFiscalContext(input).mapBody
}
